import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type LimitResult = { success: boolean; reason?: string };
const store = vi.hoisted(() => ({
  limit: vi.fn<(prefix: string, id: string) => Promise<LimitResult>>(),
  set: vi.fn(),
  built: [] as Array<{ prefix: string; limiter: unknown; timeout?: number }>,
}));

vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class {
    static slidingWindow = (tokens: number, window: string) => ({ kind: 'sliding', tokens, window });
    static fixedWindow = (tokens: number, window: string) => ({ kind: 'fixed', tokens, window });
    prefix: string;
    constructor(config: { prefix: string; limiter: unknown; timeout?: number }) {
      this.prefix = config.prefix;
      store.built.push({ prefix: config.prefix, limiter: config.limiter, timeout: config.timeout });
    }
    limit(id: string) {
      return store.limit(this.prefix, id);
    }
  },
}));
vi.mock('@upstash/redis', () => ({
  Redis: { fromEnv: () => ({ set: (...args: unknown[]) => store.set(...args) }) },
}));

import {
  checkAiBudget,
  clientAddress,
  resetAiBudgetForTests,
  SITE_DAILY_CEILING,
  STORE_TIMEOUT_MS,
  VISITOR_LIMITS,
} from '@/lib/api/ai-budget';

const savedEnv = { ...process.env };
let errors: string[] = [];

function request(headers: Record<string, string> = { 'x-forwarded-for': '203.0.113.7' }) {
  return new Request('https://example.test/api/match-dogs', { method: 'POST', headers });
}

/** Answer per limiter prefix; anything not named passes. */
function answers(byPrefix: Record<string, LimitResult | Error>) {
  store.limit.mockImplementation(async (prefix) => {
    const answer = byPrefix[prefix];
    if (answer instanceof Error) throw answer;
    return answer ?? { success: true };
  });
}

beforeEach(() => {
  resetAiBudgetForTests();
  store.built.length = 0;
  store.limit.mockReset().mockResolvedValue({ success: true });
  store.set.mockReset().mockResolvedValue('OK');
  process.env.UPSTASH_REDIS_REST_URL = 'https://store.example.test';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'token';
  errors = [];
  vi.spyOn(console, 'error').mockImplementation((...args) => { errors.push(args.map(String).join(' ')); });
});

afterEach(() => {
  process.env = { ...savedEnv };
  vi.restoreAllMocks();
});

