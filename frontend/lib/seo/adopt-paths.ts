import { BREEDS } from './breeds';
import { CITIES } from './cities';
import { BREED_CITY_PAGES_OPEN } from './site';

const BREED_SLUGS = new Set(BREEDS.map((b) => b.slug));
const CITY_SLUGS = new Set(CITIES.map((c) => c.slug));

/** The share image that sits under a page: /opengraph-image, with or without a suffix. */
const isImageSegment = (segment: string) => /^opengraph-image(-[a-z0-9]+)?$/.test(segment);

/**
 * True when an address under /adopt is one the site serves: the hub, the city
 * index, a listed breed, a listed city, and each one's share image. Slugs must
 * match exactly, including case.
 *
 * The middleware answers every other /adopt address with the not-found page
 * before it reaches a page or image route, so made-up addresses cost no
 * rendering, no stored page and no image.
 */
export function isServedAdoptPath(pathname: string): boolean {
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] !== 'adopt') return true; // not ours to judge
  const rest = parts.slice(1);
  if (rest.length > 0 && isImageSegment(rest[rest.length - 1])) rest.pop();
  if (rest.length === 0) return true;
  if (rest[0] === 'near') {
    if (rest.length === 1) return true;
    return rest.length === 2 && CITY_SLUGS.has(rest[1]);
  }
  if (rest.length === 1) return BREED_SLUGS.has(rest[0]);
  if (rest.length === 2) return BREED_CITY_PAGES_OPEN && BREED_SLUGS.has(rest[0]) && CITY_SLUGS.has(rest[1]);
  return false;
}

/** An address no route answers, so the site's own not-found page is served for it. */
export const ADOPT_NOT_FOUND_PATH = '/adopt-address-not-found';
