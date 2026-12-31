/**
 * Excluded breeds for alert emails.
 *
 * The site drops excluded breeds in its matching step (lib/filtering.ts), which
 * the alert job does not run. This applies the same rule with the same two
 * functions, so an alert and the results page agree on which dogs are
 * excluded, including aliases, mixes and breed families. Like the site, it
 * looks at a dog's breeds, tags and description.
 */
import { dogBreedHit, expandUserBreedsV2 } from '@/utils/breedFuzzy';

/** The subscriber's excluded breeds as clean strings; anything else is dropped. */
export function toExcludedBreeds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/** Dogs from /api/dogs with every dog of an excluded breed removed. */
export function dropExcludedBreeds<T extends Record<string, any>>(dogs: T[], excludedBreeds: unknown): T[] {
  const excluded = toExcludedBreeds(excludedBreeds);
  if (excluded.length === 0) return dogs;
  const expanded = expandUserBreedsV2(excluded).expanded;
  if (expanded.length === 0) return dogs;

  return dogs.filter((dog) => {
    const tags: string[] = Array.isArray(dog.tags) ? dog.tags.filter((tag: unknown) => typeof tag === 'string') : [];
    // The same three fields, built the same way, as the results page gives the matching step.
    return !dogBreedHit(
      {
        breeds: Array.isArray(dog.breeds) ? dog.breeds.filter((breed: unknown) => typeof breed === 'string') : [],
        tags,
        rawDescription: (typeof dog.description === 'string' && dog.description) || tags.join(', '),
      },
      expanded
    ).hit;
  });
}
