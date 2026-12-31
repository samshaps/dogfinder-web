# Promoting the email alert stack from staging to main

Written 2026-12-31 by the CTO, for whoever promotes PRs #8, #9, #12, #13 and #14. Sam merges to `main`; this is what to do and what to check.

Everything here is from reading the code on the PR branches and the Vercel project settings. None of it has been exercised in production, because the stack has not been merged. Where a step depends on something nobody has verified, it says so.

## Before merging anything to staging

1. The independent review of #14 is back and its findings are closed.
   This runbook describes #14 at commit b0cba73, which includes the fixes for the third review.
2. Someone has accepted the user-visible changes (no CPO exists yet; Sam decides who). The user-visible changes are:
   - dead-link dog cards in alert emails show shelter contact details and a different button (#8);
   - the "From:" line is omitted when a shelter has no real name (#8);
   - the test email goes only to the account's own address, three per hour (#13);
   - weekly subscribers are emailed on Mondays only, and non-Pro users not at all (#12).
3. The one current subscriber's `plans` row says Pro. If it does not, every run after promotion is clean but sends nothing (`not_pro`). Only Sam can check this.

## Merging to staging

Merge commits only, in this order: **#8, #9, #12, #13, #14**. A squash merge conflicts at #9. Each PR after #8 is based on the branch below it, so before merging one, change its base to `staging` (the CTO can do this on request) and check its diff still shows only its own change. Merging it into its original base instead would put it on a feature branch, not on `staging`.

After #14 is in:

- `https://staging.dogyenta.com/api/health` returns 200.
- The Vercel build for `staging` succeeded.
- Do **not** trigger `/api/cron/email-alerts` on staging by hand unless it is known that staging has its own database. Whether staging shares the production database is an open question with Sam. If it does, a manual run there sends a real email and records the dogs as sent.

PR #11 is separate: it goes into #6's branch, and #6 must never merge without it.

## Promoting staging to main

The stack is promoted together or not at all. #8 with #9 must not reach production without #12, or non-Pro users and weekly subscribers get daily email.

1. **Pick the time.** The cron fires at 17:00 UTC. Merge at least an hour before it, or after it has finished, never around it. A deploy during a run can cut the run off between recording a send and making it.
2. Merge `staging` into `main` with a merge commit.
3. Wait for the production deployment to show Ready, then check `https://dogyenta.com/api/health` returns 200.
4. Do not trigger the cron by hand to "test" it. The 17:00 UTC run is the test.

## The first production run

Open the Vercel runtime logs for production, filter to `/api/cron/email-alerts` around 17:00 UTC, and find the line that starts `email-alerts cron summary`. Runtime logs are kept for one day on this plan, so look the same day.

It looks like this:

```
email-alerts cron summary {"job":"email-alerts","ok":true,"processed":1,"sent":1,"errors":0,"statuses":{"sent":1}}
```

The HTTP status of the request is 200 when `ok` is true and 500 when it is false.

### A good run

`ok: true`, `errors: 0`, and `sent` is 1 or more. To be sure the email left: the same log has `Email accepted by Resend: <id>`, and Resend's dashboard shows that id as delivered. Resend's dashboard is Sam's to open.

### A clean run that sent nothing

`ok: true`, `errors: 0`, `sent: 0`. Whether that is fine depends on `statuses`:

| Status | Meaning | Fine? |
| :-- | :-- | :-- |
| `no_new_matches` | Dogs were found, none new since the last alert | Yes. This is "verifiably nothing new to send". |
| `no_matches` | The search returned no dogs at all | Yes once; suspicious if it repeats daily for a user in a populated area. |
| `already_sent_today` | An alert was already recorded on this US Eastern day | Yes, if an earlier run that day sent it. |
| `not_due` | Weekly subscriber, and today is not Monday (US Eastern) | Yes. |
| `paused` | The user paused alerts | Yes. |
| `duplicate_suppressed` | Resend refused the first attempt because an email under the same key went out in the last 24 hours | Yes, if an earlier run that day shows `sent`. Otherwise investigate: nothing was delivered by this run. |
| `not_pro` | The user is not on Pro | **Not for the one known subscriber.** Check their `plans` row. |
| `no_prefs` | The user has alerts on but no saved preferences | No. They can never get an alert until preferences exist. |

There is also a run with **no summary line at all**: when no `alert_settings` row has `enabled = true`, or none of them matches a user, the route returns early with "No users with enabled email alerts" and HTTP 200. With one known subscriber, that means their alert setting is off or their user row is missing. It does not count as a good run.

### A failed run

`ok: false`, HTTP 500. `statuses` says why:

| Status | Meaning | What happens next |
| :-- | :-- | :-- |
| `error` | The plan could not be read, the search failed, or the send failed and the saved state was put back | The dogs are still new; the next run tries again. Read the lines above the summary for the cause. |
| `claim_failed` | The "sent" state could not be saved before sending, so nothing was sent | The next run tries again. If it repeats, the cron cannot write to `alert_settings`. |
| `claim_conflict` | The saved state changed between this run reading it and claiming it | Expected only if two runs overlapped. If it appears on an ordinary run, or every day, the guarded update is not matching: alerts are not going out. Tell the CTO the same day. |
| `send_outcome_unknown` | Resend's answer left it unclear whether the email was delivered; the dogs stay recorded as sent | Check Resend's sent list for that user and day. If nothing went out, those dogs were missed. |
| `claimed_never_sent` | An alert was recorded as sent in the last three days but no send was logged for it | An earlier run was killed mid-send, or could not undo a failed send. Repeats for up to three days, then stops. The user is still processed normally. |
| `error_claim_not_released` | The send failed and the saved state could not be put back | Those dogs are recorded as sent and will not be emailed. Tell the CEO; it needs a decision on whether to correct the row by hand, which is a production data change and so Sam's. |
| `not_reached` | The run ran out of time before this user | The next run picks them up. With one subscriber this should never appear. |

A request that ends with no summary line and a timeout or crash in the logs means the function was killed. If that happened after a user's state was saved and before their email was sent, nothing is logged for that user in that run; the next runs report it as `claimed_never_sent`.

### Privacy check on the first run

Search that run's log lines for `@`. There should be none. Users appear by id only.

## Rolling back

Two ways, both Sam's to do:

- **Fastest:** in Vercel, promote the previous production deployment (Instant Rollback). Code only; nothing in the database changes.
- **Durable:** revert the merge commit on `main` and let it deploy.

What rolling back means for alerts:

- No migration is involved. The stack reads and writes the same two columns (`last_sent_at_utc`, `last_seen_ids`) the old code did, so the old code runs against the data as it is.
- The old code is the code that failed every day: it rejects any email containing a dog with a dead listing link, and reports the run as healthy when it does. So after a rollback, expect alerts to stop again and the cron to show green regardless.
- The old code has no Pro check and ignores the weekly cadence. On a day when every dog has a working link it will send, to anyone with alerts enabled, daily. With one subscriber on a daily cadence that is harmless today; it would not be with more.
- The old code logs email addresses again.

For those reasons a rollback is for a broken site, not for a bad alert run. If only the alert run is wrong, leave production as it is, read the summary line, and fix forward.

## Not verified

- No end-to-end run of the cron with this stack. That needs the cron secret and sends a real email.
- That Vercel's cron view marks an HTTP 500 run as failed.
- Resend's behaviour with the idempotency key is from its documentation, not from a live call.
- The contents of the production `alert_settings`, `plans` and `preferences` tables.
- Whether staging and production share a database.
