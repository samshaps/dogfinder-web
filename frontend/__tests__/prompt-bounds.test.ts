/**
 * Second line of defence for AI prompts: whatever a caller hands to
 * buildFactPack, the facts that go into a prompt are bounded.
 */
import { describe, expect, it } from 'vitest';
import { buildFactPack, FACT_LIMITS } from '@/lib/facts';
import { parseMatchDogsRequest, REQUEST_LIMITS } from '@/lib/api/match-dogs-request';
import { normalizeUserPreferences } from '@/lib/normalization';

const prefs = normalizeUserPreferences({ zipCodes: ['10001'], radiusMi: 50, age: ['adult'], temperament: ['quiet'] } as any);
const huge = 'x'.repeat(300_000);

describe('buildFactPack', () => {
  it('cuts each fact and the number of facts, however much it is given', () => {
    const dog: any = {
      id: '1', name: 'Buddy', age: `adult${huge}`, size: huge, energy: huge, gender: huge,
      breeds: Array.from({ length: 500 }, (_, i) => `${i}${huge}`),
      temperament: Array.from({ length: 500 }, (_, i) => `t${i}${huge}`),
      location: {},
    };

    const facts = buildFactPack(prefs, dog);

    expect(facts.dogTraits.length).toBeLessThanOrEqual(FACT_LIMITS.items);
    for (const fact of [...facts.dogTraits, ...facts.prefs]) expect(fact.length).toBeLessThanOrEqual(FACT_LIMITS.itemLength);
    expect(facts.dogTraits.join(', ').length).toBeLessThan(4000);
  });

  it('keeps the breeds when the temperament list is long', () => {
    const dog: any = { id: '1', name: 'Buddy', age: 'adult', size: 'large', energy: 'high', breeds: ['Husky', 'Akita'], temperament: Array.from({ length: 500 }, (_, i) => `trait ${i}`), location: {} };

    const facts = buildFactPack(prefs, dog);

    expect(facts.dogTraits).toContain('husky');
    expect(facts.dogTraits).toContain('akita');
  });

  it('leaves an ordinary dog exactly as before', () => {
    const dog: any = { id: '1', name: 'Buddy', age: 'Adult', size: 'Large', energy: 'High', gender: 'Male', breeds: ['Husky'], temperament: ['Playful'], location: {} };

    expect(buildFactPack(prefs, dog).dogTraits.sort()).toEqual(['adult', 'high energy', 'husky', 'large', 'male', 'playful'].sort());
    expect(buildFactPack(prefs, dog).prefs).toEqual(['adult', 'quiet']);
  });

  it('ignores values that are not text', () => {
    const dog: any = { id: '1', name: 'Buddy', age: 'adult', size: 'large', energy: 'high', breeds: ['Husky', '', '   '], temperament: [], location: {} };

    expect(buildFactPack(prefs, dog).dogTraits).not.toContain('');
  });
});

describe('parseMatchDogsRequest', () => {
  const dog = { id: 7, name: 'Buddy', breeds: ['Husky'], age: 'adult', size: 'large', energy: 'high', temperament: ['playful'], location: { distanceMi: 3 } };
  const parse = (body: unknown) => {
    const parsed = parseMatchDogsRequest(body);
    if (!parsed.ok) throw new Error('refused');
    return parsed;
  };

  it('cuts long values to their limits instead of refusing them', () => {
    const parsed = parse({
      userPreferences: { zipCodes: ['10001'], guidance: huge, breedsInclude: Array.from({ length: 500 }, () => huge) },
      dogs: [{ ...dog, name: huge, rawDescription: huge, breeds: Array.from({ length: 500 }, () => huge), tags: Array.from({ length: 500 }, () => huge) }],
    });

    const [first] = parsed.dogs;
    expect(first.id).toBe('7');
    expect(first.name.length).toBe(REQUEST_LIMITS.name);
    expect(first.rawDescription!.length).toBe(REQUEST_LIMITS.description);
    expect(first.breeds.length).toBe(REQUEST_LIMITS.breedsPerDog);
    expect(first.breeds[0].length).toBe(REQUEST_LIMITS.breed);
    expect(first.tags!.length).toBe(REQUEST_LIMITS.tagsPerDog);
    expect(parsed.userPreferences.guidance!.length).toBe(REQUEST_LIMITS.guidance);
    expect(parsed.userPreferences.breedsInclude!.length).toBe(REQUEST_LIMITS.preferenceValues);
    expect(JSON.stringify(parsed).length).toBeLessThan(20_000);
  });

  it('cuts the fields it is forgiving about too', () => {
    const parsed = parse({
      userPreferences: {},
      dogs: [{ ...dog, city: huge, url: huge, photos: Array.from({ length: 500 }, () => huge), shelter: { name: huge, email: huge, phone: huge } }],
    });

    expect(JSON.stringify(parsed).length).toBeLessThan(60_000);
    expect(parsed.dogs[0].photos!.length).toBe(REQUEST_LIMITS.photosPerDog);
  });

  it('drops keys it does not know', () => {
    const parsed = parse({ userPreferences: { zipCodes: [], surprise: huge }, dogs: [{ ...dog, surprise: huge, location: { distanceMi: 1, surprise: huge } }] });

    expect(JSON.stringify(parsed)).not.toContain('surprise');
  });

  it('passes an ordinary request through unchanged', () => {
    const full = { ...dog, id: '7', rawDescription: 'A friendly dog.', gender: 'Male', photos: ['https://cdn.example.org/a.jpg'], tags: ['playful'], city: 'Brooklyn', state: 'NY', shelter: { name: 'Happy Tails', email: 'a@example.org', phone: '555-0100' }, hypoallergenic: false, shedLevel: 'med', groomingLoad: 'med', barky: false };
    const preferences = { zipCodes: ['10001'], radiusMi: 50, age: ['adult'], size: ['large'], energy: 'high', temperament: ['quiet'], touched: { age: true } };

    const parsed = parse({ userPreferences: preferences, dogs: [full] });

    expect(parsed.dogs[0]).toEqual(full);
    expect(Object.keys(parsed.dogs[0]).sort()).toEqual(Object.keys(full).sort());
    expect(parsed.userPreferences).toEqual(preferences);
    expect(parsed.droppedDogs).toBe(0);
  });

  it('tolerates a dog with fields missing', () => {
    expect(parse({ userPreferences: {}, dogs: [{ id: '1' }] }).dogs).toHaveLength(1);
  });

  it('counts the dogs it leaves out', () => {
    const parsed = parse({ userPreferences: {}, dogs: [dog, { ...dog, breeds: 'Husky' }, 'nope', { name: 'no id' }] });

    expect(parsed.dogs).toHaveLength(1);
    expect(parsed.droppedDogs).toBe(3);
  });

  it.each([null, 'text', [], { dogs: [] }, { userPreferences: {} }, { userPreferences: {}, dogs: Array.from({ length: 201 }, () => dog) }])('refuses a body of the wrong overall shape: %j', (body) => {
    expect(parseMatchDogsRequest(body).ok).toBe(false);
  });
});
