/**
 * The line shown for a top match when the AI did not write one. It may say
 * only what the scoring matched or what the dog is, and is never edited after
 * it is built.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { article, buildFallbackReason, joinList, lastResortReason, matchedCategories } from '@/lib/fallback-reason';
import { generateTop3Reasoning } from '@/lib/explanation';
import { normalizeUserPreferences } from '@/lib/normalization';

const bella = (extra: Record<string, unknown> = {}) => ({ name: 'Bella', breeds: ['Husky'], size: 'large', ...extra });
const matched = (...matchedPrefs: string[]) => ({ matchedPrefs });

describe('template A: at least one preference matched', () => {
  it.each([
    [['large size'], 'Bella matches your size preference.'],
    [['adult age', 'large size'], 'Bella matches your age and size preferences.'],
    [['high energy', 'adult age', 'preferred breed'], 'Bella matches your breed, age and energy preferences.'],
    [['quiet', 'large size', 'preferred breed', 'high energy', 'adult age'], 'Bella matches your breed, age, size, energy and temperament preferences.'],
  ])('%j', (prefs, line) => {
    expect(buildFallbackReason(bella(), matched(...prefs), true)).toBe(line);
  });

  it('counts several temperament matches once', () => {
    expect(buildFallbackReason(bella(), matched('quiet', 'kid-friendly', 'adult age'), true)).toBe('Bella matches your age and temperament preferences.');
    expect(matchedCategories(['quiet', 'calm', 'cuddly'])).toEqual(['temperament']);
  });

  it('names kinds of preference, never their values', () => {
    const line = buildFallbackReason(bella(), matched('senior age', 'xl size', 'low energy', 'hypoallergenic'), true);
    for (const value of ['senior', 'xl', 'low', 'hypoallergenic']) expect(line).not.toContain(value);
  });

  it('ignores empty and malformed matched items', () => {
    expect(buildFallbackReason(bella(), { matchedPrefs: ['', '  ', null, 7, 'large size'] }, true)).toBe('Bella matches your size preference.');
    expect(buildFallbackReason(bella(), { matchedPrefs: 'large size' }, true)).toBe('Bella is a large Husky.');
  });
});

describe('template B: preferences given, none matched', () => {
  it.each([
    [bella(), 'Bella is a large Husky.'],
    [bella({ breeds: ['Akita'] }), 'Bella is a large Akita.'],
    [bella({ size: 'xl' }), 'Bella is an extra-large Husky.'],
    [bella({ size: undefined }), 'Bella is a Husky.'],
    [bella({ size: undefined, breeds: ['Irish Setter'] }), 'Bella is an Irish Setter.'],
    [bella({ size: 'giant-ish' }), 'Bella is a Husky.'],
    [bella({ breeds: [] }), 'Bella is a large dog.'],
    [bella({ breeds: [''], size: 'xl' }), 'Bella is an extra-large dog.'],
    [bella({ breeds: ['Mixed Breed'] }), 'Bella is a large mixed-breed dog.'],
    [bella({ breeds: ['mixed breed'], size: 'xl' }), 'Bella is an extra-large mixed-breed dog.'],
    [bella({ breeds: ['Mixed Breed'], size: undefined }), 'Bella is a mixed-breed dog.'],
    [bella({ breeds: [], size: undefined }), 'Bella is one of your top matches.'],
  ])('%j', (dog, line) => {
    expect(buildFallbackReason(dog, matched(), true)).toBe(line);
  });

  it('claims no match and repeats nothing the visitor asked for', async () => {
    // The visitor asked for a small, senior, low-energy, quiet Poodle; this dog is none of those.
    const prefs = normalizeUserPreferences({ zipCodes: ['10001'], radiusMi: 50, age: ['senior'], size: ['small'], energy: 'low', temperament: ['quiet'], breedsInclude: ['Poodle'] } as any);
    const dog: any = { id: '1', name: 'Tank', breeds: ['Husky'], age: 'young', size: 'large', energy: 'high', temperament: ['active'], location: { zip: '10001' } };
    const analysis: any = { dogId: '1', score: 10, matchedPrefs: [], unmetPrefs: ['senior age', 'small size'], reasons: {} };

    const { primary } = await generateTop3Reasoning(dog, analysis, prefs, { useAi: false });

    expect(primary).toBe('Tank is a large Husky.');
    expect(primary).not.toMatch(/match/i);
    for (const asked of ['small', 'senior', 'low', 'quiet', 'Poodle']) expect(primary.toLowerCase()).not.toContain(asked.toLowerCase());
  });
});

describe('template C: no preferences given', () => {
  it.each([
    [bella({ breeds: ['Golden Retriever'] }), 'Bella is a Golden Retriever, a breed known for being friendly and intelligent.'],
    [bella({ breeds: ['Australian Shepherd'] }), 'Bella is an Australian Shepherd, a breed known for being highly intelligent and energetic.'],
    [bella({ breeds: ['Xoloitzcuintli'] }), 'Bella is a Xoloitzcuintli.'],
    [bella({ breeds: ['Great Pyrenees'] }), 'Bella is a Great Pyrenees, a breed known for being calm and protective.'],
    [bella({ breeds: ['Poodle'] }), 'Bella is a Poodle, a breed known for being intelligent and easy to train.'],
    // Only an exact breed name gets the breed line.
    [bella({ breeds: ['Labrador Retriever Mix'] }), 'Bella is a Labrador Retriever Mix.'],
    [bella({ breeds: ['Miniature Poodle'] }), 'Bella is a Miniature Poodle.'],
    [bella({ breeds: ['English Bulldog'] }), 'Bella is an English Bulldog.'],
    [bella({ breeds: ['Mixed Breed'] }), 'Bella is a mixed-breed dog.'],
    [bella({ breeds: [] }), 'Bella is one of your top matches.'],
  ])('%j', (dog, line) => {
    expect(buildFallbackReason(dog, matched(), false)).toBe(line);
  });

  it('makes no match claim even if the scoring reported matches', () => {
    expect(buildFallbackReason(bella({ breeds: ['Beagle'] }), matched('adult age'), false)).toBe('Bella is a Beagle, a breed known for being friendly and curious.');
  });
});

describe('breed descriptions', () => {
  const breeds = ['Great Pyrenees', 'Australian Shepherd', 'Golden Retriever', 'Labrador Retriever', 'German Shepherd', 'Border Collie', 'Beagle', 'Poodle', 'Bulldog', 'Siberian Husky'];

  it('gives each listed breed exactly two traits, joined by "and"', () => {
    for (const breed of breeds) {
      const line = buildFallbackReason(bella({ breeds: [breed] }), matched(), false);
      expect(line).toMatch(new RegExp(`^Bella is an? ${breed}, a breed known for being [a-z ]+ and [a-z ]+\\.$`));
    }
  });

  it('says nothing medical and nothing about who the dog suits', () => {
    for (const breed of breeds) {
      const line = buildFallbackReason(bella({ breeds: [breed] }), matched(), false);
      expect(line).not.toMatch(/hypoallergenic|kids|famil|apartment|owners|giants|dogs\b|beautiful|versatile/i);
    }
  });
});

describe('every line', () => {
  const dogs = [bella(), bella({ size: 'xl' }), bella({ breeds: [] }), bella({ breeds: ['Poodle'], size: undefined }), bella({ name: 'Mr. Biscuit' }), bella({ name: '  Luna  ' }), bella({ breeds: ['Great Pyrenees'] })];
  const analyses = [matched(), matched('quiet'), matched('adult age', 'large size', 'preferred breed')];

  it('starts with the name, ends with one full stop, and has no empty slot', () => {
    for (const dog of dogs) for (const analysis of analyses) for (const hasPrefs of [true, false]) {
      const line = buildFallbackReason(dog, analysis, hasPrefs);
      const name = String(dog.name).trim();
      expect(line.startsWith(`${name} `)).toBe(true);
      expect(line).toMatch(/[^.]\.$/);
      expect(line).not.toMatch(/\s{2,}|\s[.,]|\band \.|undefined|null|wonderful|great potential/);
    }
  });

  it('falls back to a simpler line rather than cutting one short', () => {
    const longBreed = 'Very '.repeat(120) + 'Long Breed';
    expect(buildFallbackReason(bella({ breeds: [longBreed] }), matched(), true)).toBe('Bella is one of your top matches.');
    const longName = 'B'.repeat(540);
    expect(buildFallbackReason(bella({ name: longName }), matched('adult age', 'large size'), true)).toBe(`${longName} is one of your top matches.`);
  });

  it('uses the last resort when anything throws or the dog has no name', () => {
    const exploding: any = { name: 'Bella', get breeds() { throw new Error('boom'); } };
    expect(buildFallbackReason(exploding, matched(), true)).toBe('Bella is one of your top matches.');
    expect(buildFallbackReason(undefined as any, undefined, true)).toBe('This dog is one of your top matches.');
    expect(lastResortReason({ name: '' })).toBe('This dog is one of your top matches.');
  });
});

describe('table lookups', () => {
  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf'])('treats a size of "%s" as no size', (size) => {
    const line = buildFallbackReason({ name: 'Bella', breeds: ['Husky'], size }, undefined, true);

    expect(line).toBe('Bella is a Husky.');
    expect(line).not.toMatch(/function|native code|\[object/);
  });

  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty'])('treats a breed of "%s" as a breed with no known traits', (breed) => {
    const line = buildFallbackReason({ name: 'Bella', breeds: [breed], size: 'large' }, undefined, false);

    expect(line).toBe(`Bella is a ${breed}.`);
    expect(line).not.toMatch(/function|native code|\[object|known for/);
  });
});

describe('breed line and the number of listed breeds', () => {
  it('gives the breed line to a dog with exactly one listed breed that is in the table', () => {
    expect(buildFallbackReason({ name: 'Bella', breeds: ['Beagle'] }, undefined, false)).toBe('Bella is a Beagle, a breed known for being friendly and curious.');
  });

  it.each([
    [['Beagle', 'Poodle']],
    [['Beagle', 'Mixed Breed']],
    [['Beagle', 'Terrier', 'Hound']],
  ])('gives the plain line to a dog listed as %j', (breeds) => {
    expect(buildFallbackReason({ name: 'Bella', breeds }, undefined, false)).toBe('Bella is a Beagle.');
  });

  it('does not count empty entries as breeds', () => {
    expect(buildFallbackReason({ name: 'Bella', breeds: ['Beagle', '', '  '] }, undefined, false)).toBe('Bella is a Beagle, a breed known for being friendly and curious.');
  });
});

describe('lists and articles', () => {
  it('joins one, two and three or more items', () => {
    expect(joinList(['a'])).toBe('a');
    expect(joinList(['a', 'b'])).toBe('a and b');
    expect(joinList(['a', 'b', 'c'])).toBe('a, b and c');
    expect(joinList(['a', '', ' ', 'b'])).toBe('a and b');
    expect(joinList([])).toBe('');
  });

  it('picks "a" or "an" by the next word\'s first letter', () => {
    expect(article('Akita')).toBe('an');
    expect(article('extra-large')).toBe('an');
    expect(article('Husky')).toBe('a');
  });
});

describe('through generateTop3Reasoning', () => {
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'log').mockImplementation(() => {}); });
  afterEach(() => vi.restoreAllMocks());

  it('returns the built line untouched: nothing is appended and no word is removed', async () => {
    // "quiet" is asked for and not matched; the old post-processing appended "Matches your quiet."
    const prefs = normalizeUserPreferences({ zipCodes: ['10001'], radiusMi: 50, temperament: ['quiet'] } as any);
    const dog: any = { id: '1', name: 'Max', breeds: ['Husky'], age: 'young', size: 'large', energy: 'high', temperament: ['active'], location: { zip: '10001' } };

    const none = await generateTop3Reasoning(dog, { dogId: '1', score: 10, matchedPrefs: [], unmetPrefs: [], reasons: {} } as any, prefs, { useAi: false });
    expect(none.primary).toBe('Max is a large Husky.');

    // No preferences at all: the old post-processing deleted a word and left "intelligent and ."
    const noPrefs = normalizeUserPreferences({ zipCodes: ['10001'], radiusMi: 50 } as any);
    const poodle: any = { ...dog, name: 'Luna', breeds: ['Poodle'] };
    const built = await generateTop3Reasoning(poodle, { dogId: '1', score: 10, matchedPrefs: [], unmetPrefs: [], reasons: {} } as any, noPrefs, { useAi: false });
    expect(built.primary).toBe('Luna is a Poodle, a breed known for being intelligent and easy to train.');
  });
});
