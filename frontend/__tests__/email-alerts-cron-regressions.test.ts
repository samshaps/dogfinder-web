/**
 * Regression tests for the two failures seen on every run of
 * /api/cron/email-alerts in production:
 *
 *  1. "Failed to insert email event" — Postgres 22P02, an email address written
 *     to email_events.user_id (a UUID column).
 *  2. "Email template validation failed: matches.N.url: Invalid url" — dogs whose
 *     listing link was nulled by URL validation reached the template as '#'.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { EmailTemplateDataSchema, type EmailTemplateData } from '@/lib/email/types';
import { toEmailDogMatch, toListingUrl } from '@/lib/email/alert-matches';

const USER_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const USER_EMAIL = 'adopter@example.com';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const resendSendMock = vi.fn();
vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(() => ({ emails: { send: resendSendMock } })),
}));

// Service-role client: can read users and write email_events.
const emailEventsInsert = vi.fn();
const usersLookup = vi.fn();
const serviceRoleClient = {
  from: vi.fn((table: string) => {
    if (table === 'email_events') return { insert: emailEventsInsert };
    if (table === 'users') {
      return {
        select: () => ({
          eq: () => ({ single: usersLookup, maybeSingle: usersLookup }),
        }),
      };
    }
    throw new Error(`Unexpected table ${table}`);
  }),
};

// Anon client: under RLS it sees no rows in users, as in production.
const anonClient = {
  from: vi.fn((table: string) => {
    if (table === 'users') {
      const noRows = vi.fn().mockResolvedValue({
        data: null,
        error: { code: 'PGRST116', message: 'Cannot coerce the result to a single JSON object' },
      });
      return { select: () => ({ eq: () => ({ single: noRows, maybeSingle: noRows }) }) };
    }
    // Mirrors Postgres: a non-UUID user_id is rejected with 22P02.
    return { insert: emailEventsInsert };
  }),
};

vi.mock('@/lib/supabase', () => ({ getSupabaseClient: () => anonClient }));
const getUserPreferencesMock = vi.fn().mockResolvedValue({ zip_codes: ['94110'], radius: 25 });
vi.mock('@/lib/supabase-auth', () => ({
  getSupabaseClient: () => serviceRoleClient,
  getUserPreferences: getUserPreferencesMock,
}));

/** A dog as returned by /api/dogs. `url` is null when the listing link failed validation. */
function apiDog(overrides: Record<string, unknown> = {}) {
  return {
    id: 12345,
    name: 'Biscuit',
    breeds: ['Labrador Retriever'],
    age: 'Adult',
    size: 'Large',
    tags: ['friendly'],
    city: 'Brooklyn',
    state: 'NY',
    location: { distanceMi: 4.2 },
    photos: ['https://cdn.example.org/biscuit.jpg'],
    shelter: { name: 'Happy Tails Rescue', email: 'adopt@happytails.example.org', phone: '555-0100' },
    url: 'https://happytails.example.org/dogs/biscuit',
    publishedAt: '2026-12-01T12:00:00.000Z',
    ...overrides,
  };
}

function templateData(matches: EmailTemplateData['matches'], user: Partial<EmailTemplateData['user']> = {}): EmailTemplateData {
  return {
    user: { id: USER_ID, name: 'Test Adopter', email: USER_EMAIL, ...user },
    preferences: { zipCodes: ['11211'], radiusMi: 50, frequency: 'daily' },
    matches,
    unsubscribeUrl: 'https://dogyenta.com/unsubscribe?token=abc',
    dashboardUrl: 'https://dogyenta.com/profile',
    totalMatches: matches.length,
    generatedAt: new Date().toISOString(),
  };
}

