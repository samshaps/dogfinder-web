/**
 * Rules that stop one alert being delivered twice.
 *
 * Two mechanisms, for two different windows:
 *
 *  1. An idempotency key on the Resend call. Resend keeps a key for 24 hours and
 *     will not deliver a second email under the same key. This covers a retry of
 *     a request Resend accepted but that timed out on our side, a cron event
 *     delivered twice, and a manual re-run on the same day.
 *  2. A claim written to alert_settings before the send (see the cron route).
 *     The key changes with the date and Resend's window is only 24 hours, so the
 *     key alone cannot stop the same dogs going out again on the next day's run.
 *
 * Kept free of I/O so it can be tested directly.
 */

const ALERT_TIME_ZONE = 'America/New_York';

/** Calendar date in US Eastern time as YYYY-MM-DD: the day the reader sees the email. */
export function easternDate(now: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ALERT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * One alert per user per Eastern calendar day. There is no legitimate second
 * alert on the same day (the cron skips a user already sent to today), so user
 * and date are enough. Contains the user id, never an address.
 */
export function alertIdempotencyKey(userId: string, now: Date): string {
  return `dog-alert/${userId}/${easternDate(now)}`;
}

/** Resend: the key was already used in the last 24 hours with different content. */
export const DUPLICATE_SEND_CODE = 'invalid_idempotent_request';
/** Resend: another request with the same key is still in progress. Safe to retry. */
export const CONCURRENT_SEND_CODE = 'concurrent_idempotent_requests';

export function isIdempotencyConflict(code: string | undefined): boolean {
  return code === DUPLICATE_SEND_CODE || code === CONCURRENT_SEND_CODE;
}

/**
 * Whether the cron should start another user. Stopping early and reporting the
 * rest beats being cut off by the platform mid-send with nothing logged.
 */
export function hasTimeForAnotherUser(startedAtMs: number, nowMs: number, maxDurationSeconds: number, reserveSeconds: number): boolean {
  return nowMs - startedAtMs < (maxDurationSeconds - reserveSeconds) * 1000;
}
