/**
 * Helpers for writing errors to the server logs without personal data.
 *
 * Error objects from Resend and Postgres can carry the recipient's address (in
 * the message, or in a "failing row" detail). Logs must never contain it, so
 * only fields known to be safe are logged, and any address inside a message is
 * replaced before it is written.
 */

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

export function redactEmails(text: string): string {
  return text.replace(EMAIL_PATTERN, '[email]');
}

export interface LogSafeError {
  name?: string;
  code?: string;
  statusCode?: number;
  message: string;
}

/**
 * Reduce an unknown error to its name, code, status and a redacted message.
 * Everything else on the object (details, hints, request payloads, stacks) is
 * dropped because it is not known to be free of addresses.
 */
export function describeErrorForLog(error: unknown): LogSafeError {
  if (error === null || error === undefined) {
    return { message: 'Unknown error' };
  }
  if (typeof error === 'string') {
    return { message: redactEmails(error) };
  }
  if (typeof error !== 'object') {
    return { message: redactEmails(String(error)) };
  }
  const e = error as Record<string, unknown>;
  const safe: LogSafeError = {
    message: typeof e.message === 'string' && e.message ? redactEmails(e.message) : 'Unknown error',
  };
  if (typeof e.name === 'string' && e.name) safe.name = redactEmails(e.name);
  if (typeof e.code === 'string' && e.code) safe.code = redactEmails(e.code);
  if (typeof e.statusCode === 'number') safe.statusCode = e.statusCode;
  return safe;
}
