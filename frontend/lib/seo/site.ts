/**
 * The site's public address, and whether this deployment may be indexed.
 * Robots, the sitemap, canonical tags and social tags all read from here.
 */
import type { Metadata } from 'next';

/** The address the site is served at today; the bare domain redirects to it. */
export const DEFAULT_SITE_URL = 'https://www.dogyenta.com';

export const SITE_NAME = 'DogYenta';

/**
 * True for a host name that cannot be the public site: a local or private
 * address, or a name that only resolves inside a network.
 */
function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (!host.includes('.') && !host.includes(':')) return true; // a bare machine name
  if (host.includes(':')) {
    // IPv6: loopback, unspecified, unique-local (fc00::/7) and link-local (fe80::/10).
    return host === '::1' || host === '::' || /^f[cd]/.test(host) || /^fe[89ab]/.test(host) || host.startsWith('::ffff:');
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  return (
    a === 0 || a === 10 || a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/**
 * The site address, without a trailing slash. NEXT_PUBLIC_BASE_URL overrides
 * the default only when it is an https address on a public host: the
 * production site is https, so anything else is a local or test value.
 */
export function getSiteUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_BASE_URL ?? '').trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === 'https:' && !isPrivateHost(url.hostname)) return url.origin;
    } catch {
      // Not an address: fall through to the default.
    }
  }
  return DEFAULT_SITE_URL;
}

/**
 * Only the production deployment may be indexed. Staging, previews and local
 * runs are not: Vercel sets VERCEL_ENV to "production" on production alone.
 *
 * The noindex tag on each page is fixed when the site is built, from the
 * VERCEL_ENV of that build. A build made anywhere that does not set it,
 * including another host, marks every page noindex. That is deliberate: when
 * in doubt the site stays out of search engines.
 */
export function isIndexable(): boolean {
  return process.env.VERCEL_ENV === 'production';
}

/** Listings on the /adopt pages are fetched from the provider at most once a day per page. */
export const ADOPT_LISTINGS_REVALIDATE_SECONDS = 60 * 60 * 24;

/** How many dogs an /adopt page shows. */
export const ADOPT_PAGE_DOG_LIMIT = 24;

/**
 * How many dogs a breed page asks the provider for, in its one call. More than
 * it shows, because the page drops dogs whose labels do not match the breed
 * (a search for "Collie" also returns Border Collies). 50 is the provider's
 * largest page.
 */
export const ADOPT_BREED_FETCH_LIMIT = 50;

/**
 * How long an /adopt page waits for the listings provider. Short, so that a
 * provider that hangs still leaves time to build and store the "couldn't load"
 * page instead of the request timing out with nothing stored.
 */
export const ADOPT_PROVIDER_TIMEOUT_MS = 8000;

/** Search engines cut descriptions at about this many characters. */
export const META_DESCRIPTION_MAX = 160;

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

/**
 * The metadata every page inherits from the root layout. It sets no canonical
 * address: a canonical here would be inherited by every page that does not set
 * its own, and would tell search engines they are all the home page.
 */
export function rootLayoutMetadata(): Metadata {
  return {
    metadataBase: new URL(getSiteUrl()),
    title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
    description: 'Find your perfect rescue dog with DogYenta',
    // Staging, previews and local runs must not be indexed.
    ...(isIndexable() ? {} : { robots: { index: false, follow: false } }),
  };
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

/**
 * A description of at most META_DESCRIPTION_MAX characters: whole sentences
 * where they fit, otherwise whole words and an ellipsis.
 */
export function capDescription(text: string, max: number = META_DESCRIPTION_MAX): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  // A sentence ends at ". " after a word of three or more lower-case letters, so "St. Louis" is not split.
  const sentences = clean.split(/(?<=[a-z0-9)]{3}[.!?])\s+(?=[A-Z])/);
  let kept = '';
  for (const sentence of sentences) {
    const next = kept ? `${kept} ${sentence}` : sentence;
    if (next.length > max) break;
    kept = next;
  }
  if (kept) return kept;
  const cut = clean.slice(0, max - 1);
  // Drop a word that the cut landed inside.
  const whole = clean[max - 1] === ' ' || !cut.includes(' ') ? cut : cut.slice(0, cut.lastIndexOf(' '));
  return `${whole.replace(/[,;:.\s]+$/, '')}…`;
}

/**
 * What an /adopt page has to show:
 *  - "listed": it has its listings (or, for a breed, the provider says there are none);
 *  - "empty": a city page with no dogs to show;
 *  - "failed": the listings could not be loaded, or could not be narrowed to the page.
 */
export type AdoptPageState = 'listed' | 'empty' | 'failed';

/**
 * The robots value for an /adopt page. A page's own value replaces the root
 * layout's rather than adding to it, so the environment is decided here too:
 * outside production nothing is indexed or followed; in production a page
 * without its listings stays out of the index until it is rebuilt.
 */
export function adoptRobots(state: AdoptPageState): { index: boolean; follow: boolean } | undefined {
  if (!isIndexable()) return { index: false, follow: false };
  if (state !== 'listed') return { index: false, follow: true };
  return undefined;
}

/** Title, description, canonical address and robots value for an /adopt page. */
export function adoptPageMetadata(page: {
  title: string;
  description: string;
  path: string;
  state?: AdoptPageState;
}): Metadata {
  const state = page.state ?? 'listed';
  const url = absoluteUrl(page.path);
  const description = capDescription(page.description);
  const robots = adoptRobots(state);
  return {
    title: page.title,
    description,
    // A page that failed to load its listings names no canonical address.
    ...(state === 'failed' ? {} : { alternates: { canonical: url } }),
    openGraph: { type: 'website', url, title: `${page.title} | ${SITE_NAME}`, description },
    twitter: { card: 'summary_large_image', title: `${page.title} | ${SITE_NAME}`, description },
    // Left out, not set to undefined, when there is nothing to say: an explicit value replaces the layout's.
    ...(robots ? { robots } : {}),
  };
}
