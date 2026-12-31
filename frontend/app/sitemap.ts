import type { MetadataRoute } from 'next';
import { BREEDS } from '@/lib/seo/breeds';
import { CITIES } from '@/lib/seo/cities';
import { absoluteUrl, isIndexable, PUBLIC_PAGES } from '@/lib/seo/site';

export const dynamic = 'force-dynamic';

/**
 * The public pages, the /adopt hub and city index, and one page per listed breed
 * and city. No dates: none of these pages has a real "last changed" date to give.
 * Breed-in-a-city pages are held back and are not listed.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  // Staging, previews and local runs list nothing.
  if (!isIndexable()) return [];

  const paths = [
    ...Object.values(PUBLIC_PAGES).map((page) => page.path),
    '/adopt',
    '/adopt/near',
    ...BREEDS.map((breed) => `/adopt/${breed.slug}`),
    ...CITIES.map((city) => `/adopt/near/${city.slug}`),
  ];
  return paths.map((path) => ({ url: absoluteUrl(path) }));
}
