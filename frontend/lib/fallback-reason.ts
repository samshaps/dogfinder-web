/**
 * The reason shown for a top match when the AI did not write one.
 *
 * Rules these lines follow:
 *  - built only from what the scoring matched (analysis.matchedPrefs) and the
 *    dog's own fields, never from what the visitor asked for;
 *  - never edited after they are built: a line that fails a check is thrown
 *    away and the next simpler one is used;
 *  - no empty slots; lists read "a", "a and b", "a, b and c";
 *  - every line starts with the dog's name and ends with one full stop.
 */
import { COPY_MAX } from './constants/copyLimits';

type FallbackDog = { name?: string; breeds?: string[]; size?: string };

const CATEGORY_ORDER = ['breed', 'age', 'size', 'energy', 'temperament'] as const;
type Category = (typeof CATEGORY_ORDER)[number];

const SIZE_WORDS: Record<string, string> = { small: 'small', medium: 'medium', large: 'large', xl: 'extra-large' };

// What each breed is known for. Read as "a breed known for being <trait>".
const BREED_TRAITS: Record<string, string[]> = {
  'great pyrenees': ['gentle giants', 'protective', 'calm', 'loyal', 'excellent with families'],
  'australian shepherd': ['highly intelligent', 'energetic', 'loyal', 'excellent working dogs', 'great with active families'],
  'golden retriever': ['friendly', 'intelligent', 'loyal', 'great with kids', 'easy to train'],
  'labrador retriever': ['friendly', 'outgoing', 'loyal', 'great family dogs', 'easy to train'],
  'german shepherd': ['intelligent', 'loyal', 'protective', 'versatile', 'excellent working dogs'],
  'border collie': ['highly intelligent', 'energetic', 'loyal', 'excellent herding dogs', 'great for active owners'],
  'beagle': ['friendly', 'curious', 'great with kids', 'loyal', 'good family dogs'],
  'poodle': ['intelligent', 'hypoallergenic', 'loyal', 'easy to train', 'great family dogs'],
  'bulldog': ['calm', 'friendly', 'loyal', 'great apartment dogs', 'good with kids'],
  'siberian husky': ['energetic', 'friendly', 'loyal', 'beautiful', 'great for active families'],
};

const clean = (value: unknown): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

/** "a", "a and b", "a, b and c". Empty items are left out. */
export function joinList(items: string[]): string {
  const present = items.map(clean).filter(Boolean);
  if (present.length <= 1) return present[0] ?? '';
  return `${present.slice(0, -1).join(', ')} and ${present[present.length - 1]}`;
}

/** "a" or "an", by the first letter of the word that follows. */
export function article(nextWord: string): 'a' | 'an' {
  return /^[aeiou]/i.test(clean(nextWord)) ? 'an' : 'a';
}

/** The kinds of preference the scoring matched, without their values, in a fixed order. */
export function matchedCategories(matchedPrefs: unknown): Category[] {
  const found = new Set<Category>();
  for (const raw of Array.isArray(matchedPrefs) ? matchedPrefs : []) {
    const item = clean(raw).toLowerCase();
    if (!item) continue;
    if (item === 'preferred breed') found.add('breed');
    else if (item.endsWith(' age')) found.add('age');
    else if (item.endsWith(' size')) found.add('size');
    else if (item.endsWith(' energy')) found.add('energy');
    else found.add('temperament');
  }
  return CATEGORY_ORDER.filter((category) => found.has(category));
}

/** The last resort: says only what is true of any top match. */
export function lastResortReason(dog: FallbackDog): string {
  return `${clean(dog?.name) || 'This dog'} is one of your top matches.`;
}

/** A finished line is used only if it passes every check; it is never repaired. */
function acceptable(line: string, name: string): boolean {
  return (
    line.startsWith(`${name} `) &&
    line.endsWith('.') &&
    !line.endsWith('..') &&
    !/\s{2,}|\s[.,]|,,|\band\s*\.|\bundefined\b|\bnull\b/.test(line) &&
    line.length <= COPY_MAX.TOP
  );
}

function breedTraits(breed: string): string[] {
  const key = breed.toLowerCase();
  const tableKey = BREED_TRAITS[key] ? key : Object.keys(BREED_TRAITS).find((known) => key.includes(known));
  return tableKey ? BREED_TRAITS[tableKey].slice(0, 2) : [];
}

/**
 * @param hasPreferences whether the visitor gave any preferences. It only
 *   chooses the template; no stated preference is ever put into the line.
 */
export function buildFallbackReason(
  dog: FallbackDog,
  analysis: { matchedPrefs?: unknown } | undefined,
  hasPreferences: boolean
): string {
  try {
    const name = clean(dog?.name);
    if (!name) return lastResortReason(dog);
    const breed = clean(dog?.breeds?.[0]);
    const size = SIZE_WORDS[clean(dog?.size).toLowerCase()] ?? '';
    const candidates: string[] = [];

    const describesDog = () => {
      if (size && breed) candidates.push(`${name} is ${article(size)} ${size} ${breed}.`);
      if (breed) candidates.push(`${name} is ${article(breed)} ${breed}.`);
      else if (size) candidates.push(`${name} is ${article(size)} ${size} dog.`);
    };

    if (hasPreferences) {
      // A: at least one preference matched. Names the kinds matched, not their values.
      const categories = matchedCategories(analysis?.matchedPrefs);
      if (categories.length > 0) {
        candidates.push(`${name} matches your ${joinList(categories)} ${categories.length === 1 ? 'preference' : 'preferences'}.`);
      }
      // B: nothing matched (or A failed a check). Describes the dog and claims no match.
      describesDog();
    } else if (breed) {
      // C: no preferences given.
      const traits = joinList(breedTraits(breed));
      if (traits) candidates.push(`${name} is ${article(breed)} ${breed}, a breed known for being ${traits}.`);
      candidates.push(`${name} is ${article(breed)} ${breed}.`);
    }

    return candidates.find((line) => acceptable(line, name)) ?? lastResortReason(dog);
  } catch {
    return lastResortReason(dog);
  }
}
