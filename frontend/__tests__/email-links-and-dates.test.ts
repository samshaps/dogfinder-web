/**
 * What the alert email must not say or link to:
 *  - no "Posted ..." time, because the provider fills in the request time when
 *    the shelter gave no date;
 *  - no link to /results without the subscriber's search, because the page
 *    then shows dogs from anywhere;
 *  - no image whose address does not load.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmailTemplateData } from '@/lib/email/types';
import { buildResultsPath, toEmailSearch } from '@/lib/email/results-link';

const resendSendMock = vi.fn();
vi.mock('resend', () => ({
  Resend: vi.fn().mockImplementation(() => ({ emails: { send: resendSendMock } })),
}));
const client = { from: vi.fn(() => ({ insert: vi.fn().mockResolvedValue({ error: null }) })) };
vi.mock('@/lib/supabase', () => ({ getSupabaseClient: () => client }));
vi.mock('@/lib/supabase-auth', () => ({ getSupabaseClient: () => client, getUserPreferences: vi.fn() }));

const USER_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const SEARCH = { zip: '11211', radius: 25, age: ['young', 'adult'], size: ['small'], includeBreeds: ['Poodle (Miniature)', 'Labrador Retriever'] };

function match(overrides: Record<string, unknown> = {}) {
  return {
    id: '12345',
    name: 'Biscuit',
    breeds: ['Labrador Retriever'],
    age: 'adult',
    size: 'large',
    energy: 'medium',
    temperament: ['friendly'],
    location: { city: 'Brooklyn', state: 'NY', distanceMi: 4.2 },
    photos: ['https://cdn.example.org/biscuit.jpg'],
    reasons: { primary150: 'A good fit.' },
    shelter: { name: 'Happy Tails Rescue', phone: '555-0100' },
    url: 'https://happytails.example.org/dogs/biscuit',
    ...overrides,
  } as any;
}

function templateData(matches: any[], search: unknown = SEARCH): EmailTemplateData {
  return {
    user: { id: USER_ID, name: 'Test Adopter', email: 'adopter@example.com' },
    preferences: { zipCodes: ['11211'], radiusMi: 25, frequency: 'daily', ...(search ? { search } : {}) } as any,
    matches,
    unsubscribeUrl: 'https://dogyenta.com/unsubscribe?token=abc',
    dashboardUrl: 'https://dogyenta.com/profile',
    totalMatches: matches.length,
    generatedAt: new Date().toISOString(),
  };
}

/** Every link in the email that points at the results page, from both parts. */
function resultsLinks(sent: { html: string; text: string }): URL[] {
  const found = [...sent.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))
    .concat([...sent.text.matchAll(/https?:\/\/\S+/g)].map((m) => m[0]));
  return found.filter((href) => { try { return new URL(href).pathname === '/results'; } catch { return false; } })
    .map((href) => new URL(href));
}

