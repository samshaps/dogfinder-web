/**
 * The "send test email" action only ever emails the signed-in user's own
 * address, and is rate limited per user.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  resolveTestEmailRecipient,
  testEmailRateLimit,
  testEmailRateLimitKey,
} from '@/lib/email/test-email-policy';

const SESSION_EMAIL = 'adopter@example.com';

const getServerSessionMock = vi.fn();
vi.mock('next-auth', () => ({ getServerSession: getServerSessionMock }));

const sendTestEmailMock = vi.fn();
vi.mock('@/lib/email/service', () => ({ sendTestEmail: sendTestEmailMock }));

const checkRateLimitMock = vi.fn();
vi.mock('@/lib/api/rate-limit', () => ({ checkRateLimit: checkRateLimitMock }));

vi.mock('@/lib/supabase-auth', () => ({ getSupabaseClient: () => ({ from: () => { throw new Error('not used'); } }) }));
vi.mock('@/lib/stripe/plan-utils', () => ({ getUserPlan: vi.fn() }));

function testEmailRequest(body: unknown) {
  return new NextRequest('https://dogyenta.com/api/email-alerts?action=test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/email-alerts?action=test', () => {
  let POST: typeof import('@/app/api/email-alerts/route')['POST'];

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test_anon_key';
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY_TEST = 'pk_test';
    process.env.STRIPE_SECRET_KEY_TEST = 'sk_test';
    process.env.RESEND_API_KEY = 'resend_test_key';
    process.env.EMAIL_TOKEN_SECRET = 'test_email_secret';
    ({ POST } = await import('@/app/api/email-alerts/route'));
  });

  beforeEach(() => {
    getServerSessionMock.mockReset();
    getServerSessionMock.mockResolvedValue({ user: { email: SESSION_EMAIL } });
    sendTestEmailMock.mockReset();
    sendTestEmailMock.mockResolvedValue({ success: true, messageId: 'msg_1' });
    checkRateLimitMock.mockReset();
    checkRateLimitMock.mockResolvedValue({ allowed: true, info: { limit: 3, remaining: 2, resetTime: Date.now() } });
  });

  it('sends to the signed-in user when no address is given', async () => {
    const response = await POST(testEmailRequest({}));

    expect(response.status).toBe(200);
    expect(sendTestEmailMock).toHaveBeenCalledWith(SESSION_EMAIL, SESSION_EMAIL);
  });

  it('accepts the user\'s own address, ignoring case and spaces', async () => {
    const response = await POST(testEmailRequest({ testEmail: '  Adopter@Example.com ' }));

    expect(response.status).toBe(200);
    expect(sendTestEmailMock).toHaveBeenCalledWith(SESSION_EMAIL, SESSION_EMAIL);
  });

  it('refuses to send to any other address', async () => {
    const response = await POST(testEmailRequest({ testEmail: 'stranger@example.org' }));

    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/own account email/);
    expect(sendTestEmailMock).not.toHaveBeenCalled();
    expect(checkRateLimitMock).not.toHaveBeenCalled();
  });

  it('refuses a non-string recipient', async () => {
    const response = await POST(testEmailRequest({ testEmail: [SESSION_EMAIL, 'stranger@example.org'] }));

    expect(response.status).toBe(400);
    expect(sendTestEmailMock).not.toHaveBeenCalled();
  });

  it('returns 429 with Retry-After and sends nothing when the user is over the limit', async () => {
    checkRateLimitMock.mockResolvedValue({
      allowed: false,
      info: { limit: 3, remaining: 0, resetTime: Date.now() + 1_800_000, retryAfter: 1800 },
      error: new Error('Too many test emails. Please try again in an hour.'),
    });

    const response = await POST(testEmailRequest({}));

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('1800');
    expect(sendTestEmailMock).not.toHaveBeenCalled();
  });

  it('rate limits per user, with a key that does not contain the address', async () => {
    await POST(testEmailRequest({}));

    const config = checkRateLimitMock.mock.calls[0][1];
    expect(config).toMatchObject({ maxRequests: 3, windowMs: 60 * 60 * 1000 });
    const key = config.keyGenerator();
    expect(key).toBe(testEmailRateLimitKey(SESSION_EMAIL));
    expect(key).not.toContain('@');
    expect(key).not.toContain('adopter');
  });

  it('requires a signed-in user', async () => {
    getServerSessionMock.mockResolvedValue(null);

    const response = await POST(testEmailRequest({}));

    expect(response.status).toBe(401);
    expect(sendTestEmailMock).not.toHaveBeenCalled();
  });
});

describe('test email policy', () => {
  it('resolves the recipient to the session address or refuses', () => {
    expect(resolveTestEmailRecipient(SESSION_EMAIL, undefined)).toEqual({ ok: true, recipient: SESSION_EMAIL });
    expect(resolveTestEmailRecipient(SESSION_EMAIL, '')).toEqual({ ok: true, recipient: SESSION_EMAIL });
    expect(resolveTestEmailRecipient(SESSION_EMAIL, 'ADOPTER@example.com')).toEqual({ ok: true, recipient: SESSION_EMAIL });
    expect(resolveTestEmailRecipient(SESSION_EMAIL, 'adopter@example.com.evil.test').ok).toBe(false);
    expect(resolveTestEmailRecipient(SESSION_EMAIL, `${SESSION_EMAIL},stranger@example.org`).ok).toBe(false);
  });

  it('gives the same key for the same user and different keys for different users', () => {
    expect(testEmailRateLimitKey('Adopter@Example.com ')).toBe(testEmailRateLimitKey(SESSION_EMAIL));
    expect(testEmailRateLimitKey('other@example.com')).not.toBe(testEmailRateLimitKey(SESSION_EMAIL));
    expect(testEmailRateLimit(SESSION_EMAIL).keyGenerator!({} as NextRequest)).toBe(testEmailRateLimitKey(SESSION_EMAIL));
  });
});
