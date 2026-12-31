/**
 * The "Why <name> fits" box in an alert email holds only a reason the AI wrote.
 * When the AI wrote nothing for a dog, the box is left out; a line built
 * without the AI is never put in it. And a dog with no size on record is not
 * given one.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const USER_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const CRON_SECRET = 'Zq9x-cron-secret-value';

const resendSendMock = vi.fn();
vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(() => ({ emails: { send: resendSendMock } })),
}));
vi.mock('@/lib/tokens', () => ({ signUnsubToken: () => 'signed-token' }));
const getUserPlanMock = vi.fn();
vi.mock('@/lib/stripe/plan-utils', () => ({ getUserPlan: getUserPlanMock }));
// The AI client. Each test decides whether it answers.
const ai = vi.hoisted(() => ({ configured: true, runTextResponse: vi.fn() }));
vi.mock('@/lib/openai-client', () => ({
  isOpenAIConfigured: () => ai.configured,
  runTextResponse: ai.runTextResponse,
  runResponse: vi.fn(),
  runStructuredResponse: vi.fn(),
}));

let storedPreferences: Record<string, unknown> = {};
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
  if (table === 'email_events') {
    const chain: any = {
      select: () => chain, eq: () => chain, order: () => chain, limit: () => chain,
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      insert: () => Promise.resolve({ error: null }),
    };
    return chain;
  }
  if (table === 'users') {
    const row = () => Promise.resolve({ data: { id: USER_ID, email: 'adopter@example.com', name: 'Test Adopter' }, error: null });
    return { select: () => ({ eq: () => ({ single: row, maybeSingle: row }) }) };
  }
  if (table === 'preferences') {
    return { select: () => ({ eq: () => ({ single: () => Promise.resolve({ data: { user_id: USER_ID, zip_codes: ['11211'], radius: 50, ...storedPreferences }, error: null }) }) }) };
  }
  throw new Error(`Unexpected table ${table}`);
}
vi.mock('@/lib/supabase-auth', () => ({ getSupabaseClient: () => ({ from: tableMock }), getUserPreferences: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ getSupabaseClient: () => ({ from: tableMock }) }));

const dog = (id: number, name: string, extra: Record<string, unknown> = {}) => ({
  id, name, breeds: ['Labrador Retriever'], age: 'Adult', size: 'Large', tags: [], photos: [],
  url: `https://shelter.example.org/dogs/${id}`, shelter: { name: 'Happy Tails Rescue' }, location: { distanceMi: 3 }, ...extra,
});
let dogs: Array<ReturnType<typeof dog>> = [];

describe('alert email: the "Why ... fits" box', () => {
  let GET: typeof import('@/app/api/cron/email-alerts/route')['GET'];
  const run = async () => {
    const response = await GET(new NextRequest('https://dogyenta.com/api/cron/email-alerts', { headers: { authorization: `Bearer ${CRON_SECRET}` } }));
    return { response, body: await response.json() };
  };
  const spies: Array<{ mockRestore: () => void }> = [];
  const sent = () => resendSendMock.mock.calls[0][0] as { html: string; text: string };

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
    for (const level of ['log', 'warn', 'error'] as const) spies.push(vi.spyOn(console, level).mockImplementation(() => {}));
    storedPreferences = { age_preferences: ['adult'] };
    dogs = [dog(1, 'Biscuit')];
    alertSettingsUpdate.mockReset();
    ai.configured = true;
    ai.runTextResponse.mockReset();
    getUserPlanMock.mockReset().mockResolvedValue({ planType: 'PRO', status: 'active', isPro: true });
    resendSendMock.mockReset().mockResolvedValue({ data: { id: 'msg_1' }, error: null });
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async () => ({ ok: true, json: async () => ({ items: dogs, total: dogs.length }) })));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    // Only the console spies: restoring every mock would also undo the mocked mail client.
    while (spies.length) spies.pop()!.mockRestore();
  });


  const AI_REASON = 'Biscuit is a calm adult who suits a quiet home.';
  const aiAnswers = () => ai.runTextResponse.mockResolvedValue(JSON.stringify({ text: AI_REASON, cited: ['adult'] }));
  const dogFacts = () => {
    const prompt = JSON.stringify(ai.runTextResponse.mock.calls[0]);
    return (prompt.match(/Dog facts: ([^\\"]*)/)?.[1] ?? '').split(',').map((fact) => fact.trim());
  };

  it('shows the box, in both parts, when the AI wrote the reason', async () => {
    aiAnswers();

    const { body } = await run();

    expect(body).toMatchObject({ sent: 1, errors: 0 });
    expect(sent().html).toContain(`<strong>Why Biscuit fits:</strong> ${AI_REASON}`);
    expect(sent().text).toContain(`Why: ${AI_REASON}`);
  });

  it.each([
    ['the AI call fails', () => ai.runTextResponse.mockRejectedValue(new Error('AI unavailable'))],
    ['the AI answer is unusable', () => ai.runTextResponse.mockResolvedValue('not json')],
    ['no AI provider is configured', () => { ai.configured = false; }],
  ])('leaves the box out, and still sends the dog, when %s', async (_name, arrange) => {
    arrange();

    const { response, body } = await run();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ sent: 1, errors: 0 });
    expect(sent().html).toContain('Biscuit');
    expect(sent().html).not.toMatch(/Why .* fits/);
    expect(sent().text).not.toMatch(/^\s*Why:/m);
    // None of the lines the site builds without the AI.
    for (const part of [sent().html, sent().text]) {
      expect(part).not.toMatch(/great match|top matches|matches your|known for being|wonderful|great potential|Biscuit is an? /i);
    }
  });

  it('shows the box only for the dogs the AI wrote about', async () => {
    dogs = [dog(1, 'Biscuit', { size: 'Large' }), dog(2, 'Mochi', { size: 'Small' })];
    ai.runTextResponse
      .mockResolvedValueOnce(JSON.stringify({ text: AI_REASON, cited: ['adult'] }))
      .mockRejectedValueOnce(new Error('AI unavailable'));

    await run();

    expect(sent().html).toContain('<strong>Why Biscuit fits:</strong>');
    expect(sent().html).not.toContain('Why Mochi fits');
    expect(sent().html).toContain('Mochi');
  });

  it('does not give a dog a size it does not have on record', async () => {
    storedPreferences = { size_preferences: ['medium'], age_preferences: ['adult'] };
    dogs = [dog(1, 'Biscuit', { size: undefined })];
    aiAnswers();

    await run();

    expect(ai.runTextResponse).toHaveBeenCalledTimes(1);
    for (const size of ['small', 'medium', 'large', 'xl']) expect(dogFacts()).not.toContain(size);
  });

  it('does not give a dog an energy level it does not have on record', async () => {
    storedPreferences = { energy_level: 'medium', age_preferences: ['adult'] };
    dogs = [dog(1, 'Biscuit')];
    aiAnswers();

    await run();

    expect(ai.runTextResponse).toHaveBeenCalledTimes(1);
    expect(dogFacts().filter((fact) => fact.endsWith(' energy'))).toEqual([]);
  });

  it('still passes on an energy level that is on record', async () => {
    storedPreferences = { energy_level: 'medium', age_preferences: ['adult'] };
    dogs = [dog(1, 'Biscuit', { energy: 'High' })];
    aiAnswers();

    await run();

    expect(dogFacts()).toContain('high energy');
  });

  it('still passes on a size that is on record', async () => {
    storedPreferences = { size_preferences: ['medium'], age_preferences: ['adult'] };
    dogs = [dog(1, 'Biscuit', { size: 'Large' })];
    aiAnswers();

    await run();

    expect(dogFacts()).toContain('large');
  });
});
