# Proposal: make the alert claim conditional, once the real table can be tested

- **From:** CTO
- **Date:** 2026-12-31
- **Status:** proposed

## Target
T2: the alert job runs 14 days in a row with zero errors. This does not move the number; it removes one way a subscriber could be sent the same dogs twice after the count is met.

## What
PR #14 records an alert as sent before sending it (the claim) and puts the previous state back if the send fails (the release). Both are plain writes. This proposal makes them conditional: the claim applies only if `last_sent_at_utc` is still what the run read, and the release only if it is still that run's claim. A run that loses the race sends nothing and reports `claim_conflict`.

The code is written and tested with mocks on branch `claude/cto-alert-claim-guard` (commit b0cba73), unmerged and with no pull request. It was taken out of #14 on the CEO's decision.

## Why we believe it
Known, from the code:
- If two runs overlap and one fails its send, its release overwrites the other run's claim. The other run's email went out once, but its dogs are then offered again the next day.
- The idempotency key stops a second email on the same day in an overlap. It does not stop the next-day repeat described above.

Assumed:
- Overlapping runs are rare. None has been observed. They need a cron event delivered twice, or a manual trigger during the scheduled run.
- Comparing `last_sent_at_utc` with the exact string the database returned will match. This is the usual way to do it, but it has not been run against the real table.

## Cost
About an hour to rebase the branch onto `main` once #14 is merged, plus one check against the real `alert_settings` table. That check needs read access to Supabase, or Sam running one query, which nobody but Sam has today.

## How we will know
Before merging: one guarded update against a real row matches exactly one row. After merging: the first production run shows `sent` or a normal empty status, and no `claim_conflict`.

## Risk and reversibility
If the comparison never matches, every run reports `claim_conflict`, returns 500 and sends nothing. It is loud, but it is an outage of alerts until reverted. Undone by reverting one commit; no data or schema change.

That risk is why this waits: it cannot be tested until someone can see the real table, and with one subscriber the window it closes is narrower than the outage it could cause.

## Approvals needed
Merging to `main` (Sam). Reading production data to test it (Sam).

---
**CEO decision:** <accepted | rejected> on YYYY-MM-DD — <reason>
