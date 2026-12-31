import type { ConnectionOptions } from 'tls';

/**
 * TLS settings for the Postgres pool.
 *
 * Certificate verification is always on for remote databases. The previous
 * code set NODE_TLS_REJECT_UNAUTHORIZED=0, which disabled verification for
 * every outbound HTTPS request made by the process, not only for Postgres.
 *
 * `pg` lets ssl parameters in the connection string (sslmode, sslrootcert...)
 * override the `ssl` option passed to the Pool, so they are stripped from the
 * string here and the result is the single source of truth.
 */

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
const SSL_PARAMS = ['sslmode', 'ssl', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat'];

export interface DbConnectionConfig {
  connectionString: string;
  ssl: ConnectionOptions | undefined;
  hostname: string;
}

/**
 * Normalize a PEM certificate supplied through an environment variable, where
 * newlines are often stored as the two characters "\n".
 */
export function normalizePem(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const pem = value.replace(/\\n/g, '\n').trim();
  return pem.includes('-----BEGIN CERTIFICATE-----') ? pem : undefined;
}

export function buildDbConnectionConfig(
  rawConnectionString: string,
  env: { DATABASE_CA_CERT?: string } = {}
): DbConnectionConfig {
  const url = new URL(rawConnectionString);
  const hostname = url.hostname;
  const sslDisabledExplicitly = url.searchParams.get('sslmode') === 'disable';

  for (const param of SSL_PARAMS) {
    url.searchParams.delete(param);
  }
  const connectionString = url.toString();

  // A local development database (docker-compose) does not speak TLS.
  if (LOCAL_HOSTS.has(hostname)) {
    return { connectionString, ssl: undefined, hostname };
  }
  if (sslDisabledExplicitly) {
    throw new Error('sslmode=disable is not allowed for a remote database');
  }

  const ca = normalizePem(env.DATABASE_CA_CERT);
  return {
    connectionString,
    // rejectUnauthorized: true verifies both the certificate chain and the hostname.
    // With no `ca`, Node's built-in public roots are used.
    ssl: ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true },
    hostname,
  };
}