describe('alert email: dates, links and images', () => {
  let sendDogMatchAlert: typeof import('@/lib/email/service')['sendDogMatchAlert'];
  const render = async (data: EmailTemplateData) => {
    const result = await sendDogMatchAlert(data);
    expect(result.success).toBe(true);
    return resendSendMock.mock.calls.at(-1)![0] as { html: string; text: string };
  };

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
    resendSendMock.mockReset().mockResolvedValue({ data: { id: 'msg_123' }, error: null });
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  describe('posted time', () => {
    it.each([
      ['the request time, as the provider fills in', new Date().toISOString()],
      ['an old date', '2020-01-01T00:00:00.000Z'],
      ['no date', undefined],
    ])('prints no posted time for %s', async (_name, publishedAt) => {
      const sent = await render(templateData([match({ publishedAt }), match({ id: '2', name: 'Mochi', url: null, publishedAt })]));

      for (const part of [sent.html, sent.text]) {
        expect(part).not.toMatch(/Posted/i);
        expect(part).not.toMatch(/just now|hours? ago|days? ago/i);
      }
    });

    it('still prints the distance, with no stray separator', async () => {
      const sent = await render(templateData([match()]));

      expect(sent.html).toContain('(4 mi)');
      expect(sent.text).toContain('(4 mi)');
      expect(sent.text).not.toMatch(/^\s*·/m);
      expect(sent.html).not.toMatch(/\(4 mi\)\s*·\s*<\/span>/);
    });
  });

  describe('links to the results page', () => {
    it('carries the subscriber search on all three, in the form the results page reads', async () => {
      const sent = await render(templateData([match(), match({ id: '2', name: 'Mochi', url: null })]));
      const links = resultsLinks(sent);

      // dead-link card (HTML and text), the top button, and "All matches" in the text part
      expect([...new Set(links.map((l) => l.searchParams.get('utm_content')))].sort()).toEqual(
        ['card_2', 'dashboard_cta_top', 'dashboard_text']
      );
      // Both the HTML and the text part link the dead-link card to the results page.
      expect(sent.html).toContain('card_2');
      expect(sent.text).toContain('card_2');
      for (const link of links) {
        expect(link.searchParams.get('zip')).toBe('11211');
        expect(link.searchParams.get('radius')).toBe('25');
        expect(link.searchParams.get('age')?.split(',')).toEqual(['young', 'adult']);
        expect(link.searchParams.get('size')?.split(',')).toEqual(['small']);
        expect(link.searchParams.get('includeBreeds')?.split(',')).toEqual(['Poodle (Miniature)', 'Labrador Retriever']);
        // The page ignores a filter unless its t_ flag is set.
        expect(link.searchParams.get('t_age')).toBe('1');
        expect(link.searchParams.get('t_size')).toBe('1');
        expect(link.searchParams.get('t_breedsInclude')).toBe('1');
        expect(link.searchParams.get('utm_source')).toBe('email');
        expect(link.searchParams.get('utm_medium')).toBe('alert');
        expect(link.searchParams.get('utm_campaign')).toBe('alerts_daily');
      }
    });

    it('puts nothing about the person in those links', async () => {
      const sent = await render(templateData([match({ url: null })]));

      for (const link of resultsLinks(sent)) {
        expect(link.href).not.toContain('adopter');
        expect(link.href).not.toContain(USER_ID);
        expect([...link.searchParams.keys()].sort()).toEqual(
          ['age', 'includeBreeds', 'radius', 'size', 't_age', 't_breedsInclude', 't_size', 'utm_campaign', 'utm_content', 'utm_medium', 'utm_source', 'zip'].sort()
        );
      }
    });

    it('sets no filter flags for filters the subscriber did not choose', async () => {
      const sent = await render(templateData([match({ url: null })], { zip: '11211', radius: 50 }));

      for (const link of resultsLinks(sent)) {
        expect(link.searchParams.get('zip')).toBe('11211');
        for (const key of ['age', 'size', 'includeBreeds', 't_age', 't_size', 't_breedsInclude']) {
          expect(link.searchParams.has(key)).toBe(false);
        }
      }
    });

    it('still sends, with a plain link, when no search was passed', async () => {
      const sent = await render(templateData([match({ url: null })], null));

      const links = resultsLinks(sent);
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) expect(link.searchParams.has('zip')).toBe(false);
    });

    it('escapes awkward values and survives a round trip through the URL', () => {
      const path = buildResultsPath({ zip: '11211', radius: 25, includeBreeds: ['Terrier & Friends', 'St. Bernard / Mix', 'a"b<c>'] });
      const url = new URL(path, 'https://dogyenta.com');

      expect(path).not.toMatch(/["<> ]/);
      expect(url.searchParams.get('includeBreeds')?.split(',')).toEqual(['Terrier & Friends', 'St. Bernard / Mix', 'a"b<c>']);
    });

    it('drops malformed search values instead of passing them on', () => {
      expect(toEmailSearch({ zip: '11211; drop', radius: 'far', age: 'adult', size: [1, '', 'small'], includeBreeds: ['a,b'] }))
        .toEqual({ size: ['small'], includeBreeds: ['a b'] });
      expect(toEmailSearch(null)).toEqual({});
      expect(buildResultsPath({ age: ['adult'] })).toBe('/results');
    });
  });

  describe('unsubscribe', () => {
    it('does not offer one-click unsubscribe, which the unsubscribe page cannot honour', async () => {
      const sent = await render(templateData([match()])) as any;

      const headerNames = Object.keys(sent.headers ?? {}).map((name) => name.toLowerCase());
      expect(headerNames).not.toContain('list-unsubscribe-post');
      expect(JSON.stringify(sent.headers)).not.toMatch(/One-Click/i);
    });

    it('keeps the visible unsubscribe link in the HTML and text parts', async () => {
      const sent = await render(templateData([match()]));

      const links = [...sent.html.matchAll(/<a href="([^"]+)"[^>]*>\s*Unsubscribe/g)].map((m) => m[1]);
      expect(links.length).toBeGreaterThan(0);
      for (const href of links) expect(new URL(href).pathname).toBe('/unsubscribe');
      expect(sent.text).toMatch(/^Unsubscribe: https:\/\/\S+\/unsubscribe\?token=/m);
    });
  });

  describe('dog with no photo', () => {
    it('shows no image rather than a placeholder that does not load', async () => {
      const sent = await render(templateData([match({ photos: [] })]));

      expect(sent.html).not.toContain('placeholder-dog');
      expect(sent.html).not.toMatch(/<img[^>]+alt="Biscuit/);
      expect(sent.html).toContain('Biscuit');
    });

    it('still shows the photo when there is one', async () => {
      const sent = await render(templateData([match()]));

      expect(sent.html).toMatch(/<img src="https:\/\/cdn\.example\.org\/biscuit\.jpg"/);
    });
  });

  describe('addresses from a listing', () => {
    it.each([
      ['javascript:', 'javascript:alert(1)'],
      ['data:', 'data:text/html,hello'],
      ['ftp:', 'ftp://files.example.org/biscuit'],
    ])('does not use a %s address as the listing link', async (_name, url) => {
      const sent = await render(templateData([match({ url })]));

      expect(sent.html).not.toContain(url.split(':')[0] + ':' + url.split(':')[1].slice(0, 5));
      expect(sent.html).toContain('See your matches on DogYenta');
      expect(sent.html).not.toContain("View Biscuit's Profile");
    });

    it.each([
      ['javascript:', 'javascript:alert(1)'],
      ['data:', 'data:image/svg+xml,hello'],
    ])('does not use a %s address as the photo', async (_name, photo) => {
      const sent = await render(templateData([match({ photos: [photo] })]));

      expect(sent.html).not.toContain('<img src');
      expect(sent.html).toContain('Biscuit');
    });

    it('escapes an address before it goes into an attribute', async () => {
      const sent = await render(templateData([match({ url: 'https://happytails.example.org/dogs/1?a=1&b=2', photos: ['https://cdn.example.org/p.jpg?w=1&h=2'] })]));

      expect(sent.html).toContain('<img src="https://cdn.example.org/p.jpg?w=1&amp;h=2"');
      expect(sent.html).toMatch(/href="https:\/\/happytails\.example\.org\/dogs\/1\?a=1&amp;b=2&amp;utm_source=email/);
    });
  });
});
