import { createHash } from 'crypto';
import type { RateLimitConfig } from '@/lib/api/rate-limit';

/**
 * Rules for the "send me a test email" action on the alert settings screen.
 *
 * A test email only ever goes to the signed-in user's own address. Letting a
 * user type any recipient would let anyone with an account send DogYenta
 * branded mail to strangers from our sending domain, which the alert emails
 * depend on for deliverability.
 */

export type TestEmailRecipient =
  | { ok: true; recipient: string }
  | { ok: false; error: string };

export function resolveTestEmailRecipient(
  sessionEmail: string,
  requested: unknown
): TestEmailRecipient {
  const own = sessionEmail.trim();
  if (requested === undefined || requested === null || requested === '') {
    return { ok: true, recipient: own };
  }
  if (typeof requested === 'string' && requested.trim().toLowerCase() === own.toLowerCase()) {
    return { ok: true, recipient: own };
  }
  return { ok: false, error: 'Test emails can only be sent to your own account email address.' };
}

/** Rate-limit key for a user. Hashed so the address itself is not stored in the limiter. */
export function testEmailRateLimitKey(sessionEmail: string): string {
  const digest = createHash('sha256').update(sessionEmail.trim().toLowerCase()).digest('hex').slice(0, 32);
  return `rate_limit:test_email:${digest}`;
}

/** Three test emails per user per hour. */
export function testEmailRateLimit(sessionEmail: string): RateLimitConfig {
  return {
    windowMs: 60 * 60 * 1000,
    maxRequests: 3,
    keyGenerator: () => testEmailRateLimitKey(sessionEmail),
    message: 'Too many test emails. Please try again in an hour.',
  };
}
