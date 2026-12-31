import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getServerSession = vi.fn();
vi.mock('next-auth', () => ({ getServerSession: (...args: unknown[]) => getServerSession(...args) }));

const testConnection = vi.fn();
vi.mock('@/lib/db', () => ({ testConnection: () => testConnection() }));

vi.mock('@/lib/config', () => ({
  appConfig: { publicBaseUrl: 'http://localhost:3000', cronSecretProd: 'cron-secret', cronSecretStaging: 'cron-secret' },
}));

import { requireAdminSecret } from '@/lib/api/admin-auth';
import { POST as triggerCron } from '@/app/api/trigger-cron/route';
import * as triggerCronRoute from '@/app/api/trigger-cron/route';
import { GET as health } from '@/app/api/health/route';

const API_DIR = path.join(__dirname, '..', 'app', 'api');
const ADMIN_SECRET = 'admin-secret-for-tests';

function request(headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost:3000/api/trigger-cron', { method: 'POST', headers });
}

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return routeFiles(full);
    return name === 'route.ts' ? [full] : [];
  });
}

const fetchMock = vi.fn();
const savedEnv = { ...process.env };

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  getServerSession.mockReset().mockResolvedValue(null);
  testConnection.mockReset().mockResolvedValue(true);
  fetchMock.mockReset().mockResolvedValue(new Response(JSON.stringify({ processed: 0, sent: 0, errors: 0, results: [] }), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  process.env.ADMIN_SECRET = ADMIN_SECRET;
});

afterEach(() => {
  process.env = { ...savedEnv };
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('removed routes', () => {
  // A path with no route file is a 404 for every caller, signed in or not.
  it.each([
    'test',
    'test-ai',
    'test-email',
    'test-supabase',
    'debug',
    'debug/resend-test',
    'debug-schema',
    'debug-email-status',
  ])('/api/%s no longer exists', (route) => {
    expect(existsSync(path.join(API_DIR, route))).toBe(false);
  });

  it('leaves no route that is switched on by environment alone', () => {
    const offenders = routeFiles(API_DIR).filter((file) => {
      const source = readFileSync(file, 'utf8');
      return /requireNonProduction|NODE_ENV === 'development'|VERCEL_ENV === 'development'/.test(source);
    });
    expect(offenders.map((file) => path.relative(API_DIR, file))).toEqual([]);
  });

  it('leaves no top-level test or debug folder under app/api', () => {
    expect(readdirSync(API_DIR).filter((name) => /^(test|debug)/.test(name))).toEqual([]);
  });
});

describe('requireAdminSecret', () => {
  it('lets the right secret through', () => {
    expect(requireAdminSecret(request({ authorization: `Bearer ${ADMIN_SECRET}` }))).toBeNull();
  });

  it.each([
    ['no header', {}],
    ['a wrong secret', { authorization: 'Bearer wrong' }],
    ['the secret without the Bearer prefix', { authorization: ADMIN_SECRET }],
    ['a longer value that starts with the secret', { authorization: `Bearer ${ADMIN_SECRET}x` }],
    ['an empty bearer value', { authorization: 'Bearer ' }],
  ])('refuses %s', (_name, headers) => {
    expect(requireAdminSecret(request(headers as Record<string, string>))?.status).toBe(401);
  });

  it.each([
    ['no header', {}],
    ['an empty bearer value', { authorization: 'Bearer ' }],
    ['the word undefined', { authorization: 'Bearer undefined' }],
    ['the cron secret', { authorization: 'Bearer cron-secret' }],
  ])('refuses %s when ADMIN_SECRET is not set, in any environment', (_name, headers) => {
    delete process.env.ADMIN_SECRET;
    process.env.CRON_SECRET_STAGING = 'cron-secret';
    process.env.CRON_SECRET_PROD = 'cron-secret';
    for (const vercelEnv of ['production', 'preview', 'development']) {
      process.env.VERCEL_ENV = vercelEnv;
      expect(requireAdminSecret(request(headers as Record<string, string>))?.status).toBe(401);
    }
  });
});

describe('POST /api/trigger-cron', () => {
  it('refuses an anonymous request and does not call the cron', async () => {
    const response = await triggerCron(request());

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Unauthorized' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a signed-in user who does not have the admin secret', async () => {
    getServerSession.mockResolvedValue({ user: { email: 'someone@example.com' } });

    const response = await triggerCron(request({ cookie: 'next-auth.session-token=abc' }));

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['development', 'preview', 'production'])('refuses an anonymous request when VERCEL_ENV is %s', async (vercelEnv) => {
    process.env.VERCEL_ENV = vercelEnv;
    (process.env as Record<string, string>).NODE_ENV = 'development';

    expect((await triggerCron(request())).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('no longer accepts the cron secret in place of the admin secret', async () => {
    delete process.env.ADMIN_SECRET;
    process.env.CRON_SECRET_STAGING = 'cron-secret';

    expect((await triggerCron(request({ authorization: 'Bearer cron-secret' }))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('runs for the admin secret', async () => {
    const response = await triggerCron(request({ authorization: `Bearer ${ADMIN_SECRET}` }));

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('has no handler other than POST', () => {
    expect(Object.keys(triggerCronRoute)).toEqual(['POST']);
  });
});

describe('GET /api/health', () => {
  it('returns status and nothing else when healthy', async () => {
    const response = await health();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  it('returns status and nothing else when the database is down', async () => {
    testConnection.mockResolvedValue(false);
    const down = await health();
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ status: 'error' });

    testConnection.mockRejectedValue(new Error('connect ECONNREFUSED db.internal:5432'));
    const threw = await health();
    expect(threw.status).toBe(503);
    expect(await threw.json()).toEqual({ status: 'error' });
  });
});
