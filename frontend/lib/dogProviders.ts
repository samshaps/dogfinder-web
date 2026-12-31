import { sanitizeDescription } from './utils/description-sanitizer';
import { keepListable, organisationName, whyNotListable } from '@/lib/listing-attribution';
import { httpUrl } from '@/lib/seo/safe-url';
import { normalizeDogGender } from './utils/pronouns';
import { validateUrl } from './utils/validate-url';
import type { Dog } from './api';

/**
 * Provider identifiers – keep Petfinder around but inactive by default so
 * we can re‑enable it later if their public API access changes.
 */
export type DogProviderId = 'rescuegroups' | 'petfinder';

export interface SearchDogsParams {
  zip?: string;
  radius?: number;
  age?: string | string[];
  size?: string | string[];
  includeBreeds?: string | string[];
  excludeBreeds?: string | string[];
  sort?: 'freshness' | 'distance' | 'age' | 'size';
  page?: number;
  limit?: number;
  /**
   * Substring matched against the provider's primary breed label (server-side filter).
   * Used by the /adopt pages; the interactive search filters breeds itself.
   */
  breedKeyword?: string;
  /**
   * Asks for dogs whose primary breed label is exactly breedKeyword, instead of
   * containing it. For a breed whose name sits inside another's ("Collie" in
   * "Border Collie").
   */
  breedExact?: boolean;
  /**
   * Lets the provider request take part in Next.js data caching (no `cache: 'no-store'`),
   * so pages that are regenerated on a timer can call it. The interactive routes leave
   * this unset and always fetch fresh listings.
   */
  allowCaching?: boolean;
  /**
   * Skips the request to each dog's listing address. The /adopt pages set this so that
   * rendering a page never sends requests to shelters' own websites.
   */
  skipLinkChecks?: boolean;
  /** How long to wait for the provider, in milliseconds. Defaults to 20 seconds. */
  timeoutMs?: number;
  /**
   * Fails, instead of answering "no dogs", when a 200 response is not the provider's
   * usual envelope. Set by callers that store the result.
   */
  strictResponse?: boolean;
}

export interface DogsPage {
  items: Dog[];
  page: number;
  pageSize: number;
  total: number;
}

export interface DogProvider {
  id: DogProviderId;
  searchDogs(params: SearchDogsParams): Promise<DogsPage>;
  getDogById(id: string): Promise<Dog | null>;
}

/**
 * ---------- RescueGroups.org implementation (active provider) ----------
 *
 * NOTE: RescueGroups v5 API uses POST with a JSON body and API key auth.
 * We keep this self‑contained here and normalize the result into our Dog type.
 */

type RescueGroupsRef = { id: number | string } | null | undefined;

type RescueGroupsAnimal = {
  id: number | string;
  attributes: {
    name?: string;
    ageGroup?: string;
    sizeGroup?: string;
    sex?: string;
    descriptionText?: string;
    publishedDate?: string;
    distance?: number;
    adoptionUrl?: string;
    url?: string; // Animal's general URL field
    organizationId?: number | string; // Check if org ID is in attributes
    orgId?: number | string; // Alternative field name
    breedPrimary?: string; // Direct breed name attribute
    breedSecondary?: string; // Direct secondary breed name attribute
  };
  relationships?: {
    breedPrimary?: { data?: RescueGroupsRef };
    breedSecondary?: { data?: RescueGroupsRef };
    organization?: { data?: RescueGroupsRef };
    org?: { data?: RescueGroupsRef }; // Alternative relationship name
    orgs?: { data?: RescueGroupsRef[] }; // Plural form (actual relationship name)
    pictures?: { data?: RescueGroupsRef[] };
    location?: { data?: RescueGroupsRef };
    locations?: { data?: RescueGroupsRef[] }; // Plural form (actual relationship name)
  };
};

type RescueGroupsIncluded = {
  type: string;
  id: number | string;
  attributes: any;
};

interface RescueGroupsSearchResponse {
  data?: RescueGroupsAnimal[];
  included?: RescueGroupsIncluded[];
  meta?: { pagination?: { total?: number; count?: number; current_page?: number } };
}

