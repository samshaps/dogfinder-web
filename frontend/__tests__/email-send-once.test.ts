import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import {
  alertIdempotencyKey,
  easternDate,
  claimedButNeverSent,
  hasTimeForAnotherUser,
  isIdempotencyConflict,
  isSameEasternDay,
} from '@/lib/email/send-once';
import { toEmailDogMatch } from '@/lib/email/alert-matches';

const USER_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';

describe('send-once rules', () => {
  it('uses the US Eastern calendar date, in winter and summer', () => {
    expect(easternDate(new Date('2027-01-05T17:00:00Z'))).toBe('2027-01-05');
    // 03:30 UTC is still the previous evening in New York.
    expect(easternDate(new Date('2027-01-05T03:30:00Z'))).toBe('2027-01-04');
    expect(easternDate(new Date('2027-07-05T03:30:00Z'))).toBe('2027-07-04');
  });

  it('gives one key per user per day', () => {
    const run = new Date('2027-01-05T17:00:00Z');
    const key = alertIdempotencyKey(USER_ID, run);
    expect(key).toBe(`dog-alert/${USER_ID}/2027-01-05`);
    // A second delivery of the same cron event, or a manual re-run that evening.
    expect(alertIdempotencyKey(USER_ID, new Date('2027-01-05T17:00:40Z'))).toBe(key);
    expect(alertIdempotencyKey(USER_ID, new Date('2027-01-06T02:00:00Z'))).toBe(key);
    // The next day's run, and another user, are different sends.
    expect(alertIdempotencyKey(USER_ID, new Date('2027-01-06T17:00:00Z'))).not.toBe(key);
    expect(alertIdempotencyKey('another-user', run)).not.toBe(key);
    expect(key.length).toBeLessThanOrEqual(256);
  });

  it('compares days in US Eastern time, not UTC', () => {
    const sent = new Date('2027-01-05T17:00:00Z');
    // 02:00 UTC the next day is 9pm the same day in New York.
    expect(isSameEasternDay(sent, new Date('2027-01-06T02:00:00Z'))).toBe(true);
    expect(isSameEasternDay(sent, new Date('2027-01-06T17:00:00Z'))).toBe(false);
    // 03:00 UTC is still the previous Eastern day.
    expect(isSameEasternDay(new Date('2027-01-05T03:00:00Z'), sent)).toBe(false);
  });

  it('flags a recent claim that has no send, and nothing else', () => {
    const now = new Date('2027-01-05T17:00:00Z');
    const claim = '2027-01-04T17:00:03.000+00:00';
    expect(claimedButNeverSent(claim, null, now)).toBe(true);
    expect(claimedButNeverSent(claim, '2027-01-03T17:00:05.000+00:00', now)).toBe(true);
    // The send is logged just after the claim; an overlapping run may have logged it just before.
    expect(claimedButNeverSent(claim, '2027-01-04T17:00:05.000+00:00', now)).toBe(false);
    expect(claimedButNeverSent(claim, '2027-01-04T16:50:00.000+00:00', now)).toBe(false);
    expect(claimedButNeverSent(claim, '2027-01-04T16:40:00.000+00:00', now)).toBe(true);
    // Still inside the three-day window at two and a half days.
    expect(claimedButNeverSent('2027-01-03T06:00:00.000+00:00', null, now)).toBe(true);
    // Never sent, or older than the three-day window.
    expect(claimedButNeverSent(null, null, now)).toBe(false);
    expect(claimedButNeverSent('2027-01-01T17:00:03.000+00:00', null, now)).toBe(false);
    expect(claimedButNeverSent('not a date', null, now)).toBe(false);
  });

  it('recognises both of Resend\'s idempotency conflicts and nothing else', () => {
    expect(isIdempotencyConflict('invalid_idempotent_request')).toBe(true);
    expect(isIdempotencyConflict('concurrent_idempotent_requests')).toBe(true);
    expect(isIdempotencyConflict('validation_error')).toBe(false);
    expect(isIdempotencyConflict(undefined)).toBe(false);
  });

  it('stops starting users once the reserve is reached', () => {
    const start = 1_000_000;
    expect(hasTimeForAnotherUser(start, start, 800, 120)).toBe(true);
    expect(hasTimeForAnotherUser(start, start + 679_000, 800, 120)).toBe(true);
    expect(hasTimeForAnotherUser(start, start + 680_000, 800, 120)).toBe(false);
  });
});

const resendSendMock = vi.fn();
vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(() => ({ emails: { send: resendSendMock } })),
}));
const emailEventsInsert = vi.fn();
vi.mock('@/lib/supabase-auth', () => ({
  getSupabaseClient: () => ({ from: () => ({ insert: emailEventsInsert }) }),
}));

