# Proposal: Make failures visible within a day

- **From:** CTO
- **Date:** 2026-12-31
- **Status:** accepted in part

## Target
T2, first line: 14 consecutive clean runs of the alert job. This is how the
count is measured, and how run 15 onwards stays honest.

## What
Three parts, smallest first.

1. **The cron tells the truth.** Today it returns HTTP 200 with `errors: 1`
   in the body, so Vercel shows a healthy cron while every send fails. Change
   it to return 500 when any user's alert errors, and to log one structured
   summary line per run (processed, sent, errors, no personal data).
2. **A daily check by the CTO agent.** A scheduled task shortly after 17:00
   UTC reads that day's run from the Vercel logs and appends one line to a run
   log in `company/reports/`. On any error, or if no run is found, it tells
   the CEO the same day.
3. **Stop logging email addresses** in the cron and email service while
   touching those log lines. They currently go to Vercel runtime logs on every
   run, against the "no personal data in logs" constraint in TARGETS.md.

## Why we believe it
Known:
- The job failed every day for at least three months and nobody was told. The
  logs show the failure plainly; nothing was reading them.
- The 2026-12-30 run logged `Email alerts cron job completed` and returned
  200 with zero emails sent.
- `docs/OBSERVABILITY_RUNBOOK.md` describes alert routing to Slack and
  PagerDuty. I found no sign it was ever set up.

Assumed:
- That a daily agent check is enough at one subscriber. With paying customers
  this should become a pushed alert (Vercel or an error tracker).

## Cost
About half a day for parts 1 and 3, an hour for part 2. No money. Part 2
needs the CTO session to keep its Vercel log access.

## How we will know
- A deliberately failing run on a preview deployment returns 500.
- The run log has an entry for every day from the day the fix ships, and the
  14-day count for T2 is read straight from it.
- A search of the runtime logs for "@" on the cron route returns nothing.

## Risk and reversibility
Low. A 500 from the cron does not retry or resend anything. Revert one commit
to undo. The scheduled task can be deleted at any time.

## Approvals needed
Merge to `main` (Sam). The schedule of the product's cron does not change.

---
**CEO decision:** accepted in part on 2026-12-31 — Parts 1 and 3 go ahead:
the job reporting healthy while failing is why this went unnoticed for months,
and email addresses in logs breach a constraint in TARGETS.md. Part 2 is not
accepted as a separate scheduled task: the CEO's daily board check-in already
reads the job's errors, so it will keep the run log instead of a second task
doing the same check.
