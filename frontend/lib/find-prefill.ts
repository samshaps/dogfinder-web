/**
 * A ZIP code or breed carried into the search form by a link, e.g. /find?zip=78701
 * or /find?breed=Beagle. Anything that is not a 5-digit ZIP code or a short breed
 * name is ignored.
 */
export interface FindPrefill {
  zip?: string;
  breed?: string;
}

const MAX_BREED_LENGTH = 80;

export function readFindPrefill(search: string): FindPrefill {
  const params = new URLSearchParams(search);
  const prefill: FindPrefill = {};

  const zip = (params.get('zip') ?? '').trim();
  if (/^\d{5}$/.test(zip)) prefill.zip = zip;

  const breed = (params.get('breed') ?? '').trim();
  // Letters, spaces, hyphens and apostrophes only: this text is shown in the form.
  if (breed && breed.length <= MAX_BREED_LENGTH && /^[\p{L}][\p{L} '\-]*$/u.test(breed)) prefill.breed = breed;

  return prefill;
}

interface PrefillableForm {
  zipCodes: string[];
  includeBreeds: string[];
  touched: { breedsInclude: boolean };
}

/** Adds the linked ZIP code and breed to the form, keeping whatever is already there. */
export function applyFindPrefill<T extends PrefillableForm>(form: T, prefill: FindPrefill): T {
  let next = form;
  if (prefill.zip && !form.zipCodes.includes(prefill.zip)) {
    next = { ...next, zipCodes: [...next.zipCodes, prefill.zip] };
  }
  if (prefill.breed && !form.includeBreeds.includes(prefill.breed)) {
    next = {
      ...next,
      includeBreeds: [...next.includeBreeds, prefill.breed],
      touched: { ...next.touched, breedsInclude: true },
    };
  }
  return next;
}