function getRescueGroupsConfig() {
  const apiKey = process.env.RESCUEGROUPS_API_KEY;
  const baseUrl = process.env.RESCUEGROUPS_BASE_URL || 'https://api.rescuegroups.org/v5';

  if (!apiKey) {
    throw new Error('RESCUEGROUPS_API_KEY is not configured');
  }

  return { apiKey, baseUrl };
}

function mapRescueGroupsAnimalToDog(
  animal: RescueGroupsAnimal,
  indexes?: {
    picturesById?: Map<string, any>;
    orgsById?: Map<string, any>;
    breedsById?: Map<string, any>;
  }
): Dog {
  const attrs = animal.attributes || {};
  const rel = animal.relationships || {};

  const breeds: string[] = [];
  // breedPrimary and breedSecondary are direct string attributes on the animal
  if (attrs.breedPrimary) breeds.push(attrs.breedPrimary);
  if (attrs.breedSecondary) breeds.push(attrs.breedSecondary);

  const photos: string[] = [];
  if (Array.isArray(rel.pictures?.data) && indexes?.picturesById) {
    rel.pictures.data.forEach((ref) => {
      if (!ref?.id) return;
      const pic = indexes.picturesById!.get(String(ref.id));
      if (!pic) {
        console.warn(`[RescueGroups] Picture ${ref.id} not found in included array`);
        return;
      }
      // RescueGroups schema: pictures have large, original, small as objects with url property
      // Strip query params (like ?width=500) to avoid conflicts with Vercel image optimization
      const stripQueryParams = (url: string) => {
        try {
          const parsed = new URL(url);
          return parsed.origin + parsed.pathname;
        } catch {
          return url.split('?')[0];
        }
      };
      const getUrl = (sizeObj: any) => {
        if (!sizeObj) return null;
        const url = typeof sizeObj === 'string' ? sizeObj : sizeObj.url;
        return url ? stripQueryParams(url) : null;
      };
      const largeUrl = getUrl(pic.large);
      const originalUrl = getUrl(pic.original);
      const smallUrl = getUrl(pic.small);
      if (largeUrl) photos.push(largeUrl);
      else if (originalUrl) photos.push(originalUrl);
      else if (smallUrl) photos.push(smallUrl);
      else {
        console.warn(`[RescueGroups] Picture ${ref.id} has no valid URL:`, pic);
      }
    });
  } else if (Array.isArray(rel.pictures?.data) && rel.pictures.data.length > 0) {
    console.warn(
      `[RescueGroups] Animal ${animal.id} has picture relationships but no picturesById index`,
    );
  }

  // Pull city/state from the org (shelter) since animals don't carry location fields
  let orgCity: string | undefined;
  let orgState: string | undefined;
  let orgId: string | undefined;
  if (rel.orgs?.data && Array.isArray(rel.orgs.data) && rel.orgs.data.length > 0 && rel.orgs.data[0]?.id) {
    orgId = String(rel.orgs.data[0].id);
  } else if (rel.organization?.data?.id) {
    orgId = String(rel.organization.data.id);
  } else if (rel.org?.data?.id) {
    orgId = String(rel.org.data.id);
  }
  if (orgId && indexes?.orgsById) {
    const org = indexes.orgsById.get(orgId);
    if (org) {
      orgCity = org.city || undefined;
      orgState = org.state || undefined;
    }
  }

  const sanitizedDescription = sanitizeDescription(attrs.descriptionText);

  const normalizedGender = normalizeDogGender(attrs.sex);
  const genderLabel =
    normalizedGender === 'male' ? 'Male' : normalizedGender === 'female' ? 'Female' : 'Unknown';

  return {
    id: String(animal.id),
    name: attrs.name || 'Unknown',
    breeds: breeds.length > 0 ? breeds : ['Mixed Breed'],
    age: (attrs.ageGroup || 'Unknown').toLowerCase(),
    size: (attrs.sizeGroup || 'Unknown').toLowerCase(),
    gender: genderLabel,
    photos,
    publishedAt: attrs.publishedDate || new Date().toISOString(),
    location: {
      distanceMi: attrs.distance || 0,
    },
    city: orgCity,
    state: orgState,
    tags: [],
    url: (() => {
      // Try animal's direct adoption URL first
      console.log(`[RescueGroups] Animal ${animal.id} attrs.adoptionUrl:`, attrs.adoptionUrl, 'attrs.url:', attrs.url);
      if (attrs.adoptionUrl) {
        console.log(`[RescueGroups] Using animal adoptionUrl for ${animal.id}:`, attrs.adoptionUrl);
        return attrs.adoptionUrl;
      }
      // Try animal's general URL field
      if (attrs.url) {
        console.log(`[RescueGroups] Using animal url for ${animal.id}:`, attrs.url);
        return attrs.url;
      }
      
      // Try to find organization relationship - check multiple possible field names
      // The actual relationship name is "orgs" (plural) and it's an array
      let orgId: string | undefined;
      
      if (rel.orgs?.data && Array.isArray(rel.orgs.data) && rel.orgs.data.length > 0 && rel.orgs.data[0]?.id) {
        // orgs.data is an array, take the first one
        orgId = String(rel.orgs.data[0].id);
      } else if (rel.organization?.data?.id) {
        orgId = String(rel.organization.data.id);
      } else if (rel.org?.data?.id) {
        orgId = String(rel.org.data.id);
      } else if (attrs.organizationId) {
        orgId = String(attrs.organizationId);
      } else if (attrs.orgId) {
        orgId = String(attrs.orgId);
      }
      
      if (orgId && indexes?.orgsById) {
        const org = indexes.orgsById.get(orgId);
        if (org) {
          // Try adoptionUrl first
          if (org.adoptionUrl) {
            console.log(`[RescueGroups] Using org adoptionUrl for animal ${animal.id} (org ${orgId}):`, org.adoptionUrl);
            return org.adoptionUrl;
          }
          // Fallback to org's general website URL
          if (org.url) {
            console.log(`[RescueGroups] Using org website URL for animal ${animal.id} (org ${orgId}):`, org.url);
            return org.url;
          }
          console.log(`[RescueGroups] Org ${orgId} has no adoptionUrl or url, org data:`, org);
        }
      } else {
        console.error(`[RescueGroups] ERROR: No org ID found for animal ${animal.id}. Available relationships:`, Object.keys(rel || {}));
      }
      
      // No valid URL found - return empty string (will need to be handled by frontend)
      console.error(`[RescueGroups] ERROR: No adoption URL found for animal ${animal.id}`);
      return '';
    })(),
    shelter: (() => {
      // Empty when the provider gives no organisation name: such a listing is dropped, not shown under a stand-in name.
      let name = '';
      // Use orgs relationship (plural, array)
      let orgId: string | undefined;
      if (rel.orgs?.data && Array.isArray(rel.orgs.data) && rel.orgs.data.length > 0 && rel.orgs.data[0]?.id) {
        orgId = String(rel.orgs.data[0].id);
      } else if (rel.organization?.data?.id) {
        orgId = String(rel.organization.data.id);
      } else if (rel.org?.data?.id) {
        orgId = String(rel.org.data.id);
      }
      
      let email = '';
      let phone = '';
      let url: string | undefined;
      if (orgId && indexes?.orgsById) {
        const org = indexes.orgsById.get(orgId);
        if (org) {
          name = organisationName(org.name) || name;
          email = org.email || '';
          phone = org.phone || '';
          // The organisation's own website, for the link on its name.
          url = httpUrl(org.url) ?? undefined;
        }
      }
      return { ...(orgId ? { id: orgId } : {}), name, ...(url ? { url } : {}), email, phone };
    })(),
    description: sanitizedDescription || undefined,
  };
}

