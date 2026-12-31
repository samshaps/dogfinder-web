import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { getActiveDogProvider } from '@/lib/dogProviders';
import type { Dog } from '@/lib/api';
import { dogMatchesBreed, type BreedEntry } from './breeds';
import type { CityEntry } from './cities';
import {
  ADOPT_LISTINGS_REVALIDATE_SECONDS,
  ADOPT_PAGE_DOG_LIMIT,
  ADOPT_PAGE_RADIUS_MILES,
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
 * The call goes straight to the listings provider. It does not go through /api/dogs,
 * so it spends no AI allowance, and it sets skipLinkChecks, so it sends nothing to
 * shelters' own websites.
 */

export interface AdoptListings {
  ok: boolean;
  dogs: Dog[];
  total: number;
}

interface LoaderArgs {
  breedKeyword?: string;
  breedSlug?: string;
  zip?: string;
  radius?: number;
}

async function loadListingsUncached(args: LoaderArgs): Promise<{ dogs: Dog[]; total: number }> {
  const provider = getActiveDogProvider();
  const page = await provider.searchDogs({
    zip: args.zip,
    radius: args.zip ? args.radius ?? ADOPT_PAGE_RADIUS_MILES : undefined,
    breedKeyword: args.breedKeyword,
    sort: 'freshness',
    page: 1,
    limit: ADOPT_PAGE_DOG_LIMIT,
    allowCaching: true,
    skipLinkChecks: true,
  });
  return { dogs: page.items, total: page.total };
}

const loadListingsCached = unstable_cache(
  async (args: LoaderArgs) => loadListingsUncached(args),
  ['adopt-listings-v1'],
  { revalidate: ADOPT_LISTINGS_REVALIDATE_SECONDS, tags: ['adopt-listings'] },
);

/**
 * Per-request memoized loader so generateMetadata and the page body share one call.
 */
export const getAdoptListings = cache(
  async (breed?: BreedEntry, city?: CityEntry): Promise<AdoptListings> => {
    const args: LoaderArgs = {
      breedKeyword: breed?.keyword,
      breedSlug: breed?.slug,
      zip: city?.zip,
      radius: city ? ADOPT_PAGE_RADIUS_MILES : undefined,
    };
    try {
      const { dogs, total } = await loadListingsCached(args);
      // Guard against provider filter drift: only show dogs whose labels really match.
      const filtered = breed ? dogs.filter((d) => dogMatchesBreed(d.breeds, breed)) : dogs;
      return { ok: true, dogs: filtered, total: filtered.length === 0 ? 0 : Math.max(total, filtered.length) };
    } catch (error) {
      console.error('[adopt] listings unavailable', {
        breed: breed?.slug,
        city: city?.slug,
        error: error instanceof Error ? error.name : 'unknown',
      });
      return { ok: false, dogs: [], total: 0 };
    }
  },
);
