# Promoting staging to main

Written 2026-12-31 by the CTO, updated the same day at 17:40 UTC for the full set now on `staging`. Sam merges to `main`; this is what to check, what to do, and what to watch.

`staging` is at `ebbc837`. It holds PRs #15, #16, #8, #9, #12, #13, #14, #18, #19, #20, #6 with #11, #17, #21 and #22, plus the "sort All Matches by score" change that was already on `staging`. On that commit the test suite passes (508 passed, 1 skipped) and the type-check is clean.

Everything here is from reading the code and running its tests. **None of it has run in production**, and nothing has been run against the real mail service, the real limit store or the real AI provider. Where a step depends on something nobody has verified, it says so.

## What changes for people when this is promoted

- **Alert emails** are sent again. Before, any email containing a dog with a dead listing link was rejected whole, every day.
- Alerts go to **Pro subscribers only**; weekly subscribers get them on **Mondays**; a dog is emailed **once**.
- The email no longer shows a posted time, leaves out a missing photo, and leaves out dogs of breeds the subscriber excluded. Its links to the results page carry the subscriber's search. The "Why <name> fits" box appears only when the AI wrote the reason.
- **The alert settings page** no longer shows four controls that changed nothing.
- **The test email** goes only to the account's own address, three per hour.
- **AI use by visitors is limited**: a per-visitor allowance and a site-wide daily ceiling of 500. Over the limit, a visitor sees the same dogs in the same order with a plain built reason in place of the AI-written one. No error is shown.
- **Internal test routes and pages are removed**, and the two operator routes that remain need a secret.

## Checks before merging

Settings are named here; no values belong in this file. Each is checked in Vercel, project settings, Environment Variables, for the **Production** environment. Only Sam can see them.

| Setting | Used by | If it is missing in production |
| :-- | :-- | :-- |
| `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (both) | The AI limits (#17) | **Every visitor gets the plain built reasons from the moment this deploys**, the guidance warning never appears, and new dogs are not trait-tagged. Each affected request logs one `[ai-budget] ... is not set` error line. Nothing breaks, but the AI part of the product is off. Not verified whether either is set anywhere. |
| `CRON_SECRET` | The alert job | Every run fails with HTTP 500 and "CRON_SECRET not set"; no email is sent. Vercel sends the value of the environment variable with this name on each scheduled call. |
| `ADMIN_SECRET` | The two operator routes (manual trigger, plan sync) | Those two routes answer 401 to everyone. Nothing else is affected. Set it only if Sam wants to use them. |
| `OPENAI_API_KEY` | AI reasons on the site and in the email | The site shows built reasons; the email has no "Why ... fits" box. No error. |
| `RESEND_API_KEY`, `EMAIL_TOKEN_SECRET` | Sending the alert and signing the unsubscribe link | The send fails, so the run reports `error` and sends nothing. From reading the code; not tried. |
| `NEXT_PUBLIC_BASE_URL` | The job's own search call and the links in the email | The job falls back to the deployment's own address, then to `https://dogyenta.com`. Links may point at a deployment address instead of the site. |

`docs/` still mentions `CRON_SECRET_PROD` and `CRON_SECRET_STAGING`. The code reads `CRON_SECRET` only.

Three more things only Sam can check:

1. **Spending cap at the AI provider.** The code's ceiling is 500 AI-spending requests a day across the site; one request can mean up to 3 provider calls for reasons or up to 20 for trait tagging. A cap on the provider account is the backstop.
2. **The one known subscriber's plan row says Pro.** If it does not, every run is clean but sends nothing (`not_pro`).
3. **Vercel Deployment Protection** for previews and staging, raised earlier. It does not block this promotion.

## Order of steps

The whole set is promoted together or not at all. The pieces depend on each other (for example, the fix that makes emails send again must not reach production without the Pro and weekly rules).

1. **Pick the time.** The alert job runs at 17:00 UTC. Merge at least an hour before it, or after it has finished, never around it. A deploy during a run can cut the run off between recording a send and making it.
2. Confirm the settings in the table above.
3. Merge `staging` into `main` **with a merge commit** (not squash, not rebase). `main` has seven documentation commits that `staging` does not; a trial merge has no conflicts.
4. Wait for the production deployment to show Ready, then check `https://dogyenta.com/api/health` returns 200.
5. Open the site, run one search, and open the results. Three top picks should each show a written reason. If all three read like "<Name> matches your ... preferences." or "<Name> is a ...", the AI step is being skipped: look for `[ai-budget]` lines in the logs (next section).
6. Do **not** trigger the alert job by hand to test it. The 17:00 UTC run is the test.

