/**
 * /api/email-alerts must not write addresses to the logs. When the signed-in
 * user had no row in `users`, the route used to fetch ten other users and log
 * their ids and addresses, and logged the session address on any lookup error.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { NextRequest } from 'next/server';

const SESSION_EMAIL = 'adopter@example.com';
const OTHER_EMAIL = 'someone-else@example.org';

vi.mock('next-auth', () => ({
  getServerSession: vi.fn().mockResolvedValue({ user: { email: SESSION_EMAIL } }),
}));
vi.mock('@/lib/email/service', () => ({ sendTestEmail: vi.fn() }));
vi.mock('@/lib/stripe/config', () => ({ getStripeServer: vi.fn() }));
vi.mock('@/lib/stripe/plan-utils', () => ({ getUserPlan: vi.fn().mockResolvedValue({ planType: 'pro' }) }));

const usersListed = vi.fn();
let lookupResult: { data: unknown; error: unknown } = { data: null, error: null };
function usersQuery() {
  const query: any = {
    eq: () => query,
    ilike: () => query,
    maybeSingle: () => Promise.resolve(lookupResult),
    single: () => Promise.resolve(lookupResult),
    limit: (n: number) => {
      usersListed(n);
      return Promise.resolve({ data: [{ id: 'u-2', email: OTHER_EMAIL }], error: null });
    },
  };
  return query;
}
vi.mock('@/lib/supabase-auth', () => ({
  getSupabaseClient: () => ({
    from: (table: string) => {
      if (table === 'users') return { select: () => usersQuery() };
      throw new Error(`Unexpected table ${table}`);
    },
  }),
}));

describe('/api/email-alerts logs', () => {
  let route: typeof import('@/app/api/email-alerts/route');
  const logged: string[] = [];
  const spies: Array<{ mockRestore: () => void }> = [];

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://test.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test_anon_key';
    process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY_TEST = 'pk_test';
    process.env.STRIPE_SECRET_KEY_TEST = 'sk_test';
    process.env.RESEND_API_KEY = 'resend_test_key';
    process.env.EMAIL_TOKEN_SECRET = 'test_email_secret';
    route = await import('@/app/api/email-alerts/route');
  });

  beforeEach(() => {
    logged.length = 0;
    usersListed.mockClear();
    for (const level of ['log', 'warn', 'error', 'info'] as const) {
      spies.push(vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
      }));
    }
  });

  afterEach(() => {
    spies.splice(0).forEach((spy) => spy.mockRestore());
  });

  const requests = {
    GET: () => route.GET(new NextRequest('https://dogyenta.com/api/email-alerts')),
    POST: () => route.POST(new NextRequest('https://dogyenta.com/api/email-alerts', {
      method: 'POST',
      body: JSON.stringify({ enabled: true, cadence: 'daily' }),
    })),
    DELETE: () => route.DELETE(new NextRequest('https://dogyenta.com/api/email-alerts', { method: 'DELETE' })),
  };

  it.each(Object.keys(requests) as Array<keyof typeof requests>)(
    '%s does not list or log other users when the signed-in user has no row',
    async (method) => {
      lookupResult = { data: null, error: null };

      await requests[method]();

      expect(usersListed).not.toHaveBeenCalled();
      expect(logged.join('\n')).not.toContain('@');
    }
  );

  it.each(Object.keys(requests) as Array<keyof typeof requests>)(
    '%s does not log the session address when the lookup errors',
    async (method) => {
      lookupResult = { data: null, error: { code: 'XX000', message: `lookup failed for ${SESSION_EMAIL}` } };

      const response = await requests[method]();

      expect(response.status).toBeGreaterThanOrEqual(400);
      expect(logged.length).toBeGreaterThan(0);
      expect(logged.join('\n')).not.toContain('@');
    }
  );
});
