import { z } from 'zod';
import type { EmailDogMatch } from './types';
import { keepListable, organisationName } from '@/lib/listing-attribution';

const emailSchema = z.string().email();

/**
 * Return the listing link only if it is an absolute http(s) URL, otherwise null.
 *
 * /api/dogs sets `url` to null when the shelter's listing link fails validation
 * (lib/dogProviders.ts). The alert email must carry that through as "no link"
 * rather than inventing a placeholder such as '#', which is not a URL and made
 * the whole email fail template validation.
 */
export function toListingUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}

/**
 * Convert a normalized dog from /api/dogs into the shape the alert email template expects.
 */
export function toEmailDogMatch(dog: any, aiReason: string = ''): EmailDogMatch {
  const breeds: string[] =
    Array.isArray(dog.breeds) && dog.breeds.length > 0 ? dog.breeds : ['Mixed Breed'];
  // Only keep photos that are real URLs: one bad photo should not fail the whole email.
  const photos: string[] = Array.isArray(dog.photos)
    ? dog.photos.filter((photo: unknown): photo is string => toListingUrl(photo) !== null)
    : [];

  // Shelter contact data comes from the listing provider; drop a malformed address
  // rather than let it fail validation for the whole email.
  const shelterEmail =
    typeof dog.shelter?.email === 'string' && emailSchema.safeParse(dog.shelter.email.trim()).success
      ? dog.shelter.email.trim()
      : undefined;

  return {
    id: String(dog.id),
    name: dog.name || 'Unknown',
    breeds,
    age: dog.age || 'Unknown',
    size: dog.size || 'Unknown',
    energy: 'medium',
    temperament: Array.isArray(dog.tags) ? dog.tags : [],
    location: {
      city: dog.city || '',
      state: dog.state || '',
      distanceMi: dog.location?.distanceMi || 0,
    },
    photos,
    reasons: { primary150: aiReason, blurb50: '' },
    shelter: {
      // Empty when the listing has no organisation name; such a dog is not sent (see listableForEmail).
      name: organisationName(dog.shelter?.name) ?? '',
      url: toListingUrl(dog.shelter?.url) ?? undefined,
      email: shelterEmail,
      phone: dog.shelter?.phone || undefined,
    },
    url: toListingUrl(dog.url),
    publishedAt: dog.publishedAt,
  };
}

/**
 * The dogs that may go in an email: those with an organisation name, from an
 * organisation that has not asked to be removed. /api/dogs already drops the
 * rest; this is the last check before anything is sent.
 */
export function listableForEmail<T extends { shelter?: { id?: unknown; name?: unknown } | null }>(dogs: T[]): T[] {
  const { kept, noOrganisationName, blockedOrganisation } = keepListable(dogs);
  if (noOrganisationName > 0 || blockedOrganisation > 0) {
    console.warn('[email-alerts] listings dropped before sending', { noOrganisationName, blockedOrganisation });
  }
  return kept;
}
