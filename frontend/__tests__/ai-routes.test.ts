import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  checkAiBudget: vi.fn(),
  runTextResponse: vi.fn(),
  runResponse: vi.fn(),
  inferTraitsFromText: vi.fn(),
  storeInferredTraits: vi.fn(),
  getInferredTraits: vi.fn(),
  searchDogs: vi.fn(),
  configured: true,
  matchingCalls: [] as unknown[][],
  afterMatchingError: null as Error | null,
}));

vi.mock('@/lib/api/ai-budget', () => ({ checkAiBudget: mocks.checkAiBudget }));
// The real matching step, with a record of what the route hands it.
vi.mock('@/lib/matching-flow', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/matching-flow')>();
  return {
    ...actual,
    validateMatchingResults: (...args: Parameters<typeof actual.validateMatchingResults>) => {
      if (mocks.afterMatchingError) throw mocks.afterMatchingError;
      return actual.validateMatchingResults(...args);
    },
    processDogMatching: (...args: Parameters<typeof actual.processDogMatching>) => {
      mocks.matchingCalls.push(args);
      return actual.processDogMatching(...args);
    },
  };
});
vi.mock('@/lib/openai-client', () => ({
  isOpenAIConfigured: () => mocks.configured,
  runTextResponse: mocks.runTextResponse,
  runResponse: mocks.runResponse,
  runStructuredResponse: vi.fn(),
}));
vi.mock('@/lib/inference/trait-storage', () => ({
  getInferredTraitsBatch: vi.fn().mockResolvedValue(new Map()),
  getInferredTraits: mocks.getInferredTraits,
  storeInferredTraits: mocks.storeInferredTraits,
}));

vi.mock('@/lib/dogProviders', () => ({ getActiveDogProvider: () => ({ searchDogs: mocks.searchDogs }) }));
vi.mock('@/lib/inference/infer-traits', () => ({ inferTraitsFromText: mocks.inferTraitsFromText }));

import { POST as matchDogs } from '@/app/api/match-dogs/route';
import { GET as searchDogsRoute } from '@/app/api/dogs/route';
import { POST as normalizeGuidance } from '@/app/api/normalize-guidance/route';

const API_DIR = path.join(__dirname, '..', 'app', 'api');
const AI_TEXT = 'Written by the AI for this adopter.';
const DENIALS = ['visitor_limit', 'site_ceiling', 'store_unconfigured', 'store_timeout', 'store_error'] as const;

const dogs = [
  { id: '1', name: 'Buddy', breeds: ['Goldendoodle'], age: 'adult', size: 'medium', energy: 'medium', temperament: ['quiet'], location: { zip: '10001', distanceMi: 10 }, shelter: { name: 'Happy Tails Rescue' } },
  { id: '2', name: 'Max', breeds: ['Husky'], age: 'young', size: 'large', energy: 'high', temperament: ['active'], location: { zip: '10002', distanceMi: 20 }, shelter: { name: 'Happy Tails Rescue' } },
  { id: '3', name: 'Luna', breeds: ['Poodle'], age: 'senior', size: 'small', energy: 'low', temperament: ['quiet'], location: { zip: '10003', distanceMi: 25 }, shelter: { name: 'Happy Tails Rescue' } },
  { id: '4', name: 'Rex', breeds: ['Beagle'], age: 'adult', size: 'medium', energy: 'medium', temperament: ['friendly'], location: { zip: '10004', distanceMi: 5 }, shelter: { name: 'Happy Tails Rescue' } },
];
const userPreferences = { zipCodes: ['10001'], radiusMi: 50, age: ['adult'], size: ['medium'], energy: 'medium', temperament: ['quiet'] };

