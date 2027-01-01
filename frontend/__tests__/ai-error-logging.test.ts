/**
 * What reaches the log when the AI provider fails, on the site's paths.
 * (The alert email's path is covered in email-alerts-reason-box.test.ts.)
 *
 * The matching flow, the reasoning step and the trait step are the real ones;
 * only the AI client is replaced, with one that throws an error shaped like the
 * provider's: response headers, a cookie and request ids on the object.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ai = vi.hoisted(() => ({ runTextResponse: vi.fn(), runResponse: vi.fn() }));
vi.mock('@/lib/openai-client', () => ({
  isOpenAIConfigured: () => true,
  runTextResponse: ai.runTextResponse,
  runResponse: ai.runResponse,
  runStructuredResponse: vi.fn(),
}));
vi.mock('@/lib/inference/trait-storage', () => ({
  storeInferredTraits: vi.fn(),
  getInferredTraits: vi.fn(async () => null),
  getInferredTraitsBatch: vi.fn(async () => new Map()),
}));

import { AiFailureTally, describeAiError } from '@/lib/ai-error-log';
import { processDogMatching } from '@/lib/matching-flow';
import { inferDogTraitsBatch } from '@/lib/inference/trait-inference';

const LISTING_TEXT = 'Buddy was found near Maple Avenue and adores squeaky toys';
const providerError = (overrides: Record<string, unknown> = {}) =>
  Object.assign(new Error('429 You exceeded your current quota, please check your plan and billing details.'), {
    name: 'RateLimitError',
    status: 429,
    code: 'insufficient_quota',
    request_id: 'req_4f1c9a7e2b',
    headers: { 'set-cookie': '__cf_bm=SECRETCOOKIEVALUE; path=/; HttpOnly', 'x-request-id': 'req_4f1c9a7e2b' },
    error: { message: 'You exceeded your current quota', code: 'insufficient_quota' },
    ...overrides,
  });
const LEAKS = /SECRETCOOKIEVALUE|set-cookie|__cf_bm|req_4f1c9a7e2b|x-request-id|exceeded your current quota|billing details|Maple Avenue|squeaky toys/i;

const dogs = [1, 2, 3, 4].map((id) => ({
  id: String(id), name: `Pup${id}`, breeds: ['Beagle'], age: 'adult', size: 'medium', energy: 'medium', temperament: ['quiet'],
  rawDescription: LISTING_TEXT, location: { distanceMi: id }, shelter: { name: 'Happy Tails Rescue' },
}));
const preferences = { zipCodes: ['10001'], radiusMi: 50, age: ['adult'], size: ['medium'], energy: 'medium', temperament: ['quiet'] };

const logged: unknown[][] = [];
const lines = () => logged.map((args) => args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? `${a.stack} ${JSON.stringify(a, Object.getOwnPropertyNames(a))}` : JSON.stringify(a))).join(' '));

beforeEach(() => {
  logged.length = 0;
  for (const level of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => { logged.push(args); });
  }
  ai.runTextResponse.mockReset().mockImplementation(async () => { throw providerError(); });
  ai.runResponse.mockReset().mockImplementation(async () => { throw providerError(); });
});
afterEach(() => vi.restoreAllMocks());

describe('describeAiError', () => {
  it('keeps the name, status and code, and nothing else', () => {
    expect(describeAiError(providerError())).toEqual({ name: 'RateLimitError', status: 429, code: 'insufficient_quota' });
  });

  it.each([
    ['text', 'boom', { name: 'UnknownError' }],
    ['nothing', undefined, { name: 'UnknownError' }],
    ['a plain error', new TypeError('secret detail'), { name: 'TypeError' }],
    ['a status that is not an HTTP status', providerError({ status: 99999, code: undefined }), { name: 'RateLimitError' }],
    ['a code that is a sentence', providerError({ code: 'see https://example.org/?token=abc for details' }), { name: 'RateLimitError', status: 429 }],
    ['a name that is a sentence', providerError({ name: 'Error: cookie=SECRETCOOKIEVALUE' }), { name: 'Error', status: 429, code: 'insufficient_quota' }],
    ['a numeric code', providerError({ code: 42 }), { name: 'RateLimitError', status: 429 }],
  ])('copes with %s', (_label, error, expected) => {
    expect(describeAiError(error)).toEqual(expected);
  });
});

describe('AiFailureTally', () => {
  it('reports once, grouped by kind, and says nothing when nothing failed', () => {
    const tally = new AiFailureTally();
    tally.report('nothing');
    expect(logged).toHaveLength(0);

    tally.record(providerError());
    tally.record(providerError());
    tally.record(providerError({ name: 'APIConnectionTimeoutError', status: undefined, code: undefined }));
    expect(tally.count).toBe(3);
    tally.report('somewhere');

    expect(logged).toHaveLength(1);
    expect(lines()[0]).toContain('[ai] somewhere: AI step failed, fallback used');
    expect(JSON.parse(lines()[0].slice(lines()[0].indexOf('{')))).toEqual({
      failed: 3,
      failures: [
        { name: 'RateLimitError', status: 429, code: 'insufficient_quota', count: 2 },
        { name: 'APIConnectionTimeoutError', count: 1 },
      ],
    });
    tally.report('again');
    expect(logged).toHaveLength(1);
  });
});

describe('the site: reasons for the top matches', () => {
  it('still returns results, with a built reason for each top match', async () => {
    const results = await processDogMatching(preferences as never, dogs as never);
    expect(ai.runTextResponse).toHaveBeenCalledTimes(3);
    expect(results.topMatches).toHaveLength(3);
    for (const match of results.topMatches) expect(match.reasons?.primary150).toBeTruthy();
  });

  it('logs the failure once for the request, with the name, status, code and a count', async () => {
    await processDogMatching(preferences as never, dogs as never);
    const failureLines = lines().filter((line) => /AI step failed|AI reasoning failed|Failed to generate reasoning/.test(line));
    expect(failureLines).toHaveLength(1);
    expect(failureLines[0]).toContain('[ai] match reasons:');
    expect(JSON.parse(failureLines[0].slice(failureLines[0].indexOf('{')))).toEqual({
      failed: 3,
      failures: [{ name: 'RateLimitError', status: 429, code: 'insufficient_quota', count: 3 }],
    });
  });

  it('hands no error object to the log, and prints no cookie, request id, provider message or listing text', async () => {
    await processDogMatching(preferences as never, dogs as never);
    expect(logged.flat().some((arg) => arg instanceof Error)).toBe(false);
    expect(lines().join('\n')).not.toMatch(LEAKS);
    const descriptionLines = lines().filter((line) => line.includes('Using shelter description'));
    expect(descriptionLines.length).toBeGreaterThan(0);
    for (const line of descriptionLines) {
      expect(Object.keys(JSON.parse(line.slice(line.indexOf('{')))).sort()).toEqual(['descriptionLength', 'dogId']);
    }
  });
});

describe('the site: trait inference in the background of a search', () => {
  it('logs the failures once for the batch run, with a count, and nothing from the error', async () => {
    const result = await inferDogTraitsBatch(dogs as never, 10);
    expect(result.size).toBe(0);
    expect(ai.runResponse).toHaveBeenCalledTimes(4);
    const failureLines = lines().filter((line) => /AI step failed|Error inferring traits/.test(line));
    expect(failureLines).toHaveLength(1);
    expect(failureLines[0]).toContain('[ai] trait inference:');
    expect(failureLines[0]).toContain('"failed":4');
    expect(logged.flat().some((arg) => arg instanceof Error)).toBe(false);
    expect(lines().join('\n')).not.toMatch(LEAKS);
  });
});
