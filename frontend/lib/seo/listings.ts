import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { getActiveDogProvider } from '@/lib/dogProviders';
import type { Dog } from '@/lib/api';
import { dogMatchesBreed, type BreedEntry } from './breeds';
import type { CityEntry } from './cities';
import { httpUrl } from './safe-url';
import { blockedOrgIdsKey, keepListable } from '@/lib/listing-attribution';
import {
  ADOPT_BREED_FETCH_LIMIT,
  ADOPT_LISTINGS_REVALIDATE_SECONDS,
  ADOPT_PAGE_DOG_LIMIT,
  ADOPT_PAGE_RADIUS_MILES,
  ADOPT_PROVIDER_TIMEOUT_MS,
  type AdoptPageState,
} from './site';

/**
 * Listings loader for the /adopt pages.
 *
 * How provider calls are bounded:
 *  - only a listed breed or city reaches this loader (the pages answer 404 otherwise);
 *  - a successful result is cached for ADOPT_LISTINGS_REVALIDATE_SECONDS (a day), so
 *    each page costs one provider call a day however often it is requested;
 *  - a failure is not cached here, but the page that shows it is, for the page's own
 *    `revalidate` (an hour), so a failing page retries at most once an hour.
 *
 * A breed page asks for more dogs than it shows (ADOPT_BREED_FETCH_LIMIT), still in
 * one call, because it then drops dogs whose labels do not match the breed.
 *
 * A listing with no organisation name, or from an organisation on the blocklist
 * (RESCUEGROUPS_BLOCKED_ORG_IDS), is dropped by the provider code and again here.
 *
 * No page shows a total from the provider. Its count could not be relied on (a city
 * page on staging showed "24 of 25"), and on a breed page it would count dogs the
 * page drops. Pages say how many dogs they show, and nothing more.
 *
 * The call goes straight to the listings provider. It does not go through /api/dogs,
 * so it spends no AI allowance, and it sets skipLinkChecks, so it sends nothing to
 * shelters' own websites.
 */

export interface AdoptListings {
  /** False when the provider could not be reached or gave an answer that could not be used. */
  ok: boolean;
  /** The dogs to show: at most ADOPT_PAGE_DOG_LIMIT, each with only http(s) links and photos. */
  dogs: Dog[];
  /**
   * True when the provider returned dogs and none of them matched the page's
   * breed. The page cannot then say that none are listed: there may be some
   * beyond the ones fetched.
   */
  couldNotNarrow: boolean;
}

interface LoaderArgs {
  breedKeyword?: string;
  breedExact?: boolean;
  breedSlug?: string;
  zip?: string;
  radius?: number;
}

async function loadListingsUncached(args: LoaderArgs): Promise<Dog[]> {
  const provider = getActiveDogProvider();
  const page = await provider.searchDogs({
    zip: args.zip,
    radius: args.zip ? args.radius ?? ADOPT_PAGE_RADIUS_MILES : undefined,
    breedKeyword: args.breedKeyword,
    breedExact: args.breedExact,
    sort: 'freshness',
    page: 1,
    limit: args.breedKeyword ? ADOPT_BREED_FETCH_LIMIT : ADOPT_PAGE_DOG_LIMIT,
    allowCaching: true,
    skipLinkChecks: true,
    timeoutMs: ADOPT_PROVIDER_TIMEOUT_MS,
    strictResponse: true,
  });
  // Anything but a list of dogs is a failure, and failures are not stored.
  if (!page || !Array.isArray(page.items)) throw new Error('Listings provider gave no list');
  return page.items;
}

const loadListingsCached = unstable_cache(
  async (args: LoaderArgs) => loadListingsUncached(args),
  // The blocklist is part of the key: changing it and redeploying sets every stored answer aside.
  ['adopt-listings-v4', blockedOrgIdsKey()],
  { revalidate: ADOPT_LISTINGS_REVALIDATE_SECONDS, tags: ['adopt-listings'] },
);

/** A dog with only full http(s) addresses for its link and photos. */
function withSafeAddresses(dog: Dog): Dog {
  return {
    ...dog,
    url: httpUrl(dog.url) ?? '',
    shelter: { ...dog.shelter, url: httpUrl(dog.shelter?.url) ?? undefined },
    photos: (Array.isArray(dog.photos) ? dog.photos : []).map(httpUrl).filter((p): p is string => p !== null),
  };
}

/**
 * Per-request memoized loader so generateMetadata and the page body share one call.
 */
export const getAdoptListings = cache(
  async (breed?: BreedEntry, city?: CityEntry): Promise<AdoptListings> => {
    const args: LoaderArgs = {
      breedKeyword: breed?.keyword,
      breedExact: breed?.searchExact,
      breedSlug: breed?.slug,
      zip: city?.zip,
      radius: city ? ADOPT_PAGE_RADIUS_MILES : undefined,
    };
    try {
      const dogs = await loadListingsCached(args);
      // Checked again on the way out of the store, so an answer stored before an
      // organisation was blocked cannot put its dogs on a page.
      const safe = keepListable(dogs).kept.map(withSafeAddresses);
      if (!breed) {
        return {
          ok: true,
          dogs: safe.slice(0, ADOPT_PAGE_DOG_LIMIT),
          couldNotNarrow: false,
        };
      }
      // Only dogs whose labels really match the breed are shown.
      const matching = safe.filter((d) => dogMatchesBreed(d.breeds, breed));
      return {
        ok: true,
        dogs: matching.slice(0, ADOPT_PAGE_DOG_LIMIT),
        couldNotNarrow: safe.length > 0 && matching.length === 0,
      };
    } catch (error) {
      console.error('[adopt] listings unavailable', {
        breed: breed?.slug,
        city: city?.slug,
        error: error instanceof Error ? error.name : 'unknown',
      });
      return { ok: false, dogs: [], couldNotNarrow: false };
    }
  },
);

/** What a breed page has to show, for its robots value and canonical address. */
export function breedPageState(listings: AdoptListings): AdoptPageState {
  return listings.ok && !listings.couldNotNarrow ? 'listed' : 'failed';
}

/** What a city page has to show. A city page with no dogs is kept out of the index. */
export function cityPageState(listings: AdoptListings): AdoptPageState {
  if (!listings.ok) return 'failed';
  return listings.dogs.length === 0 ? 'empty' : 'listed';
}