No database migration is involved, and no change to the cron schedule.

## What to watch in the logs after deploying

Vercel runtime logs for production. They are kept for one day on this plan, so look the same day.

| Line starts with | Meaning | Action |
| :-- | :-- | :-- |
| `[ai-budget] UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN is not set` | The limit store is not configured; AI is off for everyone | Set both variables and redeploy. |
| `[ai-budget] Limit store error; AI step skipped: <name>` | The store is set but not answering (wrong address or token, or an outage) | Check the two values. A few of these are harmless; a steady stream means AI is off. |
| `[ai-budget] Site-wide daily ceiling of 500 AI requests reached` | Logged once a day at most. AI is off until the day resets (UTC) | Expected only with real traffic or abuse. If it appears on a quiet day, tell the CTO. |
| `[listing-link] check failed {"host":...,"status":...}` | A dog's listing link did not answer; the email shows shelter contact details for that dog instead | None. This is the measurement for deciding what to do about dead links. |
| `ADMIN_SECRET is not set; operator-only routes are closed` | Someone called an operator route | None unless Sam meant to use it. |

Not every skipped AI step logs an error: a visitor over their own allowance logs an ordinary line ("AI reasons skipped: visitor_limit").

## The first production run

Open the Vercel runtime logs for production, filter to `/api/cron/email-alerts` around 17:00 UTC, and find the line that starts `email-alerts cron summary`. Runtime logs are kept for one day on this plan, so look the same day.

It looks like this (the alert job's own search may also log `[listing-link]` lines before it; those are not errors):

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
| `send_outcome_unknown` | Resend's answer left it unclear whether the email was delivered; the dogs stay recorded as sent | Check Resend's sent list for that user and day. If nothing went out, those dogs were missed. |
| `claimed_never_sent` | An alert was recorded as sent in the last three days but no send was logged for it | An earlier run was killed mid-send, or could not undo a failed send. Repeats for up to three days, then stops. The user is still processed normally. |
| `error_claim_not_released` | The send failed and the saved state could not be put back | Those dogs are recorded as sent and will not be emailed. Tell the CEO; it needs a decision on whether to correct the row by hand, which is a production data change and so Sam's. |
| `not_reached` | The run ran out of time before this user | The next run picks them up. With one subscriber this should never appear. |

A request that ends with no summary line and a timeout or crash in the logs means the function was killed. If that happened after a user's state was saved and before their email was sent, nothing is logged for that user in that run; the next runs report it as `claimed_never_sent`.

### Checking the email itself

When the first alert arrives, in the mail client: no posted time on any dog; no broken image; the buttons open either the shelter's listing or the results page with the subscriber's search filled in; no dog of an excluded breed; a "Why ... fits" box only where the text reads as written for that dog. Sam is the one who can see this email.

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
- The AI limits go with it: visitors' AI use is unbounded again, and the removed internal routes come back.

For those reasons a rollback is for a broken site, not for a bad alert run. If only the alert run is wrong, leave production as it is, read the summary line, and fix forward.

## Not verified

- No end-to-end run of the alert job with this code. That needs the cron secret and sends a real email.
- Any call to the real limit store, AI provider or mail service. Whether the Upstash variables are set in any environment.
- That Vercel's cron view marks an HTTP 500 run as failed.
- Resend's behaviour with the idempotency key is from its documentation, not from a live call. The staging test for it waits on Sam.
- The contents of the production `alert_settings`, `plans` and `preferences` tables, including whether any stored preference is in a form the code does not expect. The code now accepts a list or a single string for each.
- The email in a real mail client, and the changed pages in a browser.
- The request-size limits against live listing data: a listing with more than 6 breeds or 40 tags would be cut to those numbers.
- Known and left as is: the alert job's searches count against the same AI allowance as visitors; trait tagging runs after the response and may be cut short; the email's results-page links use a raw `&`.