export class RescueGroupsDogProvider implements DogProvider {
  id: DogProviderId = 'rescuegroups';

  async searchDogs(params: SearchDogsParams): Promise<DogsPage> {
    const { apiKey, baseUrl } = getRescueGroupsConfig();

    const page = params.page && params.page > 0 ? params.page : 1;
    const limit = Math.min(params.limit || 20, 50);

    // Parse age and size parameters
    const ages = params.age
      ? (Array.isArray(params.age)
          ? params.age.filter((a) => !!a)
          : String(params.age)
              .split(',')
              .map((a) => a.trim())
              .filter(Boolean))
      : [];
    
    const sizes = params.size
      ? (Array.isArray(params.size)
          ? params.size.filter((s) => !!s)
          : String(params.size)
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean))
      : [];

    // If we have multiple values for age or size, make separate API calls
    // and merge results, since RescueGroups API doesn't support OR operations natively
    const hasMultipleAges = ages.length > 1;
    const hasMultipleSizes = sizes.length > 1;

    if (hasMultipleAges || hasMultipleSizes) {
      const allResults: Dog[] = [];
      const seenIds = new Set<string>();

      let calls: Promise<DogsPage>[] = [];

      if (hasMultipleAges && hasMultipleSizes) {
        // Both have multiple values - iterate over ages, then sizes for each age
        // This creates age.length calls, each with a single size value
        for (const age of ages) {
          for (const size of sizes) {
            calls.push(this.makeSingleSearchCall({
              ...params,
              age: [age],
              size: [size],
            }, apiKey, baseUrl, 1, limit * 2));
          }
        }
      } else if (hasMultipleAges) {
        // Only age has multiple values - one call per age, keep size constant
        calls = ages.map((age) => 
          this.makeSingleSearchCall({
            ...params,
            age: [age],
            // size stays as-is (single value or undefined)
          }, apiKey, baseUrl, 1, limit * 2)
        );
      } else {
        // Only size has multiple values - one call per size, keep age constant
        calls = sizes.map((size) => 
          this.makeSingleSearchCall({
            ...params,
            size: [size],
            // age stays as-is (single value or undefined)
          }, apiKey, baseUrl, 1, limit * 2)
        );
      }

      const results = await Promise.allSettled(calls);
      for (const result of results) {
        if (result.status === 'fulfilled') {
          for (const dog of result.value.items) {
            // Deduplicate by ID to handle any overlap between calls
            if (!seenIds.has(dog.id)) {
              seenIds.add(dog.id);
              allResults.push(dog);
            }
          }
        }
      }

      // Sort by published date (most recent first)
      allResults.sort((a, b) => {
        const dateA = new Date(a.publishedAt || 0).getTime();
        const dateB = new Date(b.publishedAt || 0).getTime();
        return dateB - dateA;
      });

      // Apply pagination
      const startIndex = (page - 1) * limit;
      const endIndex = startIndex + limit;
      const paginatedResults = allResults.slice(startIndex, endIndex);

      return {
        items: paginatedResults,
        page,
        pageSize: paginatedResults.length,
        total: allResults.length,
      };
    }

