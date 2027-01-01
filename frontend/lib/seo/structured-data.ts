import { getSiteUrl, SITE_NAME } from './site';

/**
 * JSON-LD builders for programmatic SEO pages. Kept to schema.org types Google
 * documents for breadcrumbs, item lists and FAQs.
 */

export interface Crumb {
  name: string;
  path: string;
}

export function breadcrumbJsonLd(crumbs: Crumb[]) {
  const site = getSiteUrl();
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: `${site}${c.path}`,
    })),
  };
}

/**
 * The page as a collection. It carries no list of dogs: the provider's terms
 * require the organisation to be shown with a dog wherever its data appears,
 * and hidden data for search engines is not somewhere a visitor sees it.
 */
export function collectionPageJsonLd(opts: { name: string; description: string; path: string }) {
  const site = getSiteUrl();
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: opts.name,
    description: opts.description,
    url: `${site}${opts.path}`,
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: site },
  };
}

export interface Faq {
  question: string;
  answer: string;
}

export function faqJsonLd(faqs: Faq[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
  };
}

/**
 * Structured data as text for a script tag. Every "<" is written as \u003c, so
 * text from a listing can never close the tag or open another.
 */
export function serializeJsonLd(item: object): string {
  return JSON.stringify(item).replace(/</g, '\\u003c');
}
