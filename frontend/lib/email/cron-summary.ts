/**
 * Outcome of one run of the email alerts cron, as counts only.
 * Contains no personal data, so it is safe to log.
 */
export interface CronRunSummary {
  job: 'email-alerts';
  ok: boolean;
  processed: number;
  sent: number;
  errors: number;
  /** Number of users per outcome, e.g. { sent: 3, no_new_matches: 5, error: 1 } */
  statuses: Record<string, number>;
}

export function summarizeCronRun(run: {
  processed: number;
  sent: number;
  errors: number;
  results: Array<{ status: string }>;
}): CronRunSummary {
  const statuses: Record<string, number> = {};
  for (const result of run.results) {
    statuses[result.status] = (statuses[result.status] || 0) + 1;
  }
  return {
    job: 'email-alerts',
    ok: run.errors === 0,
    processed: run.processed,
    sent: run.sent,
    errors: run.errors,
    statuses,
  };
}
