import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { parse } from 'pg-connection-string';
import { buildDbConnectionConfig, normalizePem } from '@/lib/db-ssl';

const POOLER = 'postgresql://app.ref:s3cr%40t@aws-1-us-east-1.pooler.supabase.com:6543/postgres';
const PEM = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----';

describe('database TLS configuration', () => {
  it('verifies certificates for a remote database', () => {
    const { ssl } = buildDbConnectionConfig(POOLER);
    expect(ssl).toEqual({ rejectUnauthorized: true });
  });

  it('never sets hostname-check or verification overrides', () => {
    const { ssl } = buildDbConnectionConfig(`${POOLER}?sslmode=no-verify`);
    expect(ssl?.rejectUnauthorized).toBe(true);
    expect(ssl).not.toHaveProperty('checkServerIdentity');
  });

  it.each(['sslmode=require', 'sslmode=no-verify', 'sslmode=prefer', 'ssl=true', 'uselibpqcompat=true&sslmode=require'])(
    'strips "%s" so the connection string cannot weaken the pool ssl option',
    (params) => {
      const { connectionString } = buildDbConnectionConfig(`${POOLER}?${params}&application_name=dogyenta`);
      expect(connectionString).not.toMatch(/ssl/i);
      expect(connectionString).toContain('application_name=dogyenta');
      // What pg itself would derive from the cleaned string: no ssl override at all.
      expect(parse(connectionString).ssl).toBeUndefined();
    }
  );

  it('keeps credentials, host, port and database intact', () => {
    const parsed = parse(buildDbConnectionConfig(`${POOLER}?sslmode=require`).connectionString);
    expect(parsed).toMatchObject({
      user: 'app.ref',
      password: 's3cr@t',
      host: 'aws-1-us-east-1.pooler.supabase.com',
      port: '6543',
      database: 'postgres',
    });
  });

  it('uses a CA certificate from DATABASE_CA_CERT when provided, still verifying', () => {
    const { ssl } = buildDbConnectionConfig(POOLER, { DATABASE_CA_CERT: PEM.replace(/\n/g, '\\n') });
    expect(ssl).toEqual({ rejectUnauthorized: true, ca: PEM });
  });

  it('ignores a DATABASE_CA_CERT value that is not a PEM certificate', () => {
    expect(normalizePem('not a cert')).toBeUndefined();
    expect(buildDbConnectionConfig(POOLER, { DATABASE_CA_CERT: 'not a cert' }).ssl).toEqual({ rejectUnauthorized: true });
  });

  it('turns TLS off only for a local development database', () => {
    expect(buildDbConnectionConfig('postgresql://dogfinder:dev@localhost:5433/dogfinder_dev').ssl).toBeUndefined();
    expect(buildDbConnectionConfig('postgresql://dogfinder:dev@127.0.0.1:5433/dogfinder_dev').ssl).toBeUndefined();
  });

  it('refuses sslmode=disable for a remote database', () => {
    expect(() => buildDbConnectionConfig(`${POOLER}?sslmode=disable`)).toThrow(/not allowed/);
  });

  it('lib/db.ts no longer disables TLS verification', () => {
    const source = readFileSync(join(__dirname, '..', 'lib', 'db.ts'), 'utf8');
    expect(source).not.toContain('NODE_TLS_REJECT_UNAUTHORIZED');
    expect(source).not.toMatch(/rejectUnauthorized:\s*false/);
    expect(source).not.toContain('checkServerIdentity');
  });
});
