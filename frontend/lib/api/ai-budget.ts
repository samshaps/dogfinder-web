/**
 * Decides whether a request may spend on the AI provider.
 *
 * The routes that use this are open to anonymous visitors, so the check is per
 * client address, with one site-wide daily ceiling behind it. A "no" never
 * becomes an error for the visitor: the caller skips the AI step and returns
 * the rest of its answer.
 *
 * It fails closed. If the store is not configured, slow or erroring, the
 * answer is "no", because the alternative is unbounded spend.
 */

import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

type Window = `${number} ${'m' | 'h' | 'd'}`;

export type AiRoute = 'match-dogs' | 'normalize-guidance' | 'dog-traits';

/**
 * Per-visitor allowances. Each is several times what one person searching does,
 * and together (230 a day) they stay under half the site-wide ceiling, so one
 * visitor cannot use up the site's day alone.
 */
export const VISITOR_LIMITS: Record<AiRoute, { burst: [number, Window]; daily: number }> = {
  'match-dogs': { burst: [20, '10 m'], daily: 40 },
  'normalize-guidance': { burst: [20, '10 m'], daily: 40 },
  'dog-traits': { burst: [30, '10 m'], daily: 150 },
};

/** Site-wide ceiling on AI-spending requests per day, across all visitors and routes. */
export const SITE_DAILY_CEILING = 500;

/** How long to wait for the store before treating the answer as "no". */
export const STORE_TIMEOUT_MS = 1000;

export type AiBudgetReason =
  | 'ok'
  | 'visitor_limit'
  | 'site_ceiling'
  | 'store_unconfigured'
  | 'store_timeout'
  | 'store_error';

export type AiBudgetDecision = { allowed: boolean; reason: AiBudgetReason };

/**
 * The caller's address as Vercel reports it. Vercel overwrites x-forwarded-for
 * with the connecting address and drops any value the caller sent, so the
 * first entry cannot be chosen by the caller. If a proxy is ever put in front
 * of Vercel, read x-vercel-forwarded-for here instead.
 */
export function clientAddress(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for') ?? '';
  const first = forwarded.split(',')[0]?.trim();
  return first || 'unknown';
}

/**
 * The key a visitor is counted under. An IPv4 address is its own key. An IPv6
 * address is counted by its /64, the block one connection is normally given,
 * so a host cannot get a fresh allowance by moving to another address in it.
 */
const VISITOR_KEY_MAX = 64;

export function visitorKey(address: string): string {
  // "[addr]:port" and "[addr]" are the address; the key is never longer than a fixed length.
  const bare = address.trim().toLowerCase().replace(/^\[([^\]]*)\](?::\d+)?$/, '$1');
  const value = bare.split('%')[0].slice(0, VISITOR_KEY_MAX);
  if (!value.includes(':')) return value || 'unknown';

  // IPv4 written as IPv6 (::ffff:203.0.113.7) is the IPv4 address.
  const mapped = value.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (mapped) return mapped[1];

  const halves = value.split('::');
  if (halves.length > 2) return value;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = halves.length === 2 ? 8 - head.length - tail.length : 0;
  const groups = [...head, ...Array(Math.max(missing, 0)).fill('0'), ...tail];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return value;

  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

type Limiters = { redis: Redis; burst: Ratelimit; daily: Ratelimit; ceiling: Ratelimit };
const limiterCache = new Map<AiRoute, Limiters>();
let redisClient: Redis | null = null;

function getLimiters(route: AiRoute): Limiters | null {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    return null;
  }
  const cached = limiterCache.get(route);
  if (cached) return cached;

  redisClient ??= Redis.fromEnv();
  const redis = redisClient;
  const limits = VISITOR_LIMITS[route];
  const limiters: Limiters = {
    redis,
    burst: new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limits.burst[0], limits.burst[1]),
      prefix: `ai:${route}:burst`,
      timeout: STORE_TIMEOUT_MS,
    }),
    daily: new Ratelimit({
      redis,
      limiter: Ratelimit.fixedWindow(limits.daily, '1 d'),
      prefix: `ai:${route}:daily`,
      timeout: STORE_TIMEOUT_MS,
    }),
    ceiling: new Ratelimit({
      redis,
      limiter: Ratelimit.fixedWindow(SITE_DAILY_CEILING, '1 d'),
      prefix: 'ai:site',
      timeout: STORE_TIMEOUT_MS,
    }),
  };
  limiterCache.set(route, limiters);
  return limiters;
}

/** For tests: forget cached clients so a changed environment takes effect. */
export function resetAiBudgetForTests(): void {
  limiterCache.clear();
  redisClient = null;
}

async function logCeilingOncePerDay(redis: Redis): Promise<void> {
  try {
    const day = new Date().toISOString().slice(0, 10);
    // Bounded like every other call to the store, so a slow store cannot hold the request.
    const first = await Promise.race([
      redis.set(`ai:site:ceiling-logged:${day}`, '1', { nx: true, ex: 2 * 24 * 60 * 60 }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), STORE_TIMEOUT_MS)),
    ]);
    if (first === 'OK') {
      console.error(`[ai-budget] Site-wide daily ceiling of ${SITE_DAILY_CEILING} AI requests reached; AI steps are skipped until it resets`);
    }
  } catch {
    // The log line is a courtesy; the decision does not depend on it.
  }
}

/**
 * May this request spend on the AI provider? Counts the request against the
 * visitor's allowance and, if that passes, against the site-wide ceiling.
 */
export async function checkAiBudget(request: Request, route: AiRoute): Promise<AiBudgetDecision> {
  try {
    // Building the client is inside the try: a malformed store address throws here,
    // and that must end as "no", not as an error for the visitor.
    const limiters = getLimiters(route);
    if (!limiters) {
      console.error('[ai-budget] UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN is not set; AI steps are skipped for every visitor');
      return { allowed: false, reason: 'store_unconfigured' };
    }

    const visitor = visitorKey(clientAddress(request));
    // A timed-out check comes back as success with reason "timeout"; that is a "no" here.
    for (const limiter of [limiters.burst, limiters.daily]) {
      const result = await limiter.limit(visitor);
      if (result.reason === 'timeout') return { allowed: false, reason: 'store_timeout' };
      if (!result.success) return { allowed: false, reason: 'visitor_limit' };
    }

    const site = await limiters.ceiling.limit('all');
    if (site.reason === 'timeout') return { allowed: false, reason: 'store_timeout' };
    if (!site.success) {
      await logCeilingOncePerDay(limiters.redis);
      return { allowed: false, reason: 'site_ceiling' };
    }

    return { allowed: true, reason: 'ok' };
  } catch (error) {
    console.error('[ai-budget] Limit store error; AI step skipped:', error instanceof Error ? error.name : 'unknown error');
    return { allowed: false, reason: 'store_error' };
  }
}