    // Single API call path (no multiple values)
    return this.makeSingleSearchCall(params, apiKey, baseUrl, page, limit);
  }

  private async makeSingleSearchCall(
    params: SearchDogsParams,
    apiKey: string,
    baseUrl: string,
    page: number,
    limit: number
  ): Promise<DogsPage> {
    const filters: any[] = [];
    
    if (params.age) {
      const ages = Array.isArray(params.age)
        ? params.age.filter((a) => !!a)
        : String(params.age)
            .split(',')
            .map((a) => a.trim())
            .filter(Boolean);
      if (ages.length > 0) {
        filters.push({
          fieldName: 'animals.ageGroup',
          operation: 'equals',
          criteria: ages[0], // Single value only in this path
        });
      }
    }
    
    if (params.size) {
      const sizes = Array.isArray(params.size)
        ? params.size.filter((s) => !!s)
        : String(params.size)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
      if (sizes.length > 0) {
        filters.push({
          fieldName: 'animals.sizeGroup',
          operation: 'equals',
          criteria: sizes[0], // Single value only in this path
        });
      }
    }

    if (params.breedKeyword && params.breedKeyword.trim()) {
      filters.push({
        fieldName: 'animals.breedPrimary',
        operation: params.breedExact ? 'equals' : 'contains',
        criteria: params.breedKeyword.trim(),
      });
    }

    const body: any = {
      data: {
        page: { limit, current: page },
        // Sort by most recently updated/published (descending)
        sort: [
          {
            fieldName: 'animals.publishedDate',
            direction: 'desc',
          },
        ],
      },
    };

    if (filters.length > 0) {
      body.data.filters = filters;
    }

    // Use dedicated radius search helper when we have a ZIP code.
    if (params.zip) {
      body.data.filterRadius = {
        miles: params.radius || 50,
        postalcode: params.zip,
      };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), params.timeoutMs ?? 20000);

    const url = new URL(`${baseUrl}/public/animals/search/available/dogs`);
    url.searchParams.set('include', 'pictures,orgs,breeds');
    // Request adoptionUrl along with all essential fields (don't limit to just adoptionUrl)
    url.searchParams.set('fields[animals]', 'name,ageGroup,sizeGroup,sex,descriptionText,publishedDate,distance,adoptionUrl,url,breedPrimary,breedSecondary');
    // No longer requesting location fields - we only use distance
    url.searchParams.set('fields[orgs]', 'name,adoptionUrl,url,email,phone,city,state'); // email/phone for fallback contact; city/state for location display
    url.searchParams.set('fields[breeds]', 'name');

    // The timer covers the whole exchange, body included, so a provider that
    // sends headers and then stalls is still cut off.
    let json: RescueGroupsSearchResponse;
    try {
      const resp = await fetch(url.toString(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/vnd.api+json',
          Authorization: apiKey,
        },
        body: JSON.stringify(body),
        ...(params.allowCaching ? {} : { cache: 'no-store' as const }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const txt = await resp.text().catch(() => '');
        throw new Error(
          `RescueGroups API error: ${resp.status} ${resp.statusText} ${txt.substring(0, 300)}`,
        );
      }

      json = (await resp.json()) as RescueGroupsSearchResponse;
    } finally {
      clearTimeout(timeoutId);
    }

    // A caller that stores the result must not store an answer the provider did
    // not really give: a 200 with a body that is not the provider's envelope.
    if (params.strictResponse) {
      const isEnvelope = !!json && typeof json === 'object' && !Array.isArray(json);
      const hasList = isEnvelope && Array.isArray(json.data);
      const saysNone = isEnvelope && json.data === undefined && !!json.meta && typeof json.meta === 'object';
      if (!hasList && !saysNone) throw new Error('RescueGroups API error: unexpected response body');
    }

    const animals = Array.isArray(json.data) ? json.data : [];

    const picturesById = new Map<string, any>();
    const orgsById = new Map<string, any>();
    const breedsById = new Map<string, any>();
    if (Array.isArray(json.included)) {
      for (const inc of json.included) {
        const id = String(inc.id);
        if (inc.type === 'pictures') picturesById.set(id, inc.attributes);
        else if (inc.type === 'orgs') orgsById.set(id, inc.attributes);
        else if (inc.type === 'breeds' || inc.type === 'breed') breedsById.set(id, inc.attributes);
      }
    }

    // Debug logging to diagnose photo mapping issues
    const sampleAnimal = animals[0];
    console.log('[RescueGroups] Response summary:', {
      animalsCount: animals.length,
      includedCount: Array.isArray(json.included) ? json.included.length : 0,
      picturesIncluded: Array.isArray(json.included)
        ? json.included.filter((i) => i.type === 'pictures').length
        : 0,
      orgsIncluded: Array.isArray(json.included)
        ? json.included.filter((i) => i.type === 'orgs').length
        : 0,
      picturesByIdSize: picturesById.size,
      orgsByIdSize: orgsById.size,
      sampleAnimal: sampleAnimal
        ? {
            id: sampleAnimal.id,
            hasPicturesRel: !!sampleAnimal.relationships?.pictures?.data,
            picturesRelCount: Array.isArray(sampleAnimal.relationships?.pictures?.data)
              ? sampleAnimal.relationships.pictures.data.length
              : 0,
            hasOrgRel: !!sampleAnimal.relationships?.organization?.data,
            orgRelId: sampleAnimal.relationships?.organization?.data?.id,
            allRelationships: Object.keys(sampleAnimal.relationships || {}),
            relationshipsFull: sampleAnimal.relationships,
          }
        : null,
    });

    // Listings with no organisation name, or from an organisation that asked to be
    // removed, stop here: they reach no page, no search result, no AI step and no email.
    const { kept: mapped, noOrganisationName, blockedOrganisation } = keepListable(
      animals.map((animal) => mapRescueGroupsAnimalToDog(animal, { picturesById, orgsById, breedsById })),
    );
    if (noOrganisationName > 0 || blockedOrganisation > 0) {
      console.warn('[RescueGroups] listings dropped', { noOrganisationName, blockedOrganisation });
    }

    // Validate adoption URLs in parallel (AC 1,2,5,6,7).
    // Only RescueGroups has the broken-link problem — Petfinder is not validated.
    const validationResults = await Promise.allSettled(
      mapped.map(async (dog): Promise<Dog> => {
        if (!dog.url || params.skipLinkChecks) return dog;
        const valid = await validateUrl(dog.url);
        if (valid) return dog;
        const shelterName =
          organisationName(dog.shelter?.name)
            ? dog.shelter.name
            : null;
        const urlFallbackNote = shelterName
          ? `Listed by ${shelterName} — search for them directly to inquire about adoption`
          : 'Listing unavailable — search for this shelter directly to inquire about adoption';
        return { ...dog, url: null, urlFallbackNote };
      })
    );
    const items = validationResults.map((r, i) =>
      r.status === 'fulfilled' ? r.value : mapped[i]
    );

    const total = json.meta?.pagination?.total ?? items.length;
    const count = json.meta?.pagination?.count ?? items.length;
    const currentPage = json.meta?.pagination?.current_page ?? page;

    return {
      items,
      page: currentPage,
      pageSize: count,
      total,
    };
  }

  async getDogById(id: string): Promise<Dog | null> {
    const { apiKey, baseUrl } = getRescueGroupsConfig();

    const body = {
      data: {
        filters: [
          {
            fieldName: 'animals.id',
            operation: 'equals',
            criteria: id,
          },
        ],
        page: { limit: 1, current: 1 },
      },
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);

    const url = new URL(`${baseUrl}/public/animals/search/available/dogs`);
    url.searchParams.set('include', 'pictures,orgs,breeds');
    // Request adoptionUrl along with all essential fields (don't limit to just adoptionUrl)
    url.searchParams.set('fields[animals]', 'name,ageGroup,sizeGroup,sex,descriptionText,publishedDate,distance,adoptionUrl,url,breedPrimary,breedSecondary');
    // No longer requesting location fields - we only use distance
    url.searchParams.set('fields[orgs]', 'name,adoptionUrl,url,email,phone,city,state'); // email/phone for fallback contact; city/state for location display
    url.searchParams.set('fields[breeds]', 'name');

    const resp = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/vnd.api+json',
        Authorization: apiKey,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
      signal: controller.signal,
    }).finally(() => clearTimeout(timeoutId));

    if (!resp.ok) {
      const txt = await resp.text().catch(() => '');
      throw new Error(
        `RescueGroups API error (getDogById): ${resp.status} ${resp.statusText} ${txt.substring(
          0,
          300,
        )}`,
      );
    }

    const json = (await resp.json()) as RescueGroupsSearchResponse;
    const animal = Array.isArray(json.data) && json.data.length > 0 ? json.data[0] : null;
    if (!animal) return null;

    const picturesById = new Map<string, any>();
    const orgsById = new Map<string, any>();
    const breedsById = new Map<string, any>();
    if (Array.isArray(json.included)) {
      for (const inc of json.included) {
        const id = String(inc.id);
        if (inc.type === 'pictures') picturesById.set(id, inc.attributes);
        else if (inc.type === 'orgs') orgsById.set(id, inc.attributes);
        else if (inc.type === 'breeds' || inc.type === 'breed') breedsById.set(id, inc.attributes);
      }
    }

    const dog = mapRescueGroupsAnimalToDog(animal, { picturesById, orgsById, breedsById });
    const reason = whyNotListable(dog);
    if (reason) {
      console.warn('[RescueGroups] listing not shown', { reason });
      return null;
    }
    return dog;
  }
}

/**
 * Simple provider factory – today we only support RescueGroups as the active
 * provider, but we keep the Petfinder identifier around for future use.
 */
export function getActiveDogProvider(): DogProvider {
  const configured = (process.env.DOG_PROVIDER || 'rescuegroups') as DogProviderId;

  switch (configured) {
    case 'rescuegroups':
    default:
      return new RescueGroupsDogProvider();
  }
}