describe('clientAddress', () => {
  it('uses the first x-forwarded-for entry, which Vercel sets', () => {
    expect(clientAddress(request({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))).toBe('203.0.113.7');
  });

  it('ignores other headers a caller could set to pose as someone else', () => {
    const spoofed = request({
      'x-forwarded-for': '203.0.113.7',
      'x-real-ip': '198.51.100.1',
      'x-client-ip': '198.51.100.2',
      forwarded: 'for=198.51.100.3',
      'x-user-id': 'someone-else',
    });
    expect(clientAddress(spoofed)).toBe('203.0.113.7');
  });

  it('puts callers with no address in one shared bucket', () => {
    expect(clientAddress(request({}))).toBe('unknown');
    expect(clientAddress(request({ 'x-forwarded-for': ' ' }))).toBe('unknown');
  });
});

describe('checkAiBudget', () => {
  it('allows a request inside every limit, counting it per visitor and site-wide', async () => {
    expect(await checkAiBudget(request(), 'match-dogs')).toEqual({ allowed: true, reason: 'ok' });

    expect(store.limit.mock.calls).toEqual([
      ['ai:match-dogs:burst', '203.0.113.7'],
      ['ai:match-dogs:daily', '203.0.113.7'],
      ['ai:site', 'all'],
    ]);
  });

  it('builds the limiters with the agreed numbers and a one-second timeout', async () => {
    await checkAiBudget(request(), 'match-dogs');

    expect(VISITOR_LIMITS['match-dogs']).toEqual({ burst: [20, '10 m'], daily: 100 });
    expect(VISITOR_LIMITS['normalize-guidance']).toEqual({ burst: [20, '10 m'], daily: 100 });
    expect(VISITOR_LIMITS['dog-traits'].burst).toEqual([30, '10 m']);
    expect(SITE_DAILY_CEILING).toBe(500);
    expect(STORE_TIMEOUT_MS).toBe(1000);
    expect(store.built).toEqual([
      { prefix: 'ai:match-dogs:burst', limiter: { kind: 'sliding', tokens: 20, window: '10 m' }, timeout: 1000 },
      { prefix: 'ai:match-dogs:daily', limiter: { kind: 'fixed', tokens: 100, window: '1 d' }, timeout: 1000 },
      { prefix: 'ai:site', limiter: { kind: 'fixed', tokens: 500, window: '1 d' }, timeout: 1000 },
    ]);
  });

  it('keeps each route on its own visitor allowance', async () => {
    await checkAiBudget(request(), 'normalize-guidance');
    expect(store.limit.mock.calls[0][0]).toBe('ai:normalize-guidance:burst');
    expect(store.limit.mock.calls[2]).toEqual(['ai:site', 'all']);
  });

  it.each(['ai:match-dogs:burst', 'ai:match-dogs:daily'])('says no when the visitor is over %s, without using up the site ceiling', async (prefix) => {
    answers({ [prefix]: { success: false } });

    expect(await checkAiBudget(request(), 'match-dogs')).toEqual({ allowed: false, reason: 'visitor_limit' });
    expect(store.limit.mock.calls.some(([p]) => p === 'ai:site')).toBe(false);
  });

  it('says no at the site ceiling and logs one line, with no visitor detail, the first time that day', async () => {
    answers({ 'ai:site': { success: false } });

    expect(await checkAiBudget(request(), 'match-dogs')).toEqual({ allowed: false, reason: 'site_ceiling' });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('ceiling of 500');
    expect(errors[0]).not.toContain('203.0.113.7');
    expect(store.set.mock.calls[0][2]).toMatchObject({ nx: true });

    // Later the same day the marker already exists, so nothing more is logged.
    store.set.mockResolvedValue(null);
    await checkAiBudget(request(), 'match-dogs');
    expect(errors).toHaveLength(1);
  });

  it('still says no at the ceiling when the once-a-day marker cannot be written', async () => {
    answers({ 'ai:site': { success: false } });
    store.set.mockRejectedValue(new Error('store down'));

    expect(await checkAiBudget(request(), 'match-dogs')).toEqual({ allowed: false, reason: 'site_ceiling' });
  });

  it('says no, and builds nothing, when the store is not configured', async () => {
    for (const missing of ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) {
      resetAiBudgetForTests();
      process.env.UPSTASH_REDIS_REST_URL = 'https://store.example.test';
      process.env.UPSTASH_REDIS_REST_TOKEN = 'token';
      delete process.env[missing];

      expect(await checkAiBudget(request(), 'match-dogs')).toEqual({ allowed: false, reason: 'store_unconfigured' });
    }
    expect(store.built).toEqual([]);
    expect(store.limit).not.toHaveBeenCalled();
    expect(errors[0]).toContain('UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN is not set');
  });

  it.each(['ai:match-dogs:burst', 'ai:match-dogs:daily', 'ai:site'])('says no when the check on %s times out, although the library reports success', async (prefix) => {
    answers({ [prefix]: { success: true, reason: 'timeout' } });

    expect(await checkAiBudget(request(), 'match-dogs')).toEqual({ allowed: false, reason: 'store_timeout' });
  });

  it.each(['ai:match-dogs:burst', 'ai:match-dogs:daily', 'ai:site'])('says no when the check on %s throws, and logs no detail from the error', async (prefix) => {
    answers({ [prefix]: new Error('fetch failed: https://store.example.test token=secret') });

    expect(await checkAiBudget(request(), 'match-dogs')).toEqual({ allowed: false, reason: 'store_error' });
    expect(errors.join('\n')).not.toContain('secret');
  });
});
