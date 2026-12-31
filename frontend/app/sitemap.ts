import type { MetadataRoute } from 'next';
import { absoluteUrl, isIndexable, PUBLIC_PAGES } from '@/lib/seo/site';

export const dynamic = 'force-dynamic';

/**
 * The public pages that exist today, and nothing else. No dates: none of
 * these pages has a real "last changed" date to give.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  // Staging, previews and local runs list nothing.
  if (!isIndexable()) return [];

  return Object.values(PUBLIC_PAGES).map(({ path }) => ({ url: absoluteUrl(path) }));
}