function post(url: string, body: unknown) {
  return new NextRequest(`https://example.test${url}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.7' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.configured = true;
  mocks.matchingCalls.length = 0;
  mocks.afterMatchingError = null;
  mocks.checkAiBudget.mockReset().mockResolvedValue({ allowed: true, reason: 'ok' });
  mocks.runTextResponse.mockReset().mockResolvedValue(JSON.stringify({ text: AI_TEXT, cited: ['quiet'] }));
  mocks.runResponse.mockReset().mockResolvedValue({ output_text: JSON.stringify({ energy: 'low', notes: ['calm → low'] }) });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('routes that are no longer reachable from outside', () => {
  // A path with no route file is a 404 for every caller.
  it.each(['ai-reasoning', 'infer-traits'])('/api/%s has no route', (route) => {
    expect(existsSync(path.join(API_DIR, route))).toBe(false);
  });

  it('nothing in the app calls either of them over HTTP', () => {
    for (const file of ['lib/explanation.ts', 'lib/inference/trait-inference.ts']) {
      const source = readFileSync(path.join(__dirname, '..', file), 'utf8');
      expect(source).not.toMatch(/api\/(ai-reasoning|infer-traits)/);
      expect(source).not.toMatch(/\bfetch\(/);
    }
  });
});

describe('POST /api/match-dogs', () => {
  const run = async () => {
    const response = await matchDogs(post('/api/match-dogs', { userPreferences, dogs }));
    return { response, body: await response.json() };
  };
  const ranking = (body: any) => ({
    top: body.results.topMatches.map((m: any) => [m.dogId, m.score]),
    all: body.results.allMatches.map((m: any) => [m.dogId, m.score]),
  });

  it('asks for the budget once, on the match-dogs allowance', async () => {
    await run();
    expect(mocks.checkAiBudget).toHaveBeenCalledTimes(1);
    expect(mocks.checkAiBudget.mock.calls[0][1]).toBe('match-dogs');
  });

  it('uses the AI for the top picks when the budget allows', async () => {
    const { response, body } = await run();

    expect(response.status).toBe(200);
    expect(mocks.runTextResponse).toHaveBeenCalled();
    expect(body.results.topMatches.length).toBeGreaterThan(0);
  });

  it.each(DENIALS)('returns 200 with results and makes no AI call when the budget says %s', async (reason) => {
    mocks.checkAiBudget.mockResolvedValue({ allowed: false, reason });

    const { response, body } = await run();

    expect(response.status).toBe(200);
    expect(mocks.runTextResponse).not.toHaveBeenCalled();
    expect(body.results.topMatches.length).toBeGreaterThan(0);
    for (const match of body.results.topMatches) {
      expect(typeof match.reasons.primary150).toBe('string');
      expect(match.reasons.primary150.length).toBeGreaterThan(0);
      expect(match.reasons.primary150).not.toContain(AI_TEXT);
    }
  });

  it('shows a built reason, starting with the dog\'s name, when the AI step is skipped', async () => {
    mocks.checkAiBudget.mockResolvedValue({ allowed: false, reason: 'visitor_limit' });

    const { body } = await run();

    const reasons = body.results.topMatches.map((m: any) => m.reasons.primary150);
    expect(reasons).toContain('Buddy matches your age, size, energy and temperament preferences.');
    for (const reason of reasons) expect(reason).toMatch(/^(Buddy|Max|Luna|Rex) .*[^.]\.$/);
  });

  it('ranks the dogs exactly the same with and without the AI step', async () => {
    const full = await run();
    mocks.checkAiBudget.mockResolvedValue({ allowed: false, reason: 'visitor_limit' });
    const degraded = await run();

    expect(ranking(degraded.body)).toEqual(ranking(full.body));
    expect(degraded.body.results.allMatches).toEqual(full.body.results.allMatches);
  });

  it('refuses an oversized list of dogs before any budget or AI call', async () => {
    const many = Array.from({ length: 201 }, (_, i) => ({ ...dogs[0], id: String(i) }));

    const response = await matchDogs(post('/api/match-dogs', { userPreferences, dogs: many }));

    expect(response.status).toBe(400);
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
    expect(mocks.runTextResponse).not.toHaveBeenCalled();
  });

  it('keeps every AI prompt small however large the request is', async () => {
    const huge = 'x'.repeat(300_000);
    // 300,000-character strings in the single fields, and long lists of 3,000-character items.
    const hugeList = Array.from({ length: 300 }, (_, i) => `${i}${'y'.repeat(3000)}`);
    const bigDogs = dogs.slice(0, 3).map((dog) => ({
      ...dog, name: `${dog.name}${huge}`, breeds: [`Poodle ${huge}`, ...hugeList], temperament: ['quiet', ...hugeList], tags: hugeList,
      rawDescription: huge, gender: huge, city: huge, extra: huge,
    }));
    const bigPrefs = { ...userPreferences, breedsInclude: ['Goldendoodle', 'Husky', 'Poodle', ...hugeList], breedsExclude: [], guidance: huge, zipCodes: ['10001'] };

    const response = await matchDogs(post('/api/match-dogs', { userPreferences: bigPrefs, dogs: bigDogs }));

    expect(response.status).toBe(200);
    expect(mocks.runTextResponse).toHaveBeenCalled();
    for (const call of mocks.runTextResponse.mock.calls) {
      expect(JSON.stringify(call).length).toBeLessThan(20_000);
    }
    const body = await response.json();
    expect(JSON.stringify(body.results.topMatches).length).toBeLessThan(20_000);

    // The matching step is given the checked copy of the request, not the request itself.
    const [handedPrefs, handedDogs] = mocks.matchingCalls[0] as [any, any[]];
    expect(JSON.stringify([handedPrefs, handedDogs]).length).toBeLessThan(60_000);
    expect(handedDogs[0].name.length).toBeLessThanOrEqual(120);
    expect(handedDogs[0]).not.toHaveProperty('extra');
    expect(handedPrefs.guidance.length).toBeLessThanOrEqual(2000);
  }, 30_000);

  it.each([
    ['preferences that are not an object', { userPreferences: 'anything', dogs }],
    ['preferences that are a list', { userPreferences: [], dogs }],
    ['a preference list that is not a list', { userPreferences: { ...userPreferences, breedsInclude: 'Poodle' }, dogs }],
    ['dogs that are not a list', { userPreferences, dogs: { 0: dogs[0] } }],
  ])('refuses %s before any budget or AI call', async (_name, body) => {
    const response = await matchDogs(post('/api/match-dogs', body));

    expect(response.status).toBe(400);
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
    expect(mocks.runTextResponse).not.toHaveBeenCalled();
  });

  it('answers a body that is not JSON with 400 and no parser text', async () => {
    const request = new NextRequest('https://example.test/api/match-dogs', { method: 'POST', body: '{"dogs": [oops' });

    const response = await matchDogs(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(JSON.stringify(body)).not.toMatch(/Unexpected|position|token|oops/i);
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
  });

  it.each([
    ['a dog that is not an object', 'Buddy'],
    ['breeds that are not a list', { ...dogs[0], id: 'bad', breeds: 'Poodle' }],
    ['a name that is not text', { ...dogs[0], id: 'bad', name: { $ne: 1 } }],
    ['a breed that is not text', { ...dogs[0], id: 'bad', breeds: [['Poodle']] }],
    ['a description that is not text', { ...dogs[0], id: 'bad', rawDescription: { text: 'x' } }],
  ])('leaves out %s and matches the other dogs', async (_name, bad) => {
    const response = await matchDogs(post('/api/match-dogs', { userPreferences, dogs: [bad, ...dogs] }));
    const body = await response.json();

    expect(response.status).toBe(200);
    const [, handedDogs] = mocks.matchingCalls[0] as [unknown, Array<{ id: string }>];
    expect(handedDogs.map((dog) => dog.id)).toEqual(dogs.map((dog) => dog.id));
    expect(body.results.allMatches).toHaveLength(dogs.length);
  });

  it.each([
    ['a distance sent as text', { location: { distanceMi: '12.5' } }, (dog: any) => expect(dog.location.distanceMi).toBe(12.5)],
    ['a distance that is not a number', { location: { distanceMi: 'near' } }, (dog: any) => expect(dog.location).toEqual({})],
    ['a location that is not an object', { location: 'Brooklyn' }, (dog: any) => expect(dog.location).toEqual({})],
    ['a null name', { name: null }, (dog: any) => expect(dog.name).toBe('')],
    ['a null description, gender, tags and photos', { rawDescription: null, gender: null, tags: null, photos: null }, (dog: any) => expect(dog.id).toBe('1')],
    ['a numeric phone', { shelter: { name: 'Happy Tails', phone: 5550100 } }, (dog: any) => expect(dog.shelter.phone).toBe('5550100')],
    ['photos that are not a list', { photos: 'a.jpg' }, (dog: any) => expect(dog.photos).toBeUndefined()],
    ['a flag that is not a boolean', { barky: 'no', shedLevel: 'none' }, (dog: any) => expect(dog.barky).toBeUndefined()],
  ])('keeps a dog with %s', async (_name, change, check) => {
    const response = await matchDogs(post('/api/match-dogs', { userPreferences, dogs: [{ ...dogs[0], ...change }, ...dogs.slice(1)] }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.results.error).toBeUndefined();
    const [, handedDogs] = mocks.matchingCalls[0] as [unknown, any[]];
    expect(handedDogs).toHaveLength(dogs.length);
    check(handedDogs[0]);
  });

  it.each([
    ['text that is not a number', 'abc'],
    ['nothing (null)', null],
    ['a number sent as text', '50'],
  ])('falls back to the default radius, and still returns results, for a radius of %s', async (_name, radiusMi) => {
    const response = await matchDogs(post('/api/match-dogs', { userPreferences: { ...userPreferences, radiusMi }, dogs }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.results.error).toBeUndefined();
    expect(body.results.allMatches).toHaveLength(dogs.length);
    const [handedPrefs] = mocks.matchingCalls[0] as [any];
    expect(handedPrefs.radiusMi === undefined || handedPrefs.radiusMi === 50).toBe(true);
  });

  it('bounds the two open-ended objects', async () => {
    const many = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`k${i}`, true]));
    const response = await matchDogs(post('/api/match-dogs', {
      userPreferences: { ...userPreferences, touched: { ...many, age: true } },
      dogs: [{ ...dogs[0], location: { ...many, distanceMi: 3 } }, ...dogs.slice(1)],
    }));

    expect(response.status).toBe(200);
    const [handedPrefs, handedDogs] = mocks.matchingCalls[0] as [any, any[]];
    expect(handedPrefs.touched).toEqual({ age: true });
    expect(handedDogs[0].location).toEqual({ distanceMi: 3 });
  });

  it('spends no budget when the preferences do not pass the older validation', async () => {
    const response = await matchDogs(post('/api/match-dogs', { userPreferences: { ...userPreferences, age: ['ancient'] }, dogs }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.results.error).toBe('Matching failed');
    expect(JSON.stringify(body)).not.toMatch(/ancient|invalid_enum|Expected/);
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
    expect(mocks.runTextResponse).not.toHaveBeenCalled();
  });

  it('spends no budget when no dog survives the filters', async () => {
    const response = await matchDogs(post('/api/match-dogs', { userPreferences: { ...userPreferences, breedsExclude: ['Poodle', 'Beagle', 'Husky', 'Labrador', 'Mixed'] }, dogs: dogs.map((dog) => ({ ...dog, breeds: ['Poodle'] })) }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.results.allMatches).toHaveLength(0);
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
  });

  it('spends no budget when there are no dogs', async () => {
    const response = await matchDogs(post('/api/match-dogs', { userPreferences, dogs: [] }));

    expect(response.status).toBe(200);
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
    expect(mocks.runTextResponse).not.toHaveBeenCalled();
  });

  it('spends no budget when there is no AI provider to call', async () => {
    mocks.configured = false;

    const { response, body } = await run();

    expect(response.status).toBe(200);
    expect(body.results.topMatches.length).toBeGreaterThan(0);
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
    expect(mocks.runTextResponse).not.toHaveBeenCalled();
  });

  it('answers a failure with a fixed message, never the error text', async () => {
    mocks.afterMatchingError = new Error('invalid URL. Received: "store.internal.example:6379/secret-path"');

    const { response, body } = await run();

    expect(response.status).toBe(500);
    expect(body.error).toBe('Dog matching failed');
    expect(JSON.stringify(body)).not.toMatch(/store\.internal|secret-path|Received/);
  });

  it('puts a fixed message, never the error text, in the results when matching itself fails', async () => {
    mocks.checkAiBudget.mockRejectedValue(new Error('provider said: key sk-live-abc123 rejected'));
    const logged: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args) => { logged.push(args.map(String).join(' ')); });

    const { response, body } = await run();
    spy.mockRestore();

    expect(response.status).toBe(200);
    expect(body.results.error).toBe('Matching failed');
    expect(JSON.stringify(body)).not.toMatch(/sk-live|provider said/);
    expect(logged.join('\n')).not.toMatch(/sk-live|provider said/);
  });

  it('accepts a list at the cap', async () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ ...dogs[0], id: String(i) }));
    expect((await matchDogs(post('/api/match-dogs', { userPreferences, dogs: many }))).status).toBe(200);
  });
});

describe('POST /api/normalize-guidance', () => {
  const run = async (guidance: unknown) => {
    const response = await normalizeGuidance(post('/api/normalize-guidance', { guidance }));
    return { response, body: await response.json() };
  };

  it('uses the AI when the budget allows', async () => {
    const { response, body } = await run('a calm dog please');

    expect(response.status).toBe(200);
    expect(mocks.checkAiBudget.mock.calls[0][1]).toBe('normalize-guidance');
    expect(mocks.runResponse).toHaveBeenCalledTimes(1);
    expect(body.energy).toBe('low');
  });

  it.each(DENIALS)('returns 200 with an empty answer and makes no AI call when the budget says %s', async (reason) => {
    mocks.checkAiBudget.mockResolvedValue({ allowed: false, reason });

    const { response, body } = await run('a calm dog please');

    expect(response.status).toBe(200);
    expect(body).toEqual({});
    expect(mocks.runResponse).not.toHaveBeenCalled();
  });

  it.each([
    ['text over the cap', 'x'.repeat(2001)],
    ['something that is not text', { $ne: 1 }],
    ['nothing', undefined],
  ])('returns an empty answer for %s without a budget or AI call', async (_name, guidance) => {
    const { response, body } = await run(guidance);

    expect(response.status).toBe(200);
    expect(body).toEqual({});
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
    expect(mocks.runResponse).not.toHaveBeenCalled();
  });

  it.each([
    ['empty text', ''],
    ['only spaces', '   \n  '],
  ])('spends no budget on %s', async (_name, guidance) => {
    const { body } = await run(guidance);

    expect(body).toEqual({});
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
    expect(mocks.runResponse).not.toHaveBeenCalled();
  });

  it('spends no budget when there is no AI provider to call', async () => {
    mocks.configured = false;

    const { body } = await run('a calm dog please');

    expect(body).toEqual({});
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
  });

  it('answers a provider failure with fixed text, never the provider message', async () => {
    mocks.runResponse.mockRejectedValue(new Error('401 Incorrect API key provided: sk-live-abc123'));
    const logged: string[] = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args) => { logged.push(args.map(String).join(' ')); });

    const { response, body } = await run('a calm dog please');
    spy.mockRestore();

    expect(response.status).toBe(500);
    expect(body).toEqual({ error: 'normalize-guidance failed' });
    expect(logged.join('\n')).not.toMatch(/sk-live|API key/);
  });

  it('answers a body that is not JSON with 400 and no parser text', async () => {
    const request = new NextRequest('https://example.test/api/normalize-guidance', { method: 'POST', body: '{"guidance": oops' });

    const response = await normalizeGuidance(request);
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ error: 'Invalid request' });
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
  });

  it('answers a null body with an empty answer, not an error', async () => {
    const response = await normalizeGuidance(post('/api/normalize-guidance', null));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({});
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
  });

  it('accepts text at the cap', async () => {
    await run('x'.repeat(2000));
    expect(mocks.runResponse).toHaveBeenCalledTimes(1);
  });
});

describe('GET /api/dogs', () => {
  const listed = [
    { id: 'a', name: 'Ada', description: 'Calm couch potato.', breeds: ['Beagle'] },
    { id: 'b', name: 'Bo', description: 'Loves to run.', breeds: ['Collie'] },
  ];
  // Each call uses its own zip so the route's 60-second cache never answers for it.
  let zip = 10000;
  const search = () =>
    searchDogsRoute(new NextRequest(`https://example.test/api/dogs?zip=${++zip}`, { headers: { 'x-forwarded-for': '203.0.113.7' } }));
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

  beforeEach(() => {
    mocks.searchDogs.mockReset().mockResolvedValue({ items: listed, page: 1, pageSize: 20, total: 2 });
    mocks.getInferredTraits.mockReset().mockResolvedValue(null);
    mocks.storeInferredTraits.mockReset().mockResolvedValue(undefined);
    mocks.inferTraitsFromText.mockReset().mockResolvedValue({ evidence: [], confidence: 0.5 });
  });

  it('infers traits in the background when the budget allows, on the dog-traits allowance', async () => {
    const response = await search();
    await settle();

    expect(response.status).toBe(200);
    expect(mocks.checkAiBudget).toHaveBeenCalledTimes(1);
    expect(mocks.checkAiBudget.mock.calls[0][1]).toBe('dog-traits');
    expect(mocks.inferTraitsFromText).toHaveBeenCalledTimes(2);
    expect(mocks.storeInferredTraits).toHaveBeenCalledTimes(2);
  });

  it('spends no dog-traits budget when there is no AI provider to call', async () => {
    mocks.configured = false;

    const response = await search();
    await settle();

    expect(response.status).toBe(200);
    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
    expect(mocks.inferTraitsFromText).not.toHaveBeenCalled();
  });

  it.each(DENIALS)('still returns the dogs with 200, and infers nothing, when the budget says %s', async (reason) => {
    mocks.checkAiBudget.mockResolvedValue({ allowed: false, reason });

    const response = await search();
    const body = await response.json();
    await settle();

    expect(response.status).toBe(200);
    expect(body.items).toHaveLength(2);
    expect(mocks.inferTraitsFromText).not.toHaveBeenCalled();
    expect(mocks.storeInferredTraits).not.toHaveBeenCalled();
  });

  it('does not touch the budget when every dog already has traits', async () => {
    mocks.getInferredTraits.mockResolvedValue({ evidence: [], confidence: 1 });

    await search();
    await settle();

    expect(mocks.checkAiBudget).not.toHaveBeenCalled();
    expect(mocks.inferTraitsFromText).not.toHaveBeenCalled();
  });
});