describe('email alert cron regressions', () => {
  let sendDogMatchAlert: typeof import('@/lib/email/service')['sendDogMatchAlert'];
  let sendTestEmail: typeof import('@/lib/email/service')['sendTestEmail'];

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test_anon_key';
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY_TEST = 'pk_test';
    process.env.STRIPE_SECRET_KEY_TEST = 'sk_test';
    process.env.RESEND_API_KEY = 'resend_test_key';
    process.env.EMAIL_TOKEN_SECRET = 'test_email_secret';
    ({ sendDogMatchAlert, sendTestEmail } = await import('@/lib/email/service'));
  });

  beforeEach(() => {
    resendSendMock.mockReset();
    resendSendMock.mockResolvedValue({ data: { id: 'msg_123' }, error: null });
    usersLookup.mockReset();
    usersLookup.mockResolvedValue({ data: { id: USER_ID }, error: null });
    emailEventsInsert.mockReset();
    emailEventsInsert.mockImplementation(async (row: { user_id: unknown }) => {
      if (row.user_id !== null && !(typeof row.user_id === 'string' && UUID_RE.test(row.user_id))) {
        return { error: { code: '22P02', message: 'invalid input syntax for type uuid' } };
      }
      return { error: null };
    });
  });

  describe('dog listing links (matches.N.url: Invalid url)', () => {
    it('maps a dog whose link failed validation to url: null, never a placeholder', () => {
      expect(toEmailDogMatch(apiDog({ url: null })).url).toBeNull();
      expect(toEmailDogMatch(apiDog({ url: '' })).url).toBeNull();
      expect(toEmailDogMatch(apiDog({ url: undefined })).url).toBeNull();
      expect(toEmailDogMatch(apiDog({ url: '#' })).url).toBeNull();
      expect(toEmailDogMatch(apiDog()).url).toBe('https://happytails.example.org/dogs/biscuit');
    });

    it('only accepts absolute http(s) links', () => {
      expect(toListingUrl('www.example.org/dog')).toBeNull();
      expect(toListingUrl('javascript:alert(1)')).toBeNull();
      expect(toListingUrl(' https://example.org/dog ')).toBe('https://example.org/dog');
    });

    it('produces template data that validates when some dogs have no link', () => {
      const matches = [apiDog(), apiDog({ id: 2, url: null }), apiDog({ id: 3 }), apiDog({ id: 4, url: null })]
        .map((dog) => toEmailDogMatch(dog, 'A good fit.'));
      const result = EmailTemplateDataSchema.safeParse(templateData(matches));
      expect(result.success).toBe(true);
    });

    it('still rejects a link that is present but not a URL', () => {
      const match = { ...toEmailDogMatch(apiDog()), url: '#' };
      const result = EmailTemplateDataSchema.safeParse(templateData([match]));
      expect(result.success).toBe(false);
    });

    it('drops malformed photo and shelter email values instead of failing the email', () => {
      const match = toEmailDogMatch(apiDog({
        photos: ['https://cdn.example.org/a.jpg', 'not-a-url', null],
        shelter: { name: 'Happy Tails Rescue', email: 'not an email' },
      }));
      expect(match.photos).toEqual(['https://cdn.example.org/a.jpg']);
      expect(match.shelter.email).toBeUndefined();
      expect(EmailTemplateDataSchema.safeParse(templateData([match])).success).toBe(true);
    });

    it('sends the alert when a dog has no link, with shelter contact in place of the listing button', async () => {
      const matches = [apiDog(), apiDog({ id: 2, name: 'Mochi', url: null })]
        .map((dog) => toEmailDogMatch(dog, 'A good fit.'));

      const result = await sendDogMatchAlert(templateData(matches));

      expect(result).toEqual({ success: true, messageId: 'msg_123' });
      expect(resendSendMock).toHaveBeenCalledTimes(1);
      const sent = resendSendMock.mock.calls[0][0];
      expect(sent.html).toContain('happytails.example.org/dogs/biscuit');
      expect(sent.html).toContain("View Biscuit's Profile");
      expect(sent.html).not.toContain("View Mochi's Profile");
      expect(sent.html).toContain('Listing link unavailable. Contact Happy Tails Rescue directly: 555-0100');
      expect(sent.text).toContain('Listing link unavailable. Contact Happy Tails Rescue directly: 555-0100');
      expect(sent.html).not.toContain('href="#"');
    });
  });

  describe('email event logging (22P02 invalid input syntax for type uuid)', () => {
    it('writes the user UUID, not the email address, to email_events.user_id', async () => {
      await sendDogMatchAlert(templateData([toEmailDogMatch(apiDog())]));

      expect(emailEventsInsert).toHaveBeenCalledTimes(1);
      const row = emailEventsInsert.mock.calls[0][0];
      expect(row.user_id).toBe(USER_ID);
      expect(row.event_type).toBe('alert_sent');
      expect(JSON.stringify(row)).not.toContain(USER_EMAIL);
      // No user lookup needed when the caller supplies the id.
      expect(usersLookup).not.toHaveBeenCalled();
    });

    it('resolves the UUID from the email with the service-role client when no id is passed', async () => {
      await sendDogMatchAlert(templateData([toEmailDogMatch(apiDog())], { id: undefined }));

      expect(usersLookup).toHaveBeenCalledTimes(1);
      expect(anonClient.from).not.toHaveBeenCalled();
      expect(emailEventsInsert.mock.calls[0][0].user_id).toBe(USER_ID);
    });

    it('stores NULL, never the email address, when the user cannot be resolved', async () => {
      usersLookup.mockResolvedValue({ data: null, error: null });
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

      const result = await sendDogMatchAlert(templateData([toEmailDogMatch(apiDog())], { id: undefined }));

      expect(result.success).toBe(true);
      expect(emailEventsInsert.mock.calls[0][0].user_id).toBeNull();
      expect(errorSpy).not.toHaveBeenCalledWith('❌ Failed to insert email event:', expect.anything());
      errorSpy.mockRestore();
    });

    it('logs a failed alert against the user UUID as well', async () => {
      resendSendMock.mockResolvedValue({ data: null, error: { message: 'Resend rejected the request' } });

      const result = await sendDogMatchAlert(templateData([toEmailDogMatch(apiDog())]));

      expect(result.success).toBe(false);
      const row = emailEventsInsert.mock.calls[0][0];
      expect(row.user_id).toBe(USER_ID);
      expect(row.event_type).toBe('alert_failed');
    });
  });

  describe('dead-link card wording', () => {
    it.each(['Unknown Shelter', 'Local Shelter', '  unknown shelter ', 'Local rescue', '', undefined])(
      'refuses to send an email that holds a dog with no organisation name (%s)',
      async (placeholderName) => {
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const named = toEmailDogMatch(apiDog());
        const nameless = toEmailDogMatch(apiDog({ id: 2, name: 'Rex', shelter: { name: placeholderName, phone: '555-0100' } }));
        expect(nameless.shelter.name).toBe('');

        const result = await sendDogMatchAlert(templateData([named, nameless]));

        expect(result.success).toBe(false);
        expect(resendSendMock).not.toHaveBeenCalled();
        errorSpy.mockRestore();
      }
    );

    it('still shows a real shelter name on the From line', async () => {
      const match = toEmailDogMatch(apiDog({ shelter: { name: 'Happy Tails Rescue' } }));

      await sendDogMatchAlert(templateData([match]));

      const sent = resendSendMock.mock.calls[0][0];
      expect(sent.html).toContain('From: Happy Tails Rescue');
      expect(sent.text).toContain('From: Happy Tails Rescue');
    });

    it('links the organisation\'s name to its own website, in the HTML and in the text', async () => {
      const match = toEmailDogMatch(apiDog({ shelter: { name: 'Happy Tails & Friends', url: 'https://happytails.example.org/?a=1&b=2' } }));
      expect(match.shelter.url).toBe('https://happytails.example.org/?a=1&b=2');

      await sendDogMatchAlert(templateData([match]));

      const sent = resendSendMock.mock.calls[0][0];
      expect(sent.html).toMatch(/From: <a href="https:\/\/happytails\.example\.org\/\?a=1&amp;b=2"[^>]*>Happy Tails &amp; Friends<\/a>/);
      expect(sent.text).toContain('From: Happy Tails & Friends (https://happytails.example.org/?a=1&b=2)');
    });

    it.each([undefined, '', 'happytails.example.org', 'javascript:alert(1)', 'data:text/html,x'])(
      'prints the name without a link when the website is %s',
      async (url) => {
        const match = toEmailDogMatch(apiDog({ shelter: { name: 'Happy Tails Rescue', url } }));
        expect(match.shelter.url).toBeUndefined();

        await sendDogMatchAlert(templateData([match]));

        const sent = resendSendMock.mock.calls[0][0];
        expect(sent.html).toContain('From: Happy Tails Rescue');
        expect(sent.html).not.toMatch(/javascript:|data:text/);
        expect(sent.text).toMatch(/From: Happy Tails Rescue( ·|\n)/);
      }
    );

    it.each(['javascript:alert(1)', 'data:text/html,x', 'ftp://files.example.org/'])(
      'the email itself refuses to link an organisation website of %s, even when handed one',
      async (url) => {
        // Built by hand, not through toEmailDogMatch, so only the template's own check stands in the way.
        const match = { ...toEmailDogMatch(apiDog()), shelter: { name: 'Happy Tails Rescue', url } };

        const result = await sendDogMatchAlert(templateData([match]));
        expect(result.success).toBe(true);
        const { html, text } = resendSendMock.mock.calls[0][0];

        expect(html).toContain('From: Happy Tails Rescue');
        expect(html).not.toContain(url);
        expect(text).not.toContain(url);
      }
    );

    it('keeps an organisation name on one line in the text version', async () => {
      const match = { ...toEmailDogMatch(apiDog()), shelter: { name: 'Happy Tails\r\nSubject: injected\n\nRescue' } };

      await sendDogMatchAlert(templateData([match]));
      const { text, html } = resendSendMock.mock.calls[0][0];

      expect(html).toContain('From: Happy Tails Subject: injected Rescue');
      expect(text).toContain('From: Happy Tails Subject: injected Rescue');
      expect(text).not.toMatch(/Happy Tails\s*\n/);
    });

    it('credits the listings as "Powered by RescueGroups.org", linked, in the footer of both versions', async () => {
      await sendDogMatchAlert(templateData([toEmailDogMatch(apiDog())]));

      const sent = resendSendMock.mock.calls[0][0];
      expect(sent.html).toMatch(/<a href="https:\/\/rescuegroups\.org\/"[^>]*>Powered by RescueGroups\.org<\/a>/);
      expect(sent.text).toContain('Powered by RescueGroups.org: https://rescuegroups.org/');
      expect(sent.html.indexOf('Powered by RescueGroups.org')).toBeGreaterThan(sent.html.indexOf('Unsubscribe here'));
    });

    it('names a real shelter that has no contact details', async () => {
      const match = toEmailDogMatch(apiDog({ name: 'Rex', url: null, shelter: { name: 'Happy Tails Rescue' } }));

      await sendDogMatchAlert(templateData([match]));

      expect(resendSendMock.mock.calls[0][0].text).toContain('Listing link unavailable. Search for Happy Tails Rescue to ask about Rex.');
    });
  });

  describe('test email', () => {
    it('uses stub data only: no user preferences, no listing search, no AI calls', async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      getUserPreferencesMock.mockClear();

      const result = await sendTestEmail('someone-else@example.org', USER_EMAIL);
      vi.unstubAllGlobals();

      expect(result).toEqual({ success: true, messageId: 'msg_123' });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(getUserPreferencesMock).not.toHaveBeenCalled();
      const sent = resendSendMock.mock.calls[0][0];
      expect(sent.to).toEqual(['someone-else@example.org']);
      // The user's saved search (zip 94110) must not appear in an email to another address.
      expect(sent.html).not.toContain('94110');
      expect(sent.text).not.toContain('94110');
      expect(sent.html).toContain('Buddy');
    });

    it('logs the test email event against the user UUID', async () => {
      await sendTestEmail('someone-else@example.org', USER_EMAIL);

      const row = emailEventsInsert.mock.calls[0][0];
      expect(row.event_type).toBe('test_email');
      expect(row.user_id).toBe(USER_ID);
    });
  });
  describe('service logs carry no email addresses', () => {
    const RECIPIENT = 'someone-else@example.org';

    function captureLogs() {
      const lines: string[] = [];
      const record = (...args: unknown[]) => {
        lines.push(args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? `${a.message} ${a.stack}` : JSON.stringify(a))).join(' '));
      };
      const spies = (['log', 'warn', 'error', 'info'] as const).map((level) =>
        vi.spyOn(console, level).mockImplementation(record)
      );
      return { lines, restore: () => spies.forEach((spy) => spy.mockRestore()) };
    }

    function expectNoAddresses(lines: string[]) {
      expect(lines.length).toBeGreaterThan(0);
      const all = lines.join('\n');
      expect(all).not.toContain(USER_EMAIL);
      expect(all).not.toContain(RECIPIENT);
      expect(all).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    }

    // What Resend and Postgres can hand back: the address inside the error itself.
    const resendError = () => ({
      data: null,
      error: { name: 'validation_error', statusCode: 422, message: `Invalid \`to\` field: ${RECIPIENT} and ${USER_EMAIL}` },
    });

    it.each([
      ['succeeds', () => {}],
      ['is rejected by Resend', () => resendSendMock.mockResolvedValue(resendError())],
      ['gets no message id back', () => resendSendMock.mockResolvedValue({ data: { to: USER_EMAIL }, error: null })],
      ['throws', () => resendSendMock.mockRejectedValue(new Error(`socket hang up sending to ${USER_EMAIL}`))],
      ['cannot save its event', () => emailEventsInsert.mockResolvedValue({
        error: { code: '22P02', message: `invalid input syntax for type uuid: "${USER_EMAIL}"`, details: `Failing row contains (${USER_EMAIL})` },
      })],
      ['cannot resolve the user', () => usersLookup.mockResolvedValue({ data: null, error: { message: `no row for ${USER_EMAIL}` } })],
    ])('when an alert %s', async (_label, arrange) => {
      arrange();
      const logs = captureLogs();
      await sendDogMatchAlert(templateData([toEmailDogMatch(apiDog())], { id: undefined }));
      logs.restore();
      expectNoAddresses(logs.lines);
    });

    it.each([
      ['succeeds', () => {}],
      ['is rejected by Resend', () => resendSendMock.mockResolvedValue(resendError())],
      ['throws', () => resendSendMock.mockRejectedValue(new Error(`socket hang up sending to ${RECIPIENT}`))],
    ])('when a test email %s', async (_label, arrange) => {
      arrange();
      const logs = captureLogs();
      await sendTestEmail(RECIPIENT, USER_EMAIL);
      logs.restore();
      expectNoAddresses(logs.lines);
    });
  });
});
