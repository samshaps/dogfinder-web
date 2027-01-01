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

// The real preference step, with a record of what the email hands it for the AI call.
const handedToAi = vi.hoisted(() => ({ calls: [] as any[] }));
vi.mock('@/lib/normalization', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/normalization')>();
  return {
    ...actual,
    normalizeUserPreferences: (prefs: any) => {
      handedToAi.calls.push(prefs);
      return actual.normalizeUserPreferences(prefs);
    },
  };
});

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
    handedToAi.calls.length = 0;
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

  describe('what is logged when the AI provider refuses every call', () => {
    const SECRET_LISTING_TEXT = 'Biscuit was surrendered by a family on Elm Street and loves tennis balls';
    /** An error shaped like the AI client's: the whole response travels on it. */
    const providerError = () =>
      Object.assign(new Error('429 You exceeded your current quota, please check your plan and billing details.'), {
        name: 'RateLimitError',
        status: 429,
        code: 'insufficient_quota',
        type: 'insufficient_quota',
        request_id: 'req_4f1c9a7e2b',
        requestID: 'req_4f1c9a7e2b',
        headers: { 'set-cookie': '__cf_bm=SECRETCOOKIEVALUE; path=/; HttpOnly', 'x-request-id': 'req_4f1c9a7e2b', 'openai-organization': 'org-private' },
        error: { message: 'You exceeded your current quota', type: 'insufficient_quota', code: 'insufficient_quota' },
      });
    const logged: unknown[][] = [];
    const lines = () => logged.map((args) => args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? `${a.stack} ${JSON.stringify(a, Object.getOwnPropertyNames(a))}` : JSON.stringify(a))).join(' '));

    beforeEach(() => {
      logged.length = 0;
      for (const level of ['log', 'warn', 'error'] as const) {
        spies.push(vi.spyOn(console, level).mockImplementation((...args: unknown[]) => { logged.push(args); }));
      }
      dogs = [1, 2, 3, 4, 5].map((id) => dog(id, `Dog${id}`, { description: SECRET_LISTING_TEXT, rawDescription: SECRET_LISTING_TEXT }));
      ai.runTextResponse.mockImplementation(async () => { throw providerError(); });
    });

    it('still sends the email, with all five dogs and no reason box', async () => {
      const { body } = await run();
      expect(body).toMatchObject({ sent: 1, errors: 0 });
      expect(ai.runTextResponse).toHaveBeenCalledTimes(5);
      expect(sent().html).not.toMatch(/Why .* fits/);
    });

    it('logs the failure once for the run, with the name, status, code and a count', async () => {
      await run();
      const failureLines = lines().filter((line) => /AI step failed|AI reasoning failed|AI reasoning error/.test(line));
      expect(failureLines).toHaveLength(1);
      expect(failureLines[0]).toContain('[ai] alert reasons: AI step failed, fallback used');
      expect(JSON.parse(failureLines[0].slice(failureLines[0].indexOf('{')))).toEqual({
        failed: 5,
        failures: [{ name: 'RateLimitError', status: 429, code: 'insufficient_quota', count: 5 }],
      });
    });

    it('never hands the error object itself to the log', async () => {
      await run();
      expect(logged.flat().some((arg) => arg instanceof Error)).toBe(false);
    });

    it('logs no cookie, header, request id or provider message', async () => {
      await run();
      const all = lines().join('\n');
      expect(all).not.toMatch(/SECRETCOOKIEVALUE|set-cookie|__cf_bm|req_4f1c9a7e2b|x-request-id|org-private|exceeded your current quota|billing details/i);
    });

    it('logs no listing text and no dog name: the description line is id and length only', async () => {
      await run();
      const all = lines().join('\n');
      expect(all).not.toMatch(/Elm Street|tennis balls|surrendered/);
      expect(all).not.toMatch(/Dog[1-5]\b/);
      const descriptionLines = lines().filter((line) => line.includes('Using shelter description'));
      expect(descriptionLines).toHaveLength(5);
      for (const line of descriptionLines) {
        expect(JSON.parse(line.slice(line.indexOf('{')))).toEqual({ dogId: expect.anything(), descriptionLength: SECRET_LISTING_TEXT.length });
      }
    });

    it('says once, with a count, that dogs have no reason', async () => {
      await run();
      const noReason = lines().filter((line) => /no AI reason|No AI reasoning/i.test(line));
      expect(noReason).toHaveLength(1);
      expect(noReason[0]).toContain('5 of 5 dogs have no AI reason');
    });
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
  const statedPreferences = () => {
    const prompt = JSON.stringify(ai.runTextResponse.mock.calls[0]);
    return (prompt.match(/User preferences: ([^\\"]*)/)?.[1] ?? '').split(',').map((item) => item.trim());
  };

  it.each([
    ['empty text', ''],
    ['only spaces', '   \n '],
    ['null', null],
    ['a number', 7],
    ['a list', ['Biscuit is calm.']],
    ['only punctuation', '... !'],
    ['only a phrase the checks remove', 'Hypoallergenic.'],
  ])('leaves the box out when the AI returns %s as its text', async (_name, text) => {
    ai.runTextResponse.mockResolvedValue(JSON.stringify({ text, cited: ['adult'] }));

    const { body } = await run();

    expect(body).toMatchObject({ sent: 1, errors: 0 });
    expect(sent().html).toContain('Biscuit');
    expect(sent().html).not.toMatch(/Why .* fits/);
    expect(sent().html).not.toContain('Matches your');
    expect(sent().text).not.toContain('Matches your');
  });

  it('keeps the box when the checks add a clause to real AI text', async () => {
    ai.runTextResponse.mockResolvedValue(JSON.stringify({ text: 'Biscuit loves long walks and settles quickly afterwards.', cited: ['adult'] }));

    await run();

    expect(sent().html).toMatch(/<strong>Why Biscuit fits:<\/strong> Biscuit loves long walks/);
  });

  it('reads every preference stored as a single string as a list of one for the AI', async () => {
    storedPreferences = { age_preferences: 'adult', size_preferences: 'large', temperament_traits: 'quiet', include_breeds: 'Labrador Retriever', energy_level: ['low'] };
    aiAnswers();

    const { body } = await run();

    expect(body).toMatchObject({ sent: 1, errors: 0 });
    expect(statedPreferences()).toEqual(expect.arrayContaining(['adult', 'large', 'quiet', 'low']));
    // Not spread into letters.
    for (const item of statedPreferences()) expect(item.length).toBeGreaterThan(1);
    expect(sent().html).toContain('<strong>Energy:</strong> low');
  });

  it('escapes markup in a name, a breed and an AI reason, and in the summary', async () => {
    dogs = [dog(1, 'Bis<b>cuit</b> & "Co"', { breeds: ['Lab<script>alert(1)</script>'] })];
    storedPreferences = { age_preferences: ['adult'], energy_level: '<i>low</i>', zip_codes: ['11211<u>'] };
    ai.runTextResponse.mockResolvedValue(JSON.stringify({ text: 'A calm adult <img src=x onerror=alert(1)> who suits you.', cited: ['adult'] }));

    const { body } = await run();

    expect(body).toMatchObject({ sent: 1, errors: 0 });
    const { html } = sent();
    expect(html).not.toMatch(/<script>|<b>cuit|<img src=x|<i>low|11211<u>/);
    expect(html).toContain('Bis&lt;b&gt;cuit&lt;/b&gt; &amp; &quot;Co&quot;');
    expect(html).toContain('Lab&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).toContain('<strong>Energy:</strong> &lt;i&gt;low&lt;/i&gt;');
    expect(html).toContain('11211&lt;u&gt;');
  });

  it.each([
    ['a javascript: address', 'javascript:alert(1)'],
    ['a data: address', 'data:text/html,<script>alert(1)</script>'],
    ['text that is not an address', 'not a url" onclick="alert(1)'],
  ])('does not put %s into a link or an image', async (_name, address) => {
    dogs = [dog(1, 'Biscuit', { url: address, photos: [address] })];
    aiAnswers();

    const { body } = await run();

    expect(body).toMatchObject({ sent: 1, errors: 0 });
    const { html } = sent();
    expect(html).not.toMatch(/javascript:|data:text|onclick=/);
    expect(html).not.toContain('<img src');
    // The button falls back to the subscriber's matches on the site.
    expect(html).toContain('See your matches on DogYenta');
  });

  it('keeps an ordinary photo and listing link, with the address escaped', async () => {
    dogs = [dog(1, 'Biscuit', { url: 'https://shelter.example.org/dogs/1?a=1&b=2', photos: ['https://cdn.example.org/p.jpg?w=1&h=2'] })];
    aiAnswers();

    await run();

    const { html } = sent();
    expect(html).toContain('<img src="https://cdn.example.org/p.jpg?w=1&amp;h=2"');
    expect(html).toMatch(/href="https:\/\/shelter\.example\.org\/dogs\/1\?a=1&amp;b=2&amp;utm_source=email/);
    expect(html).toContain("View Biscuit's Profile");
  });

  it.each([
    ['a single string', { age_preferences: 'adult', size_preferences: 'large', temperament_traits: 'quiet', include_breeds: 'Labrador Retriever', exclude_breeds: 'Husky', energy_level: 'low', zip_codes: '11211' }],
    ['a list', { age_preferences: ['adult'], size_preferences: ['large'], temperament_traits: ['quiet'], include_breeds: ['Labrador Retriever'], exclude_breeds: ['Husky'], energy_level: ['low'], zip_codes: ['11211'] }],
  ])('hands the AI step the same preferences whether each is stored as %s', async (_name, stored) => {
    storedPreferences = stored;
    aiAnswers();

    const { body } = await run();

    expect(body).toMatchObject({ sent: 1, errors: 0 });
    expect(handedToAi.calls.at(-1)).toMatchObject({
      zipCodes: ['11211'], age: ['adult'], size: ['large'], energy: 'low', temperament: ['quiet'],
      breedsInclude: ['Labrador Retriever'], breedsExclude: ['Husky'],
    });
  });

  it.each([
    ['a number', 7],
    ['an object', { breed: 'Husky' }],
    ['null', null],
  ])('hands the AI step empty lists when a preference is stored as %s', async (_name, value) => {
    storedPreferences = { age_preferences: value, size_preferences: value, temperament_traits: value, include_breeds: value, exclude_breeds: value, energy_level: value };
    aiAnswers();

    const { body } = await run();

    expect(body).toMatchObject({ sent: 1, errors: 0 });
    expect(handedToAi.calls.at(-1)).toMatchObject({ age: [], size: [], temperament: [], breedsInclude: [], breedsExclude: [] });
    expect(handedToAi.calls.at(-1).energy).toBeUndefined();
  });
});