describe('sendDogMatchAlert and the idempotency key', () => {
  let sendDogMatchAlert: typeof import('@/lib/email/service')['sendDogMatchAlert'];
  const data = () => ({
    user: { id: USER_ID, name: 'Test Adopter', email: 'adopter@example.com' },
    preferences: { zipCodes: ['11211'], radiusMi: 50, frequency: 'daily' as const },
    matches: [toEmailDogMatch({ id: 1, name: 'Biscuit', breeds: ['Labrador Retriever'], photos: [], url: null, shelter: { name: 'Happy Tails Rescue' } }, 'A good fit.')],
    unsubscribeUrl: 'https://dogyenta.com/unsubscribe?token=abc',
    dashboardUrl: 'https://dogyenta.com/profile',
    totalMatches: 1,
    generatedAt: new Date().toISOString(),
  });

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test_anon_key';
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY_TEST = 'pk_test';
    process.env.STRIPE_SECRET_KEY_TEST = 'sk_test';
    process.env.RESEND_API_KEY = 'resend_test_key';
    process.env.EMAIL_TOKEN_SECRET = 'test_email_secret';
    ({ sendDogMatchAlert } = await import('@/lib/email/service'));
  });

  beforeEach(() => {
    resendSendMock.mockReset();
    resendSendMock.mockResolvedValue({ data: { id: 'msg_123' }, error: null });
    emailEventsInsert.mockReset();
    emailEventsInsert.mockResolvedValue({ error: null });
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('passes the key to Resend as the request option', async () => {
    const key = alertIdempotencyKey(USER_ID, new Date('2027-01-05T17:00:00Z'));

    const result = await sendDogMatchAlert(data(), { idempotencyKey: key });

    expect(result.success).toBe(true);
    expect(resendSendMock.mock.calls[0][1]).toEqual({ idempotencyKey: key });
  });

  it('sends exactly the same request on a retry that shares the reuse object', async () => {
    vi.useFakeTimers({ now: new Date('2027-01-05T17:00:00Z'), toFake: ['Date'] });
    const options = { idempotencyKey: 'dog-alert/x/2027-01-05', reuse: {} };
    const alert = data();

    await sendDogMatchAlert(alert, options);
    // Later attempt: the clock has moved, which changes a freshly built token.
    vi.setSystemTime(new Date('2027-01-05T18:30:00Z'));
    await sendDogMatchAlert(alert, options);
    vi.useRealTimers();

    const [first, second] = resendSendMock.mock.calls.map((call) => call[0]);
    expect(second).toEqual(first);
    expect(first.headers['X-Entity-Ref-ID']).toBe('dog-alert/x/2027-01-05');
    expect(JSON.stringify(first.headers['X-Entity-Ref-ID'])).not.toContain('@');
  });

  it('builds a different request each time without a reuse object (why the cron passes one)', async () => {
    vi.useFakeTimers({ now: new Date('2027-01-05T17:00:00Z'), toFake: ['Date'] });
    const alert = data();

    await sendDogMatchAlert(alert, { idempotencyKey: 'dog-alert/x/2027-01-05' });
    vi.setSystemTime(new Date('2027-01-05T18:30:00Z'));
    await sendDogMatchAlert(alert, { idempotencyKey: 'dog-alert/x/2027-01-05' });
    vi.useRealTimers();

    const [first, second] = resendSendMock.mock.calls.map((call) => call[0]);
    expect(second.html).not.toEqual(first.html);
  });

  it('sends without options when no key is given', async () => {
    await sendDogMatchAlert(data());
    expect(resendSendMock.mock.calls[0][1]).toBeUndefined();
  });

  it('reports a refused repeat as a duplicate, not as a failed alert', async () => {
    resendSendMock.mockResolvedValue({
      data: null,
      error: { name: 'invalid_idempotent_request', statusCode: 409, message: 'This idempotency key has already been used on a request that had a different payload.' },
    });

    const result = await sendDogMatchAlert(data(), { idempotencyKey: 'dog-alert/x/2027-01-05' });

    expect(result).toMatchObject({ success: false, duplicate: true, errorCode: 'invalid_idempotent_request' });
    expect(emailEventsInsert).not.toHaveBeenCalled();
  });

  it('reports a request still in progress as retryable, not as a duplicate', async () => {
    resendSendMock.mockResolvedValue({
      data: null,
      error: { name: 'concurrent_idempotent_requests', statusCode: 409, message: 'Another request with the same idempotency key is in progress.' },
    });

    const result = await sendDogMatchAlert(data(), { idempotencyKey: 'dog-alert/x/2027-01-05' });

    expect(result).toMatchObject({ success: false, duplicate: false, errorCode: 'concurrent_idempotent_requests' });
  });

  it('still reports an ordinary rejection as a failed alert, with its code', async () => {
    resendSendMock.mockResolvedValue({ data: null, error: { name: 'validation_error', statusCode: 422, message: 'Invalid from field' } });

    const result = await sendDogMatchAlert(data(), { idempotencyKey: 'dog-alert/x/2027-01-05' });

    expect(result).toMatchObject({ success: false, errorCode: 'validation_error' });
    expect(result.duplicate).toBeUndefined();
    expect(emailEventsInsert.mock.calls[0][0].event_type).toBe('alert_failed');
  });
});
