/**
 * Shape and size limits for a /api/match-dogs request.
 *
 * The route is open to anonymous visitors and parts of each dog reach an AI
 * prompt, so nothing from the request is used until it has passed through
 * here. A wrong shape is refused. An over-long value is cut to its limit, not
 * refused, so a real listing with a long field still gets matched.
 *
 * The limits are several times what the search provider and the results page
 * send: a listing has one or two breeds, a short name and a handful of tags.
 */
import { z } from 'zod';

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

const text = (max: number) => z.string().transform((value) => value.slice(0, max));
/** A list cut to `max` items before its items are looked at. */
const list = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z.preprocess((value) => (Array.isArray(value) ? value.slice(0, max) : value), z.array(item));

const L = REQUEST_LIMITS;

const DogSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform((value) => String(value).slice(0, 64)),
    // A missing field is tolerated (empty); a field of the wrong type is refused.
    name: text(L.name).optional().default(''),
    breeds: list(text(L.breed), L.breedsPerDog).optional().default([]),
    age: text(L.shortText).optional().default(''),
    size: text(L.shortText).optional().default(''),
    energy: text(L.shortText).optional().default(''),
    temperament: list(text(L.tag), L.tagsPerDog).optional().default([]),
    location: z.object({ distanceMi: z.number().optional().nullable() }).passthrough().optional().default({}),
    hypoallergenic: z.boolean().optional(),
    shedLevel: z.enum(['low', 'med', 'high']).optional(),
    groomingLoad: z.enum(['low', 'med', 'high']).optional(),
    barky: z.boolean().optional(),
    rawDescription: text(L.description).optional(),
    gender: text(L.shortText).optional(),
    photos: list(text(L.url), L.photosPerDog).optional(),
    publishedAt: text(L.shortText).optional().nullable(),
    city: text(L.name).optional().nullable(),
    state: text(L.shortText).optional().nullable(),
    tags: list(text(L.tag), L.tagsPerDog).optional(),
    url: text(L.url).optional().nullable(),
    urlFallbackNote: text(300).optional().nullable(),
    shelter: z
      .object({
        name: text(L.name).optional().nullable(),
        email: text(L.name).optional().nullable(),
        phone: text(L.shortText).optional().nullable(),
      })
      .optional()
      .nullable(),
  })
  // Unknown keys are dropped, so nothing unchecked travels with a dog.
  .strip();

const values = (max: number) => list(text(max), L.preferenceValues).optional();

const UserPreferencesSchema = z
  .object({
    zipCodes: values(L.shortText),
    radiusMi: z.number().finite().optional(),
    breedsInclude: values(L.breed),
    breedsExclude: values(L.breed),
    age: values(L.shortText),
    size: values(L.shortText),
    energy: text(L.shortText).optional().nullable(),
    temperament: values(L.tag),
    guidance: text(L.guidance).optional().nullable(),
    touched: z.record(z.string().max(L.shortText), z.boolean()).optional(),
  })
  .strip();

export const MatchDogsRequestSchema = z.object({
  userPreferences: UserPreferencesSchema,
  dogs: z.array(DogSchema).max(L.dogs),
});

export type MatchDogsRequest = z.infer<typeof MatchDogsRequestSchema>;
