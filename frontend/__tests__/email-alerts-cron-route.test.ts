/**
 * Route-level tests for /api/cron/email-alerts:
 *  - a run in which any alert fails returns HTTP 500 (it used to return 200,
 *    so Vercel showed a healthy cron while every send failed);
 *  - each run logs one structured summary line;
 *  - nothing the route logs or returns contains a user's email address.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { EmailTemplateDataSchema } from '@/lib/email/types';
import { summarizeCronRun } from '@/lib/email/cron-summary';

const USER_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const USER_EMAIL = 'adopter@example.com';
const CRON_SECRET = 'Zq9x-cron-secret-value';

const sendDogMatchAlertMock = vi.fn();
vi.mock('@/lib/email/service', () => ({
  sendDogMatchAlert: sendDogMatchAlertMock,
  fetchAIReasoningForDogs: vi.fn().mockResolvedValue({ '101': 'A good fit.' }),
}));
vi.mock('@/lib/tokens', () => ({ signUnsubToken: () => 'signed-token' }));

const getUserPlanMock = vi.fn();
vi.mock('@/lib/stripe/plan-utils', () => ({ getUserPlan: getUserPlanMock }));

// Per-test knobs for the mocked alert_settings row and its update result.
let alertCadence: string = 'daily';
let alertSettingsUpdateError: { message: string } | null = null;
// Errors for successive alert_settings updates (first = the claim, second = its release).
let alertSettingsUpdateErrors: Array<{ message: string } | null> = [];
// Order of side effects in a run: 'state-write' and 'send'.
const sideEffects: string[] = [];

const alertSettingsUpdate = vi.fn();
function tableMock(table: string) {
  if (table === 'alert_settings') {
    return {
      select: () => ({
        eq: () => Promise.resolve({
          data: [{ user_id: USER_ID, enabled: true, cadence: alertCadence, last_sent_at_utc: null, last_seen_ids: [] }],
          error: null,
        }),
      }),
      update: (values: unknown) => {
        alertSettingsUpdate(values);
        sideEffects.push('state-write');
        const queued = alertSettingsUpdateErrors.length ? alertSettingsUpdateErrors.shift() : undefined;
        return { eq: () => Promise.resolve({ error: queued === undefined ? alertSettingsUpdateError : queued }) };
      },
    };
  }
  if (table === 'users') {
    return { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { email: USER_EMAIL, name: 'Test Adopter' }, error: null }) }) }) };
  }
  if (table === 'preferences') {
    return { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { user_id: USER_ID, zip_codes: ['11211'], radius: 50 }, error: null }) }) }) };
  }
  throw new Error(`Unexpected table ${table}`);
}
vi.mock('@/lib/supabase-auth', () => ({ getSupabaseClient: () => ({ from: tableMock }) }));

function cronRequest(secret = CRON_SECRET) {
  return new NextRequest('https://dogyenta.com/api/cron/email-alerts', {
    headers: { authorization: `Bearer ${secret}` },
  });
}

describe('/api/cron/email-alerts route', () => {
  let GET: typeof import('@/app/api/cron/email-alerts/route')['GET'];
  const logged: string[] = [];
  const spies: Array<{ mockRestore: () => void }> = [];

  beforeAll(async () => {
    process.env.CRON_SECRET = CRON_SECRET;
    process.env.NEXT_PUBLIC_BASE_URL = 'https://dogyenta.com';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test_anon_key';
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY_TEST = 'pk_test';
    process.env.STRIPE_SECRET_KEY_TEST = 'sk_test';
    process.env.RESEND_API_KEY = 'resend_test_key';
    process.env.EMAIL_TOKEN_SECRET = 'test_email_secret';
    ({ GET } = await import('@/app/api/cron/email-alerts/route'));
  });

  beforeEach(() => {
    logged.length = 0;
    for (const level of ['log', 'warn', 'error'] as const) {
      spies.push(vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
      }));
    }
    sendDogMatchAlertMock.mockReset();
    alertSettingsUpdate.mockReset();
    alertCadence = 'daily';
    alertSettingsUpdateError = null;
    alertSettingsUpdateErrors = [];
    sideEffects.length = 0;
    getUserPlanMock.mockReset();
    getUserPlanMock.mockResolvedValue({ planType: 'PRO', status: 'active', isPro: true });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [{ id: 101, name: 'Biscuit', breeds: ['Labrador Retriever'], photos: [], url: null, shelter: { name: 'Happy Tails Rescue' } }],
        total: 1,
      }),
    }));
  });

  afterEach(() => {
    spies.splice(0).forEach((spy) => spy.mockRestore());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('returns 200 and a clean summary when every alert is sent', async () => {
    sendDogMatchAlertMock.mockResolvedValue({ success: true, messageId: 'msg_1' });

    const response = await GET(cronRequest());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ processed: 1, sent: 1, errors: 0 });
    expect(sendDogMatchAlertMock.mock.calls[0][0].user).toEqual({ id: USER_ID, name: 'Test Adopter', email: USER_EMAIL });
    expect(alertSettingsUpdate).toHaveBeenCalledTimes(1);
    const summaryLine = logged.find((line) => line.includes('email-alerts cron summary'));
    expect(summaryLine).toContain('"ok":true');
    expect(summaryLine).toContain('"sent":1');
  });

  it('sends a dog with no listing link as url: null, not a placeholder', async () => {
    sendDogMatchAlertMock.mockResolvedValue({ success: true, messageId: 'msg_1' });

    await GET(cronRequest());

    const { matches } = sendDogMatchAlertMock.mock.calls[0][0];
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ id: '101', name: 'Biscuit', url: null });
    expect(EmailTemplateDataSchema.safeParse(sendDogMatchAlertMock.mock.calls[0][0]).success).toBe(true);
  });

  it('returns 500 when an alert fails to send', async () => {
    sendDogMatchAlertMock.mockResolvedValue({ success: false, error: 'Validation failed: matches.1.url: Invalid url' });

    const response = await GET(cronRequest());
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toMatchObject({ processed: 1, sent: 0, errors: 1 });
    const summaryLine = logged.find((line) => line.includes('email-alerts cron summary'));
    expect(summaryLine).toContain('"ok":false');
    expect(summaryLine).toContain('"errors":1');
  });

  it('returns 500 when the dog search fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 502, statusText: 'Bad Gateway', text: async () => '' }));

    const response = await GET(cronRequest());

    expect(response.status).toBe(500);
    expect(sendDogMatchAlertMock).not.toHaveBeenCalled();
  });

  it('never logs or returns a user email address, or anything derived from the cron secret', async () => {
    sendDogMatchAlertMock.mockResolvedValueOnce({ success: true, messageId: 'msg_1' });
    const okBody = JSON.stringify(await (await GET(cronRequest())).json());
    sendDogMatchAlertMock.mockResolvedValueOnce({ success: false, error: 'Resend rejected the request' });
    const failedBody = JSON.stringify(await (await GET(cronRequest())).json());
    await GET(cronRequest('Xw7k-cron-secret-wrong'));

    const output = [...logged, okBody, failedBody].join('\n');
    expect(logged.length).toBeGreaterThan(0);
    expect(output).not.toContain(USER_EMAIL);
    expect(output).not.toContain('@');
    expect(output).not.toContain(CRON_SECRET.slice(0, 3));
    expect(output).not.toMatch(/secretLength/i);
    expect(output).toContain(USER_ID);
  });

  describe('who gets an email', () => {
    // 17:00 UTC is when the cron runs. 2027-01-04 is a Monday, 2027-01-05 a Tuesday.
    const MONDAY_RUN = new Date('2027-01-04T17:00:00Z');
    const TUESDAY_RUN = new Date('2027-01-05T17:00:00Z');

    beforeEach(() => {
      sendDogMatchAlertMock.mockResolvedValue({ success: true, messageId: 'msg_1' });
    });

    it('does not email a user who is not on Pro, and does not count it as an error', async () => {
      getUserPlanMock.mockResolvedValue({ planType: 'FREE', status: 'active', isPro: false });

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(getUserPlanMock).toHaveBeenCalledWith(USER_ID);
      expect(sendDogMatchAlertMock).not.toHaveBeenCalled();
      expect(response.status).toBe(200);
      expect(body).toMatchObject({ processed: 1, sent: 0, errors: 0 });
      expect(body.results[0].status).toBe('not_pro');
    });

    it('does not email when the plan cannot be read, and reports the run as failed', async () => {
      getUserPlanMock.mockResolvedValue(null);

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(sendDogMatchAlertMock).not.toHaveBeenCalled();
      expect(response.status).toBe(500);
      expect(body).toMatchObject({ sent: 0, errors: 1 });
    });

    it('emails a weekly subscriber on Monday', async () => {
      vi.useFakeTimers({ now: MONDAY_RUN, toFake: ['Date'] });
      alertCadence = 'weekly';

      const body = await (await GET(cronRequest())).json();

      expect(body).toMatchObject({ sent: 1, errors: 0 });
      expect(sendDogMatchAlertMock.mock.calls[0][0].preferences.frequency).toBe('weekly');
    });

    it('does not email a weekly subscriber on any other day', async () => {
      vi.useFakeTimers({ now: TUESDAY_RUN, toFake: ['Date'] });
      alertCadence = 'weekly';

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(sendDogMatchAlertMock).not.toHaveBeenCalled();
      expect(response.status).toBe(200);
      expect(body.results[0].status).toBe('not_due');
    });

    it('emails a daily subscriber on any day', async () => {
      vi.useFakeTimers({ now: TUESDAY_RUN, toFake: ['Date'] });

      const body = await (await GET(cronRequest())).json();

      expect(body).toMatchObject({ sent: 1, errors: 0 });
    });
  });

  describe('an alert is delivered at most once', () => {
    const RUN = new Date('2027-01-05T17:00:00Z');
    const sendOk = () => {
      sendDogMatchAlertMock.mockImplementation(async () => {
        sideEffects.push('send');
        return { success: true, messageId: 'msg_1' };
      });
    };

    it('records the dogs as sent before sending, and sends with a key of user id and Eastern date', async () => {
      vi.useFakeTimers({ now: RUN, toFake: ['Date'] });
      sendOk();

      const body = await (await GET(cronRequest())).json();

      expect(body).toMatchObject({ processed: 1, sent: 1, errors: 0 });
      expect(sideEffects).toEqual(['state-write', 'send']);
      expect(alertSettingsUpdate.mock.calls[0][0]).toMatchObject({ last_seen_ids: [101] });
      expect(alertSettingsUpdate.mock.calls[0][0].last_sent_at_utc).toBe(RUN.toISOString());
      expect(sendDogMatchAlertMock.mock.calls[0][1]).toEqual({ idempotencyKey: `dog-alert/${USER_ID}/2027-01-05` });
      expect(sendDogMatchAlertMock.mock.calls[0][1].idempotencyKey).not.toContain('@');
    });

    it('sends nothing when the sent state cannot be saved first, and reports the run as failed', async () => {
      sendOk();
      alertSettingsUpdateError = { message: 'permission denied for table alert_settings' };

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(sendDogMatchAlertMock).not.toHaveBeenCalled();
      expect(response.status).toBe(500);
      expect(body).toMatchObject({ processed: 1, sent: 0, errors: 1 });
      expect(body.results[0].status).toBe('claim_failed');
    });

    it('puts the previous state back when the send fails, so the dogs go out on the next run', async () => {
      sendDogMatchAlertMock.mockResolvedValue({ success: false, error: 'Validation failed: matches.1.url: Invalid url' });

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(response.status).toBe(500);
      expect(body.results[0].status).toBe('error');
      expect(alertSettingsUpdate).toHaveBeenCalledTimes(2);
      expect(alertSettingsUpdate.mock.calls[1][0]).toEqual({ last_sent_at_utc: null, last_seen_ids: [] });
    });

    it('puts the previous state back when the send throws', async () => {
      sendDogMatchAlertMock.mockRejectedValue(new Error('unexpected failure'));

      const body = await (await GET(cronRequest())).json();

      expect(body).toMatchObject({ sent: 0, errors: 1 });
      expect(alertSettingsUpdate).toHaveBeenCalledTimes(2);
      expect(alertSettingsUpdate.mock.calls[1][0]).toEqual({ last_sent_at_utc: null, last_seen_ids: [] });
    });

    it('says so when a failed send cannot be undone in the saved state', async () => {
      sendDogMatchAlertMock.mockResolvedValue({ success: false, error: 'Resend rejected the request' });
      alertSettingsUpdateErrors = [null, { message: 'connection lost' }];

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(response.status).toBe(500);
      expect(body.results[0].status).toBe('error_claim_not_released');
      expect(logged.some((line) => line.includes('Could not release the send claim'))).toBe(true);
    });

    it('uses the same key on every retry of one send', async () => {
      sendDogMatchAlertMock
        .mockResolvedValueOnce({ success: false, error: 'Request timeout' })
        .mockResolvedValueOnce({ success: true, messageId: 'msg_1' });

      const body = await (await GET(cronRequest())).json();

      expect(body).toMatchObject({ sent: 1, errors: 0 });
      expect(sendDogMatchAlertMock).toHaveBeenCalledTimes(2);
      const keys = sendDogMatchAlertMock.mock.calls.map((call) => call[1].idempotencyKey);
      expect(keys[0]).toMatch(/^dog-alert\//);
      expect(keys[1]).toBe(keys[0]);
      // One claim, no release.
      expect(alertSettingsUpdate).toHaveBeenCalledTimes(1);
    });

    it('does not count or retry a send Resend refuses as a repeat, and keeps the dogs marked as sent', async () => {
      sendDogMatchAlertMock.mockResolvedValue({
        success: false,
        duplicate: true,
        errorCode: 'invalid_idempotent_request',
        error: 'This idempotency key has already been used',
      });

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(sendDogMatchAlertMock).toHaveBeenCalledTimes(1);
      expect(response.status).toBe(200);
      expect(body).toMatchObject({ processed: 1, sent: 0, errors: 0 });
      expect(body.results[0].status).toBe('duplicate_suppressed');
      expect(alertSettingsUpdate).toHaveBeenCalledTimes(1);
    });
  });

  it('keeps addresses out of logs and the response when an error message contains one', async () => {
    sendDogMatchAlertMock.mockResolvedValueOnce({ success: false, error: `Invalid \`to\` field: ${USER_EMAIL}` });
    const rejectedBody = JSON.stringify(await (await GET(cronRequest())).json());
    sendDogMatchAlertMock.mockRejectedValue(new Error(`timeout sending to ${USER_EMAIL}`));
    const thrownBody = JSON.stringify(await (await GET(cronRequest())).json());

    const output = [...logged, rejectedBody, thrownBody].join('\n');
    expect(rejectedBody).toContain('[email]');
    expect(output).not.toContain(USER_EMAIL);
    expect(output).not.toContain('@');
  });

  it('rejects a request without the cron secret', async () => {
    const response = await GET(cronRequest('wrong'));
    expect(response.status).toBe(401);
    expect(sendDogMatchAlertMock).not.toHaveBeenCalled();
  });
});

describe('summarizeCronRun', () => {
  it('counts outcomes and is ok only when there are no errors', () => {
    expect(summarizeCronRun({
      processed: 3, sent: 1, errors: 1,
      results: [{ status: 'sent' }, { status: 'no_new_matches' }, { status: 'error' }],
    })).toEqual({
      job: 'email-alerts', ok: false, processed: 3, sent: 1, errors: 1,
      statuses: { sent: 1, no_new_matches: 1, error: 1 },
    });
    expect(summarizeCronRun({ processed: 0, sent: 0, errors: 0, results: [] }).ok).toBe(true);
  });
});
