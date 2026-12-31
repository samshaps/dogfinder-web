/**
 * Route-level tests for /api/cron/email-alerts: the route passes the user's id
 * (alert_settings.user_id) to the email service, so email_events rows never
 * depend on an email-to-id lookup, and it maps dogs with no listing link to
 * url: null.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { EmailTemplateDataSchema } from '@/lib/email/types';

const USER_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const USER_EMAIL = 'adopter@example.com';
const CRON_SECRET = 'Zq9x-cron-secret-value';

const sendDogMatchAlertMock = vi.fn();
vi.mock('@/lib/email/service', () => ({
  sendDogMatchAlert: sendDogMatchAlertMock,
  fetchAIReasoningForDogs: vi.fn().mockResolvedValue({ '101': 'A good fit.' }),
}));
vi.mock('@/lib/tokens', () => ({ signUnsubToken: () => 'signed-token' }));

const alertSettingsUpdate = vi.fn();
function tableMock(table: string) {
  if (table === 'alert_settings') {
    return {
      select: () => ({
        eq: () => Promise.resolve({
          data: [{ user_id: USER_ID, enabled: true, cadence: 'daily', last_sent_at_utc: null, last_seen_ids: [] }],
          error: null,
        }),
      }),
      update: (values: unknown) => {
        alertSettingsUpdate(values);
        return { eq: () => Promise.resolve({ error: null }) };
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
  });

  it('passes the user id from alert_settings to the email service', async () => {
    sendDogMatchAlertMock.mockResolvedValue({ success: true, messageId: 'msg_1' });

    const response = await GET(cronRequest());
    const body = await response.json();

    expect(body).toMatchObject({ processed: 1, sent: 1, errors: 0 });
    expect(sendDogMatchAlertMock).toHaveBeenCalledTimes(1);
    const templateData = sendDogMatchAlertMock.mock.calls[0][0];
    expect(templateData.user).toEqual({ id: USER_ID, name: 'Test Adopter', email: USER_EMAIL });
    expect(alertSettingsUpdate).toHaveBeenCalledTimes(1);
  });

  it('sends a dog with no listing link as url: null, not a placeholder', async () => {
    sendDogMatchAlertMock.mockResolvedValue({ success: true, messageId: 'msg_1' });

    await GET(cronRequest());

    const { matches } = sendDogMatchAlertMock.mock.calls[0][0];
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ id: '101', name: 'Biscuit', url: null });
    expect(EmailTemplateDataSchema.safeParse(sendDogMatchAlertMock.mock.calls[0][0]).success).toBe(true);
  });

  it('counts a failed send as an error and does not mark the dogs as seen', async () => {
    sendDogMatchAlertMock.mockResolvedValue({ success: false, error: 'Resend rejected the request' });

    const body = await (await GET(cronRequest())).json();

    expect(body).toMatchObject({ processed: 1, sent: 0, errors: 1 });
    expect(alertSettingsUpdate).not.toHaveBeenCalled();
  });

  it('rejects a request without the cron secret', async () => {
    const response = await GET(cronRequest('wrong'));
    expect(response.status).toBe(401);
    expect(sendDogMatchAlertMock).not.toHaveBeenCalled();
  });
});
