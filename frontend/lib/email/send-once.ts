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

/** Whether two moments fall on the same US Eastern calendar day. */
export function isSameEasternDay(a: Date, b: Date): boolean {
  return easternDate(a) === easternDate(b);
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

/**
 * What the Resend SDK returns, instead of throwing, when the request never got
 * an answer (network failure). Whether Resend received it is unknown, so it is
 * retried under the same key.
 */
export const NETWORK_FAILURE_CODE = 'application_error';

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

/** How far back a claim with no matching send is still reported. */
const CLAIM_CHECK_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
/**
 * A send is logged a little after its claim is written, and two overlapping
 * runs can claim seconds apart. Longer than one run can last.
 */
const CLAIM_CHECK_TOLERANCE_MS = 15 * 60 * 1000;

/**
 * True when alert_settings says an alert went out (the claim) but email_events
 * has no `alert_sent` row for it. That is what is left behind when the function
 * dies between the claim and the send, or when a failed send could not be
 * undone: dogs recorded as sent that were never emailed.
 *
 * Only claims from the last three days are reported, so one incident shows up
 * on the next few runs and then stops, and so that state from before
 * email_events was being written does not raise it forever.
 */
export function claimedButNeverSent(
  lastSentAtUtc: string | null | undefined,
  latestAlertSentAt: string | null | undefined,
  now: Date
): boolean {
  if (!lastSentAtUtc) return false;
  const claimedAt = new Date(lastSentAtUtc).getTime();
  if (Number.isNaN(claimedAt)) return false;
  if (now.getTime() - claimedAt > CLAIM_CHECK_WINDOW_MS) return false;
  if (!latestAlertSentAt) return true;
  const sentAt = new Date(latestAlertSentAt).getTime();
  if (Number.isNaN(sentAt)) return true;
  return sentAt < claimedAt - CLAIM_CHECK_TOLERANCE_MS;
}
