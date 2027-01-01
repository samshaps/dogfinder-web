/**
 * Shape and size limits for a /api/match-dogs request.
 *
 * The route is open to anonymous visitors and parts of each dog reach an AI
 * prompt, so nothing from the request is used until it has passed through
 * here. An over-long value is cut to its limit, not refused, so a real listing
 * with a long field still gets matched.
 *
 * How strict it is depends on where a value goes:
 * - A body that is not `{ userPreferences: object, dogs: list }` is refused.
 * - A field that reaches an AI prompt or the scoring must have the right type;
 *   a dog where one does not is left out, and the rest of the request goes on.
 * - Any other field of the wrong type is coerced or dropped, never refused.
 *
 * The limits are several times what the search provider and the results page
 * send: a listing has one or two breeds, a short name and a handful of tags.
 */
import { z } from 'zod';
import { blockedOrgIds, whyNotListable } from '@/lib/listing-attribution';

export const REQUEST_LIMITS = {
  dogs: 200,
  name: 120,
  shortText: 40, // age, size, energy, gender, a zip code, one preference value
  breed: 80,
  breedsPerDog: 6,
  tag: 60,
  tagsPerDog: 40,
  description: 4000,
  url: 2048,
  photosPerDog: 20,
  preferenceValues: 20,
  guidance: 2000,
} as const;

const L = REQUEST_LIMITS;

const cut = (max: number) => z.string().transform((value) => value.slice(0, max));
/** null means "not given"; a number is accepted where text is expected. */
const asText = (value: unknown) =>
  value === null ? undefined : typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
const asList = (max: number) => (value: unknown) =>
  value === null ? undefined : Array.isArray(value) ? value.slice(0, max) : value;

/** Text that reaches a prompt or the scoring: cut to `max`; a wrong type fails the dog. */
const text = (max: number) => z.preprocess(asText, cut(max).optional());
/** A list cut to `max` items before its items are looked at; a wrong type fails. */
const list = (max: number, itemMax: number) => z.preprocess(asList(max), z.array(text(itemMax).transform((v) => v ?? '')).optional());

/** The same, for fields that reach neither a prompt nor the scoring: a wrong type is dropped. */
const looseText = (max: number) => z.preprocess(asText, cut(max).optional().catch(undefined));
const looseList = (max: number, itemMax: number) =>
  z.preprocess(asList(max), z.array(cut(itemMax)).optional().catch(undefined));
const looseNumber = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : value),
  z.number().finite().optional().catch(undefined)
);
const looseBoolean = z.boolean().optional().catch(undefined);
const looseLevel = z.enum(['low', 'med', 'high']).optional().catch(undefined);

/** An organisation id as text; anything else is left out. */
const looseId = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).slice(0, 64))
  .optional()
  .catch(undefined);

const DogSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform((value) => String(value).slice(0, 64)),
    name: text(L.name).transform((v) => v ?? ''),
    breeds: list(L.breedsPerDog, L.breed).transform((v) => v ?? []),
    age: text(L.shortText).transform((v) => v ?? ''),
    size: text(L.shortText).transform((v) => v ?? ''),
    energy: text(L.shortText).transform((v) => v ?? ''),
    temperament: list(L.tagsPerDog, L.tag).transform((v) => v ?? []),
    rawDescription: text(L.description),
    gender: text(L.shortText),
    tags: list(L.tagsPerDog, L.tag),
    location: z
      .object({ distanceMi: looseNumber })
      .strip()
      .catch({})
      .optional()
      .transform((v) => v ?? {}),
    hypoallergenic: looseBoolean,
    shedLevel: looseLevel,
    groomingLoad: looseLevel,
    barky: looseBoolean,
    photos: looseList(L.photosPerDog, L.url),
    publishedAt: looseText(L.shortText),
    city: looseText(L.name),
    state: looseText(L.shortText),
    url: looseText(L.url),
    urlFallbackNote: looseText(300),
    shelter: z
      // The organisation ids stay with the dog so the blocklist can be applied to it.
      .object({ id: looseId, allIds: z.array(looseId).max(20).optional().catch(undefined), name: looseText(L.name), email: looseText(L.name), phone: looseText(L.shortText) })
      .strip()
      .optional()
      .catch(undefined),
  })
  // Unknown keys are dropped, so nothing unchecked travels with a dog.
  .strip();

const values = (max: number) => list(L.preferenceValues, max);
const TOUCHED_KEYS = ['age', 'size', 'energy', 'temperament', 'breedsInclude', 'breedsExclude'] as const;

const UserPreferencesSchema = z
  .object({
    zipCodes: values(L.shortText),
    // An unreadable radius is left out, and the default applies.
    radiusMi: looseNumber,
    breedsInclude: values(L.breed),
    breedsExclude: values(L.breed),
    age: values(L.shortText),
    size: values(L.shortText),
    energy: text(L.shortText),
    temperament: values(L.tag),
    guidance: text(L.guidance),
    touched: z
      .object(Object.fromEntries(TOUCHED_KEYS.map((key) => [key, looseBoolean])) as Record<(typeof TOUCHED_KEYS)[number], typeof looseBoolean>)
      .strip()
      .optional()
      .catch(undefined),
  })
  .strip();

type ParsedDog = z.infer<typeof DogSchema>;
type ParsedPreferences = z.infer<typeof UserPreferencesSchema>;

export type MatchDogsRequest =
  | { ok: false }
  | { ok: true; userPreferences: ParsedPreferences; dogs: ParsedDog[]; droppedDogs: number; notListable: number };

/** Drop keys whose value is undefined, so "not given" looks the same however it arrived. */
function compact<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

/**
 * Check a request body. Refuses a body of the wrong overall shape; leaves out
 * any single dog that cannot be used and reports how many were left out.
 */
export function parseMatchDogsRequest(body: unknown): MatchDogsRequest {
  if (typeof body !== 'object' || body === null) return { ok: false };
  const { userPreferences, dogs } = body as { userPreferences?: unknown; dogs?: unknown };
  if (typeof userPreferences !== 'object' || userPreferences === null || Array.isArray(userPreferences)) return { ok: false };
  if (!Array.isArray(dogs) || dogs.length > L.dogs) return { ok: false };

  const preferences = UserPreferencesSchema.safeParse(userPreferences);
  if (!preferences.success) return { ok: false };

  const usable: ParsedDog[] = [];
  const blocked = blockedOrgIds();
  let notListable = 0;
  for (const dog of dogs) {
    const parsed = DogSchema.safeParse(dog);
    if (parsed.success) {
      const clean = compact(parsed.data);
      if (clean.shelter) clean.shelter = compact(clean.shelter);
      // The same rule as everywhere a dog is shown: it names its organisation, and the
      // organisation has not asked to be removed. Otherwise it does not reach the AI step.
      if (whyNotListable(clean, blocked)) {
        notListable++;
        continue;
      }
      usable.push(clean);
    }
  }
  return {
    ok: true,
    userPreferences: compact(preferences.data),
    dogs: usable,
    droppedDogs: dogs.length - usable.length - notListable,
    notListable,
  };
}
