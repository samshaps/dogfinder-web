import type { MetadataRoute } from 'next';
import { getSiteUrl, isIndexable } from '@/lib/seo/site';

// Read the environment on each request, so the answer always matches the deployment.
export const dynamic = 'force-dynamic';

/** Paths that are not for search engines: the API, sign-in, and pages about one person's account or search. */
export const DISALLOWED_PATHS = ['/api/', '/auth/', '/profile', '/results', '/unsubscribe', '/rate-limit'];

export default function robots(): MetadataRoute.Robots {
  // Staging, previews and local runs: nothing may be crawled.
  if (!isIndexable()) {
    return { rules: [{ userAgent: '*', disallow: '/' }] };
  }

  return {
    rules: [{ userAgent: '*', allow: '/', disallow: DISALLOWED_PATHS }],
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
