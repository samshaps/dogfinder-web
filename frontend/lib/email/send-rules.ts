/**
 * Rules that decide whether the alert cron should email a user on a given run.
 * Kept free of I/O so they can be tested directly.
 */

export type AlertCadence = 'daily' | 'weekly';

/** The settings screen promises weekly alerts "every Monday at 12pm Eastern". */
const WEEKLY_SEND_DAY = 'Monday';
const ALERT_TIME_ZONE = 'America/New_York';

export function normalizeCadence(value: unknown): AlertCadence {
  return typeof value === 'string' && value.toLowerCase() === 'weekly' ? 'weekly' : 'daily';
}

/** Day of the week in US Eastern time, e.g. "Monday". */
export function easternWeekday(now: Date): string {
  return new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: ALERT_TIME_ZONE }).format(now);
}

/**
 * Daily subscribers are due on every run. Weekly subscribers are due only on
 * the run that falls on Monday in US Eastern time.
 */
export function isDueByCadence(cadence: unknown, now: Date): boolean {
  if (normalizeCadence(cadence) === 'daily') return true;
  return easternWeekday(now) === WEEKLY_SEND_DAY;
}

export type PlanCheck =
  | { allowed: true }
  | { allowed: false; reason: 'not_pro' | 'plan_unknown' };

/**
 * Email alerts are a Pro feature. `plan` is the result of getUserPlan(), which
 * returns null when the lookup itself failed; in that case nothing is sent and
 * the caller reports an error instead of guessing.
 */
export function checkPlanAllowsAlerts(plan: { isPro?: boolean } | null | undefined): PlanCheck {
  if (!plan) return { allowed: false, reason: 'plan_unknown' };
  return plan.isPro === true ? { allowed: true } : { allowed: false, reason: 'not_pro' };
}
