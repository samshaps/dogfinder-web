/**
 * The link from an alert email to the results page.
 *
 * The results page reads its search only from the URL, so a link without one
 * shows dogs from anywhere. These helpers carry the subscriber's own search
 * (the same one the alert job ran) in the form app/results/page.tsx parses:
 * comma-joined lists, and a t_<field>=1 flag beside each filter, without which
 * the page ignores that filter.
 *
 * Only the search goes into the URL. Nothing that identifies the person does.
 */

export type EmailSearch = {
  zip?: string;
  radius?: number;
  age?: string[];
  size?: string[];
  includeBreeds?: string[];
  excludeBreeds?: string[];
};

function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    // A comma inside a value would be read by the page as a separator.
    .map((item) => item.replace(/,/g, ' ').trim())
    .filter((item) => item.length > 0 && item.length <= 60)
    .slice(0, 20);
}

/**
 * Reduce whatever the alert job searched with to a strictly typed search.
 * Anything malformed is dropped rather than passed on, so a bad stored value
 * can never fail the email's validation or end up in a link.
 */
export function toEmailSearch(raw: unknown): EmailSearch {
  const source = (raw ?? {}) as Record<string, unknown>;
  const search: EmailSearch = {};

  const zip = typeof source.zip === 'string' ? source.zip.trim() : '';
  if (/^\d{5}$/.test(zip)) search.zip = zip;

  const radius = Number(source.radius);
  if (Number.isFinite(radius) && radius >= 1 && radius <= 500) search.radius = Math.round(radius);

  const age = cleanList(source.age);
  if (age.length) search.age = age;
  const size = cleanList(source.size);
  if (size.length) search.size = size;
  const includeBreeds = cleanList(source.includeBreeds);
  if (includeBreeds.length) search.includeBreeds = includeBreeds;
  const excludeBreeds = cleanList(source.excludeBreeds);
  if (excludeBreeds.length) search.excludeBreeds = excludeBreeds;

  return search;
}

/** `/results` with the search as a query string, or bare `/results` when there is no zip. */
export function buildResultsPath(search: EmailSearch | undefined): string {
  const clean = toEmailSearch(search);
  // Without a zip the page cannot show the subscriber's area, and filters alone would mislead.
  if (!clean.zip) return '/results';

  const params = new URLSearchParams();
  params.set('zip', clean.zip);
  if (clean.radius) params.set('radius', String(clean.radius));
  if (clean.age) {
    params.set('age', clean.age.join(','));
    params.set('t_age', '1');
  }
  if (clean.size) {
    params.set('size', clean.size.join(','));
    params.set('t_size', '1');
  }
  if (clean.includeBreeds) {
    params.set('includeBreeds', clean.includeBreeds.join(','));
    params.set('t_breedsInclude', '1');
  }
  if (clean.excludeBreeds) {
    params.set('excludeBreeds', clean.excludeBreeds.join(','));
    params.set('t_breedsExclude', '1');
  }
  return `/results?${params.toString()}`;
}
