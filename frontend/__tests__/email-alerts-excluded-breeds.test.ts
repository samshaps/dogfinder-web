/**
 * Excluded breeds, through the alert job and the real email:
 * a dog of a breed the subscriber excluded is never emailed and never marked
 * as seen, while the email still says what is excluded and its links to the
 * results page carry the exclusion.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { dropExcludedBreeds } from '@/lib/email/excluded-breeds';
import { filterByBreeds } from '@/lib/filtering';
import { normalizeUserPreferences } from '@/lib/normalization';

const USER_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const CRON_SECRET = 'Zq9x-cron-secret-value';

const resendSendMock = vi.fn();
vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(() => ({ emails: { send: resendSendMock } })),
}));
vi.mock('@/lib/tokens', () => ({ signUnsubToken: () => 'signed-token' }));
const getUserPlanMock = vi.fn();
vi.mock('@/lib/stripe/plan-utils', () => ({ getUserPlan: getUserPlanMock }));
// No AI in this test: the reason falls back to built text.
vi.mock('@/lib/openai-client', () => ({
  runTextResponse: vi.fn().mockRejectedValue(new Error('no AI in tests')),
  runResponse: vi.fn().mockRejectedValue(new Error('no AI in tests')),
  runStructuredResponse: vi.fn().mockRejectedValue(new Error('no AI in tests')),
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

const dog = (id: number, name: string, breeds: string[], extra: Record<string, unknown> = {}) => ({
  id, name, breeds, age: 'Adult', size: 'Large', tags: [], photos: [], url: `https://shelter.example.org/dogs/${id}`,
  shelter: { name: 'Happy Tails Rescue' }, location: { distanceMi: 3 }, ...extra,
});
const DOGS = [
  dog(1, 'Biscuit', ['Labrador Retriever']),
  dog(2, 'Tank', ['Husky']),
  dog(3, 'Mochi', ['Beagle']),
  dog(4, 'Juno', ['Siberian Husky', 'Mixed Breed']),
];

function resultsLinks(sent: { html: string; text: string }): URL[] {
  return [...sent.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))
    .concat([...sent.text.matchAll(/https?:\/\/\S+/g)].map((m) => m[0]))
    .filter((href) => { try { return new URL(href).pathname === '/results'; } catch { return false; } })
    .map((href) => new URL(href));
}

describe('alert job: excluded breeds', () => {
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
    storedPreferences = {};
    alertSettingsUpdate.mockReset();
    getUserPlanMock.mockReset().mockResolvedValue({ planType: 'PRO', status: 'active', isPro: true });
    resendSendMock.mockReset().mockResolvedValue({ data: { id: 'msg_1' }, error: null });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ items: DOGS, total: DOGS.length }) }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    // Only the console spies: restoring every mock would also undo the mocked mail client.
    while (spies.length) spies.pop()!.mockRestore();
  });

  it('leaves an excluded-breed dog out of the email, in both parts', async () => {
    storedPreferences = { exclude_breeds: ['Husky'] };

    const { response, body } = await run();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ sent: 1, errors: 0 });
    for (const part of [sent().html, sent().text]) {
      expect(part).toContain('Biscuit');
      expect(part).toContain('Mochi');
      expect(part).not.toContain('Tank');
      expect(part).not.toContain('Juno');
    }
  });

  it('does not mark an excluded dog as seen', async () => {
    storedPreferences = { exclude_breeds: ['Husky'] };

    await run();

    expect(alertSettingsUpdate.mock.calls[0][0].last_seen_ids).toEqual([1, 3]);
  });

  it('still prints the exclusion in the summary, and carries it on every results link', async () => {
    storedPreferences = { exclude_breeds: ['Husky', 'Chow Chow'] };

    await run();

    expect(sent().html).toContain('<strong>Exclude breeds:</strong> Husky, Chow Chow');
    const links = resultsLinks(sent());
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link.searchParams.get('excludeBreeds')?.split(',')).toEqual(['Husky', 'Chow Chow']);
      // The results page ignores excludeBreeds unless this flag is set.
      expect(link.searchParams.get('t_breedsExclude')).toBe('1');
      expect(link.searchParams.get('zip')).toBe('11211');
    }
  });

  it('sends nothing, and records nothing, when every new dog is excluded', async () => {
    storedPreferences = { exclude_breeds: ['Husky', 'Labrador Retriever', 'Beagle'] };

    const { response, body } = await run();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ sent: 0, errors: 0 });
    expect(resendSendMock).not.toHaveBeenCalled();
    expect(alertSettingsUpdate).not.toHaveBeenCalled();
  });

  it.each([
    ['no exclusions saved', {}],
    ['an empty list', { exclude_breeds: [] }],
    ['a null value', { exclude_breeds: null }],
  ])('changes nothing for a subscriber with %s', async (_name, prefs) => {
    storedPreferences = prefs;

    await run();

    for (const name of ['Biscuit', 'Tank', 'Mochi', 'Juno']) expect(sent().html).toContain(name);
    expect(alertSettingsUpdate.mock.calls[0][0].last_seen_ids).toEqual([1, 2, 3, 4]);
    expect(sent().html).not.toContain('Exclude breeds');
    for (const link of resultsLinks(sent())) {
      expect(link.searchParams.has('excludeBreeds')).toBe(false);
      expect(link.searchParams.has('t_breedsExclude')).toBe(false);
    }
  });

  it('treats an exclusion stored as a single string as a list of one', async () => {
    storedPreferences = { exclude_breeds: 'Husky', include_breeds: 'Beagle', age_preferences: 'adult' };

    const { response, body } = await run();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ sent: 1, errors: 0 });
    expect(sent().html).not.toContain('Tank');
    expect(sent().html).not.toContain('Juno');
    expect(sent().html).toContain('<strong>Exclude breeds:</strong> Husky');
    expect(sent().html).toContain('<strong>Include breeds:</strong> Beagle');
    expect(sent().html).toContain('<strong>Ages:</strong> adult');
    for (const link of resultsLinks(sent())) expect(link.searchParams.get('excludeBreeds')).toBe('Husky');
  });

  it('prints a preference with markup in it as text', async () => {
    storedPreferences = { exclude_breeds: ['<b>Husky</b> & friends'] };

    await run();

    expect(sent().html).toContain('<strong>Exclude breeds:</strong> &lt;b&gt;Husky&lt;/b&gt; &amp; friends');
  });

  it('excludes exactly the dogs the site excludes', () => {
    const cases = [['Husky'], ['husky mix'], ['Lab'], ['pit bull'], ['Doodle'], ['Beagle', 'Labrador Retriever']];
    const mixed = [...DOGS, dog(5, 'Rosie', ['Pit Bull Terrier']), dog(6, 'Teddy', ['Goldendoodle']), dog(7, 'Ace', ['Terrier'], { tags: ['husky'] }), dog(8, 'Pip', ['Terrier'], { description: 'Labrador Retriever' })];

    for (const excluded of cases) {
      const effective = normalizeUserPreferences({ zipCodes: [], radiusMi: 50, breedsExclude: excluded } as any);
      // The dog as the results page hands it to the matching step.
      const siteDogs: any[] = mixed.map((d: any) => ({ id: String(d.id), breeds: d.breeds, tags: d.tags, rawDescription: d.description || d.tags.join(', ') }));
      const siteKept = filterByBreeds(siteDogs, effective).map((d: any) => d.id);

      expect(dropExcludedBreeds(mixed, excluded).map((d) => String(d.id))).toEqual(siteKept);
    }
    expect(dropExcludedBreeds(mixed, ['Husky']).map((d) => d.name)).not.toContain('Tank');
  });
});
