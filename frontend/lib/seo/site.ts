/**
 * The site's public address, and whether this deployment may be indexed.
 * Robots, the sitemap, canonical tags and social tags all read from here.
 */
import type { Metadata } from 'next';

/** The address the site is served at today; the bare domain redirects to it. */
export const DEFAULT_SITE_URL = 'https://www.dogyenta.com';

export const SITE_NAME = 'DogYenta';

/**
 * The site address, without a trailing slash. NEXT_PUBLIC_BASE_URL overrides
 * the default when it is a full http(s) address that is not a local one.
 */
export function getSiteUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_BASE_URL ?? '').trim();
  if (configured) {
    try {
      const url = new URL(configured);
      const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
      if ((url.protocol === 'https:' || url.protocol === 'http:') && !local) {
        return url.origin;
      }
    } catch {
      // Not an address: fall through to the default.
    }
  }
  return DEFAULT_SITE_URL;
}

/**
 * Only the production deployment may be indexed. Staging, previews and local
 * runs are not: Vercel sets VERCEL_ENV to "production" on production alone.
 */
export function isIndexable(): boolean {
  return process.env.VERCEL_ENV === 'production';
}

/** Listings on the /adopt pages are fetched from the provider at most once a day per page. */
export const ADOPT_LISTINGS_REVALIDATE_SECONDS = 60 * 60 * 24;

/** How many dogs an /adopt page shows. */
export const ADOPT_PAGE_DOG_LIMIT = 24;

/** Search radius for city pages, in miles. */
export const ADOPT_PAGE_RADIUS_MILES = 50;

/**
 * Breed-in-a-city pages (/adopt/<breed>/<city>) are held back. While this is
 * false they answer 404 before any call to the listings provider, so the
 * 5,040 possible addresses cannot be used to multiply provider calls.
 */
export const BREED_CITY_PAGES_OPEN = false;

/** The search form with a ZIP code or breed already filled in. */
export function findHref(prefill: { zip?: string; breed?: string } = {}): string {
  const params = new URLSearchParams();
  if (prefill.zip) params.set('zip', prefill.zip);
  if (prefill.breed) params.set('breed', prefill.breed);
  const query = params.toString();
  return query ? `/find?${query}` : '/find';
}

/** The public pages: the ones in the sitemap, each with its own title and description. */
export const PUBLIC_PAGES = {
  home: {
    path: '/',
    title: 'Find your perfect rescue dog',
    description:
      "Personalized rescue-dog matches for your lifestyle. Because finding your best friend shouldn't feel like a full-time job.",
  },
  find: {
    path: '/find',
    title: 'Find a rescue dog that fits your life',
    description:
      'Tell DogYenta where you live and what you are looking for, and see adoptable rescue dogs near you ranked by how well they match.',
  },
  about: {
    path: '/about',
    title: 'About',
    description: 'DogYenta helps people and rescue dogs find their match. How it works and why we built it.',
  },
  pricing: {
    path: '/pricing',
    title: 'Pricing: free to search, $9.99 a month for alerts',
    description: 'Search and match with rescue dogs for free. DogYenta Pro adds saved preferences and email alerts for $9.99 a month.',
  },
} as const;

export type PublicPage = keyof typeof PUBLIC_PAGES;

/** The full address of a path on the site. */
export function absoluteUrl(path: string): string {
  return `${getSiteUrl()}${path === '/' ? '/' : path}`;
}

/** Title, description and canonical address for one of the public pages. */
export function publicPageMetadata(page: PublicPage): Metadata {
  const { path, title, description } = PUBLIC_PAGES[page];
  return {
    title,
    description,
    alternates: { canonical: absoluteUrl(path) },
  };
}
