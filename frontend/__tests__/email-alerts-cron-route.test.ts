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

// Per-test knobs for the mocked tables.
let alertCadence: string = 'daily';
let alertSettingsUpdateError: { message: string } | null = null;
// Results for successive alert_settings updates (first = the claim, second = its release).
let alertSettingsUpdateResults: Array<{ error?: { message: string } | null }> = [];
// What alert_settings holds before the run.
let priorState: { last_sent_at_utc: string | null; last_seen_ids: unknown[] } = { last_sent_at_utc: null, last_seen_ids: [] };
// created_at of the user's latest alert_sent row in email_events, if any.
let latestAlertSentAt: string | null = null;
// Error returned by the email_events lookup, if any.
let emailEventsError: { message: string } | null = null;
// Users with alerts enabled.
let alertUserIds: string[] = [];
// Order of side effects in a run: 'state-write' and 'send'.
const sideEffects: string[] = [];

const alertSettingsUpdate = vi.fn();
function tableMock(table: string) {
  if (table === 'alert_settings') {
    return {
      select: () => ({
        eq: () => Promise.resolve({
          data: alertUserIds.map((user_id) => ({ user_id, enabled: true, cadence: alertCadence, ...priorState })),
          error: null,
        }),
      }),
      update: (values: unknown) => {
        alertSettingsUpdate(values);
        sideEffects.push('state-write');
        const queued = alertSettingsUpdateResults.shift();
        const error = queued ? queued.error ?? null : alertSettingsUpdateError;
        return { eq: () => Promise.resolve({ error }) };
      },
    };
  }
  if (table === 'email_events') {
    const chain: any = {
      select: () => chain,
      eq: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: () => Promise.resolve(emailEventsError
        ? { data: null, error: emailEventsError }
        : { data: latestAlertSentAt ? { created_at: latestAlertSentAt } : null, error: null }),
    };
    return chain;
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
    alertSettingsUpdateResults = [];
    priorState = { last_sent_at_utc: null, last_seen_ids: [] };
    latestAlertSentAt = null;
    emailEventsError = null;
    alertUserIds = [USER_ID];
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

  it('passes the search it ran to the email, and nothing else about the person', async () => {
    sendDogMatchAlertMock.mockResolvedValue({ success: true, messageId: 'msg_1' });

    await GET(cronRequest());

    const sentData = sendDogMatchAlertMock.mock.calls[0][0];
    const searched = new URL(String((fetch as any).mock.calls[0][0]), 'https://example.test').searchParams;
    expect(sentData.preferences.search).toEqual({ zip: '11211', radius: 50 });
    expect(sentData.preferences.search.zip).toBe(searched.get('zip'));
    expect(String(sentData.preferences.search.radius)).toBe(searched.get('radius'));
    expect(EmailTemplateDataSchema.safeParse(sentData).success).toBe(true);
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

  describe('every dog in an email names its organisation', () => {
    const searchReturns = (items: unknown[]) =>
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items, total: items.length }) }));
    const found = (id: number, shelter: unknown) => ({ id, name: `Dog ${id}`, breeds: ['Beagle'], photos: [], url: `https://listing.example.org/${id}`, shelter });
    afterEach(() => {
      delete process.env.RESCUEGROUPS_BLOCKED_ORG_IDS;
    });

    it('sends the organisation\'s name and website with each dog', async () => {
      searchReturns([found(1, { id: 'org-1', name: 'Happy Tails Rescue', url: 'https://happytails.example.org/' })]);
      sendDogMatchAlertMock.mockResolvedValue({ success: true, messageId: 'msg_1' });

      await GET(cronRequest());

      const sent = sendDogMatchAlertMock.mock.calls[0][0];
      expect(sent.matches[0].shelter).toMatchObject({ name: 'Happy Tails Rescue', url: 'https://happytails.example.org/' });
      expect(EmailTemplateDataSchema.safeParse(sent).success).toBe(true);
    });

    it('leaves out a dog with no organisation name, a stand-in name, or a blocked organisation', async () => {
      process.env.RESCUEGROUPS_BLOCKED_ORG_IDS = 'org-9';
      searchReturns([
        found(1, { id: 'org-1', name: 'Happy Tails Rescue' }),
        found(2, { id: 'org-2', name: '' }),
        found(3, { id: 'org-3', name: 'Unknown Shelter' }),
        found(4, undefined),
        found(5, { id: 'org-9', name: 'Second Chance Dogs' }),
        found(6, { id: 'org-6', name: 'Paws & Co', url: 'javascript:alert(1)' }),
      ]);
      sendDogMatchAlertMock.mockResolvedValue({ success: true, messageId: 'msg_1' });

      await GET(cronRequest());

      const sent = sendDogMatchAlertMock.mock.calls[0][0];
      expect(sent.matches.map((m: { id: string }) => m.id)).toEqual(['1', '6']);
      expect(sent.matches[1].shelter.url).toBeUndefined();
      expect(JSON.stringify(sent)).not.toMatch(/Second Chance|Unknown Shelter|Local Shelter/);
      expect(EmailTemplateDataSchema.safeParse(sent).success).toBe(true);
      // The dropped dogs are not recorded as sent either.
      expect(JSON.stringify(alertSettingsUpdate.mock.calls)).not.toMatch(/[^0-9][2345][^0-9]/);
      const line = logged.find((l) => l.includes('listings dropped before sending'));
      expect(line).toContain('{"noOrganisationName":3,"blockedOrganisation":1}');
      expect(logged.join('\n')).not.toContain('Second Chance');
    });

    it('sends nothing, and reports no new matches, when every new dog is left out', async () => {
      process.env.RESCUEGROUPS_BLOCKED_ORG_IDS = 'org-9';
      searchReturns([found(2, { name: '' }), found(5, { id: 'org-9', name: 'Second Chance Dogs' })]);

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(sendDogMatchAlertMock).not.toHaveBeenCalled();
      expect(alertSettingsUpdate).not.toHaveBeenCalled();
      expect(response.status).toBe(200);
      expect(body).toMatchObject({ processed: 1, sent: 0, errors: 0 });
    });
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
    // A user who has been sent alerts before: the state a release must restore.
    const PRIOR = { last_sent_at_utc: '2027-01-04T17:00:03.120+00:00', last_seen_ids: [7, 8] };
    const sendOk = () => {
      sendDogMatchAlertMock.mockImplementation(async () => {
        sideEffects.push('send');
        return { success: true, messageId: 'msg_1' };
      });
    };
    const withPriorSend = () => {
      priorState = { ...PRIOR };
      latestAlertSentAt = '2027-01-04T17:00:05.000+00:00';
    };

    beforeEach(() => {
      vi.useFakeTimers({ now: RUN, toFake: ['Date'] });
    });

    it('records the dogs as sent before sending, and sends with a key of user id and Eastern date', async () => {
      withPriorSend();
      sendOk();

      const body = await (await GET(cronRequest())).json();

      expect(body).toMatchObject({ processed: 1, sent: 1, errors: 0 });
      expect(sideEffects).toEqual(['state-write', 'send']);
      expect(alertSettingsUpdate.mock.calls[0][0]).toEqual({ last_sent_at_utc: RUN.toISOString(), last_seen_ids: [7, 8, 101] });
      const options = sendDogMatchAlertMock.mock.calls[0][1];
      expect(options.idempotencyKey).toBe(`dog-alert/${USER_ID}/2027-01-05`);
      expect(options.idempotencyKey).not.toContain('@');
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
      withPriorSend();
      sendDogMatchAlertMock.mockResolvedValue({ success: false, error: 'Validation failed: matches.1.url: Invalid url' });

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(response.status).toBe(500);
      expect(body.results[0].status).toBe('error');
      expect(alertSettingsUpdate).toHaveBeenCalledTimes(2);
      expect(alertSettingsUpdate.mock.calls[1][0]).toEqual(PRIOR);
    });

    it('puts the previous state back when something after the claim throws', async () => {
      withPriorSend();
      // A send that fails and whose result cannot be read: the error surfaces
      // in the route's outer catch, not in the send handling.
      sendDogMatchAlertMock.mockResolvedValue({
        success: false,
        get error(): string { throw new Error('unexpected failure after the claim'); },
      });

      const body = await (await GET(cronRequest())).json();

      expect(body).toMatchObject({ sent: 0, errors: 1 });
      expect(body.results[0]).toMatchObject({ status: 'error', error: 'unexpected failure after the claim' });
      expect(alertSettingsUpdate).toHaveBeenCalledTimes(2);
      expect(alertSettingsUpdate.mock.calls[1][0]).toEqual(PRIOR);
    });

    it('says so when a failed send cannot be undone in the saved state', async () => {
      sendDogMatchAlertMock.mockResolvedValue({ success: false, error: 'Resend rejected the request' });
      alertSettingsUpdateResults = [{}, { error: { message: 'connection lost' } }];

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(response.status).toBe(500);
      expect(body.results[0].status).toBe('error_claim_not_released');
      expect(logged.some((line) => line.includes('Could not release the send claim'))).toBe(true);
    });

    it('retries with the same key and the same reuse object, so the request body is built once', async () => {
      sendDogMatchAlertMock
        .mockResolvedValueOnce({ success: false, error: 'Request timeout' })
        .mockResolvedValueOnce({ success: true, messageId: 'msg_1' });

      const body = await (await GET(cronRequest())).json();

      expect(body).toMatchObject({ sent: 1, errors: 0 });
      expect(sendDogMatchAlertMock).toHaveBeenCalledTimes(2);
      const [first, second] = sendDogMatchAlertMock.mock.calls.map((call) => call[1]);
      expect(first.idempotencyKey).toMatch(/^dog-alert\//);
      expect(second.idempotencyKey).toBe(first.idempotencyKey);
      expect(first.reuse).toBeTypeOf('object');
      expect(second.reuse).toBe(first.reuse);
      // One claim, no release.
      expect(alertSettingsUpdate).toHaveBeenCalledTimes(1);
    });

    it('retries when the SDK reports a network failure (application_error)', async () => {
      sendDogMatchAlertMock
        .mockResolvedValueOnce({ success: false, errorCode: 'application_error', error: 'Unable to fetch data. The request could not be resolved.' })
        .mockResolvedValueOnce({ success: true, messageId: 'msg_1' });

      const body = await (await GET(cronRequest())).json();

      expect(sendDogMatchAlertMock).toHaveBeenCalledTimes(2);
      expect(body).toMatchObject({ sent: 1, errors: 0 });
    });

    it('does not count or retry a send Resend refuses as a repeat on the first attempt, and keeps the dogs marked as sent', async () => {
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

    it('reports an error, not a suppression, when a repeat is refused after a failed attempt in the same run', async () => {
      sendDogMatchAlertMock
        .mockResolvedValueOnce({ success: false, errorCode: 'application_error', error: 'Unable to fetch data. The request could not be resolved.' })
        .mockResolvedValueOnce({ success: false, duplicate: true, errorCode: 'invalid_idempotent_request', error: 'This idempotency key has already been used' });

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(response.status).toBe(500);
      expect(body).toMatchObject({ sent: 0, errors: 1 });
      expect(body.results[0].status).toBe('send_outcome_unknown');
      // The claim is kept: sending again tomorrow could be a second delivery.
      expect(alertSettingsUpdate).toHaveBeenCalledTimes(1);
    });

    it('does not count "in progress elsewhere" as a failed attempt of this run', async () => {
      // The other request finishes and delivers; the retry is then refused as a repeat.
      sendDogMatchAlertMock
        .mockResolvedValueOnce({ success: false, duplicate: false, errorCode: 'concurrent_idempotent_requests', error: 'Another request with the same idempotency key is in progress' })
        .mockResolvedValueOnce({ success: false, duplicate: true, errorCode: 'invalid_idempotent_request', error: 'This idempotency key has already been used' });

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toMatchObject({ sent: 0, errors: 0 });
      expect(body.results[0].status).toBe('duplicate_suppressed');
    });

    it('reports an error when another request under the same key is still in progress after every retry', async () => {
      sendDogMatchAlertMock.mockResolvedValue({
        success: false,
        duplicate: false,
        errorCode: 'concurrent_idempotent_requests',
        error: 'Another request with the same idempotency key is in progress',
      });

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(sendDogMatchAlertMock).toHaveBeenCalledTimes(3);
      expect(response.status).toBe(500);
      expect(body.results[0].status).toBe('send_outcome_unknown');
      expect(alertSettingsUpdate).toHaveBeenCalledTimes(1);
    });

    it('treats a later run on the same Eastern evening as already sent, and claims nothing', async () => {
      // Sent at 17:00 UTC; a manual trigger at 02:00 UTC is a new UTC day but
      // the same day in New York.
      priorState = { last_sent_at_utc: '2027-01-05T17:00:03.000+00:00', last_seen_ids: [7] };
      latestAlertSentAt = '2027-01-05T17:00:05.000+00:00';
      vi.setSystemTime(new Date('2027-01-06T02:00:00Z'));
      sendOk();

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body.results[0].status).toBe('already_sent_today');
      expect(alertSettingsUpdate).not.toHaveBeenCalled();
      expect(sendDogMatchAlertMock).not.toHaveBeenCalled();
    });

    it('sends on the next Eastern day', async () => {
      priorState = { last_sent_at_utc: '2027-01-04T17:00:03.000+00:00', last_seen_ids: [7] };
      latestAlertSentAt = '2027-01-04T17:00:05.000+00:00';
      sendOk();

      const body = await (await GET(cronRequest())).json();

      expect(body).toMatchObject({ sent: 1, errors: 0 });
    });
  });

  describe('a missed alert is visible', () => {
    const RUN = new Date('2027-01-05T17:00:00Z');

    beforeEach(() => {
      vi.useFakeTimers({ now: RUN, toFake: ['Date'] });
      sendDogMatchAlertMock.mockResolvedValue({ success: true, messageId: 'msg_1' });
    });

    it('reports a claim with no matching send, and still sends today\'s alert', async () => {
      // Yesterday's run recorded a send; no alert_sent row since the day before.
      priorState = { last_sent_at_utc: '2027-01-04T17:00:03.000+00:00', last_seen_ids: [7] };
      latestAlertSentAt = '2027-01-03T17:00:05.000+00:00';

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(response.status).toBe(500);
      expect(body).toMatchObject({ processed: 1, sent: 1, errors: 1 });
      expect(body.results.map((r: { status: string }) => r.status)).toEqual(['claimed_never_sent', 'sent']);
      expect(logged.some((line) => line.includes('with no matching send'))).toBe(true);
    });

    it('reports a claim when the user has no alert_sent row at all', async () => {
      priorState = { last_sent_at_utc: '2027-01-04T17:00:03.000+00:00', last_seen_ids: [7] };
      latestAlertSentAt = null;

      const body = await (await GET(cronRequest())).json();

      expect(body.results[0].status).toBe('claimed_never_sent');
    });

    it('stays quiet when the last claim has its send', async () => {
      priorState = { last_sent_at_utc: '2027-01-04T17:00:03.000+00:00', last_seen_ids: [7] };
      latestAlertSentAt = '2027-01-04T17:00:05.000+00:00';

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toMatchObject({ sent: 1, errors: 0 });
    });

    it('still reports a claim that is between two and three days old', async () => {
      priorState = { last_sent_at_utc: '2027-01-03T06:00:00.000+00:00', last_seen_ids: [7] };
      latestAlertSentAt = null;

      const body = await (await GET(cronRequest())).json();

      expect(body.results[0].status).toBe('claimed_never_sent');
    });

    it('still processes the user when the send log cannot be read, and warns', async () => {
      priorState = { last_sent_at_utc: '2027-01-04T17:00:03.000+00:00', last_seen_ids: [7] };
      emailEventsError = { message: 'permission denied for table email_events' };

      const response = await GET(cronRequest());
      const body = await response.json();

      expect(response.status).toBe(200);
      expect(body).toMatchObject({ processed: 1, sent: 1, errors: 0 });
      expect(body.results.map((r: { status: string }) => r.status)).toEqual(['sent']);
      expect(logged.some((line) => line.includes('Could not check for a missed alert'))).toBe(true);
    });

    it('stays quiet about state older than three days', async () => {
      priorState = { last_sent_at_utc: '2026-12-20T17:00:03.000+00:00', last_seen_ids: [7] };
      latestAlertSentAt = null;

      const body = await (await GET(cronRequest())).json();

      expect(body).toMatchObject({ sent: 1, errors: 0 });
    });
  });

  it('reports users it ran out of time to reach, without claiming or sending for them', async () => {
    const SECOND_USER = '9a1c7d2e-3b4f-4a5c-8d6e-7f8091a2b3c4';
    alertUserIds = [USER_ID, SECOND_USER];
    const start = new Date('2027-01-05T17:00:00Z');
    vi.useFakeTimers({ now: start, toFake: ['Date'] });
    // The first user's send takes the run past the point where it may start another.
    sendDogMatchAlertMock.mockImplementation(async () => {
      vi.setSystemTime(new Date(start.getTime() + 700_000));
      return { success: true, messageId: 'msg_1' };
    });

    const response = await GET(cronRequest());
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body).toMatchObject({ processed: 1, sent: 1, errors: 1 });
    expect(body.results.map((r: { user: string; status: string }) => [r.user, r.status])).toEqual([
      [USER_ID, 'sent'],
      [SECOND_USER, 'not_reached'],
    ]);
    expect(sendDogMatchAlertMock).toHaveBeenCalledTimes(1);
    expect(alertSettingsUpdate).toHaveBeenCalledTimes(1);
    const summaryLine = logged.find((line) => line.includes('email-alerts cron summary'));
    expect(summaryLine).toContain('"not_reached":1');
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
