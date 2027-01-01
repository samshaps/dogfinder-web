# Decision Log

Newest first. One entry per decision. Record rejections as well as approvals,
and always the reason, so a later session can tell a settled question from one
that was never considered.

Format:

```
## YYYY-MM-DD — Short title
- Decided by: Sam | Board | CEO | <role>
- Decision: what was decided
- Why: the reasoning and evidence
- Revisit: when or under what condition, if any
```

---

## 2027-01-01 — First alert email sent on the new code
- Decided by: nothing decided; recorded
- Evidence: production log of the 17:00 UTC run: 1 processed, 1 sent, 0
  errors; the mail service accepted the message. T2's count of clean runs
  starts at 1.
- Found: the AI provider account has no credit, so no AI-written reasons
  were produced, in the email or (by the same cause) on the site. With Sam.

## 2027-01-01 — Listings provider's terms read; attribution and removal built
- Decided by: CEO (work); Sam (the items marked)
- Finding: the CMO read the provider's public API terms (a non-lawyer
  reading, clauses quoted in `reports/2026-12-31-cmo-rescuegroups-terms.md`).
  Pages open to search engines, daily caching, our request volume and a paid
  tier read as allowed. Four requirements were not met: naming each dog's
  organisation with a link, declaring AI use in the key details, being able
  to remove one organisation within a business day, and having a privacy
  policy. These apply to the live product, not only the new pages.
- Decision: built and merged to `staging` (#26, #27, #28, each reviewed; CPO
  accepted): organisation named and linked on every card and email, listings
  with no named organisation no longer shown, the provider credited, and a
  blocklist that removes an organisation on redeploy.
- With Sam: checking and updating the key details, a privacy policy, and
  whether to write to the provider about AI opt-outs, paid alerts and ads.

## 2026-12-31 — Site basics and the first tier of `/adopt` pages merged to `staging`
- Decided by: CEO, under Sam's instruction that the CEO performs `staging` merges
- Decision: merged #24 (robots, sitemap, canonical tags, titles; non-production
  is never indexable) and #25 (hub, city index, 60 breed pages, 84 city
  pages). Each was independently reviewed and changed on the findings; the
  CPO accepted the wording and the CMO checked the content against its
  change list and sources.
- Evidence: 709 tests pass on the combined branch. On `staging`, with real
  listings, breed and city pages show dogs; unknown and held-back addresses
  answer 404; every page is noindex.
- Known limits: one breed page cannot yet narrow its listings; roughly a
  fifth to a quarter of cards have no listing link; the breed search looks at
  one keyword on the primary breed.
- Not for `main` until Sam has confirmed the listings provider's terms allow
  these pages, chosen the site address, and checked the base-address setting
  in production.

## 2026-12-31 — First forecasts are in; the plan does not reach T3 or T4
- Decided by: nothing decided; put to the board
- Finding: the three department forecasts combine to about 525 non-direct
  visits, 120 completed searches, 3 to 4 accounts and no paying strangers in
  the quarter at the expected case. Nothing is measured. See
  `forecasts/2027-Q1-total.md`.
- Options put to Sam: change the plan toward reach and account creation,
  reset the provisional targets, or buy reach with a capped experiment.

## 2026-12-31 — Departments forecast their contribution and are held to it
- Decided by: Sam
- Decision: each department forecasts what it will contribute to the top-line
  numbers for Q1 and is held to it. The CEO set the method in `FORECASTS.md`:
  the CMO forecasts reach, the CPO conversion and retention, the CTO
  availability and delivery dates, and the CEO the total. First forecasts by
  5 January, one revision by 22 January on real data, then fixed; weekly
  forecast against actual; monthly review.
- Why: targets alone say where the company should end up; forecasts say who
  is responsible for which part.
- Limit: no actual figures exist until scorecard access is in place.

## 2026-12-31 — CMO's first proposals
- Decided by: CEO
- Decision: accepted all three, in this order. (1) Search measurement and one
  site address; the host choice and search-console verification go to Sam.
  (2) SEO in two parts: site basics now (robots, sitemap, canonical tags, no
  `/adopt` pages), built by the CTO; then a corrected first tier of `/adopt`
  pages (hub, breed and city pages) once the CMO has rewritten every claim
  the product does not keep and checked the breed data against a named
  source. Breed-by-city pages are held back. (3) Launch post drafts, for Sam
  to use or discard. Nothing is posted by an agent.
- Why: the SEO branch as written makes claims the product does not keep and
  points every address at a host that redirects; shipping it whole would put
  wrong statements in front of searchers. The keyword research has no volume
  or competition data, so it is not a basis for targets or spending.
- Open: the CMO judges T3's 1,000 organic visits a month by 31 March
  unlikely (an estimate). To be reset with Sam from two weeks of real search
  data, not before.

## 2026-12-31 — CMO brought on
- Decided by: Sam
- Decision: the CMO role starts now, ahead of the charter's timing (after T1
  and T2 are on track). First task is research only: a verdict on the
  unshipped SEO work, the live site as a search engine sees it, the next
  channels ranked at zero spend, and what must be measured first.
- Limits: publishes nothing, contacts nobody, spends nothing, changes no
  product code yet.
- Risk accepted: there is still no measurement, so traffic work cannot yet be
  judged. Access for the scorecard remains the blocker for T1.

## 2026-12-31 — `staging` promoted to `main`
- Decided by: Sam ("promote staging to main for me"); carried out by the CEO.
  A one-off instruction, not standing permission to merge to `main`.
- Decision: PR #23 merged `staging` at ebbc837 into `main` as a merge commit
  at about 18:05 UTC, an hour after the day's alert run.
- Evidence: production deployment ready on 0fca5a9; the site and health check
  answer 200; removed routes answer 404; no new errors in the first minutes.
- Before promotion the day's alert run on the old code failed as on previous
  days (1 processed, 0 sent, 1 error).
- Not verified: whether the limit-store variables are set in production (if
  not, visitors see built reasons instead of AI-written ones), and whether
  the alert email sends. The run at 17:00 UTC on 1 January is the test; T2's
  count of 14 clean runs starts there if it is clean.

## 2026-12-31 — AI limits, fallback wording and email reason box merged to `staging`
- Decided by: CEO, under Sam's instruction that the CEO performs `staging` merges
- Decision: merged #17, #21 and #22, as merge commits, after an independent
  check, CPO acceptance of all three, and a set of fixes the check asked for.
  The CEO read the changes made after the check and ran the combined tree:
  508 tests pass, type-check clean.
- State: everything built and reviewed so far is on `staging`. Only #10
  (draft, waiting on a certificate) is open. Nothing has gone to `main`.
- Before `main`: Sam merges; the store variables the AI limits depend on must
  be confirmed in production first, otherwise the site shows built reasons
  instead of AI-written ones. See the promotion runbook in `reports/`.
- Not verified: anything against the real mail, database, store or AI
  provider. The first real proof is a production run of the alert job.

## 2026-12-31 — The CEO performs merges to `staging`
- Decided by: Sam
- Decision: the CEO handles merges to `staging`. Sam still merges to `main`.
- Why: role agents are blocked from merging by the platform, which left
  reviewed work with no way to move. Clearing work is unchanged: independent
  review, CTO for code, CPO for anything a user sees.

## 2026-12-31 — First merges to `staging`
- Decided by: CEO, under the decision above
- Decision: merged, each at its reviewed commit and as a merge commit, in this
  order: #15, #16, #8, #9, #12, #13, #14, #18, #19, #20, #11 (which carries
  #6). Not merged: #17 and #21 (changes pending), #22 (not yet reviewed),
  #10 (draft, waiting on a certificate).
- Evidence: on the merged branch 308 tests pass and the type-check is clean;
  the Vercel deployment of `staging` is ready and the site responds.
- Note: no alert email starts. The scheduled job runs on production only.

## 2026-12-31 — Combined review of PRs #16 to #20; further accepted work
- Decided by: CEO, with CPO acceptance of user-visible changes
- Decision: #16 (tidy-up), #18 (email send-backs), #19 (hide settings with no
  effect) and #20 (excluded breeds respected in alerts) are reviewed, accepted
  by the CPO and ready for `staging`. #17 (limits on paid AI use) is held for
  changes: bound the size of each request as well as the count, degrade
  rather than error on a misconfigured store, lower per-visitor daily limits
  so one visitor cannot use the whole site's daily allowance, and spend
  allowance only when an AI call will be made.
- Decision: #20 is required before promotion. An alert could include a dog of
  a breed the subscriber had excluded, under a summary saying it was excluded.
- Decision: accepted the CPO's specification for the text shown when no AI
  reason is available (#21): built only from what the scoring matched, never
  from what the visitor asked for, and never patched after the fact. In the
  alert email the reason box is left out when the AI wrote nothing (#22), and
  a missing size or energy level is no longer filled in as "medium".
- Why: independent review with deliberate breakages, and the CPO's reading of
  real rendered output. The old fallback text could claim a match the scoring
  had not found.
- Logged, not scheduled: see the CTO and CPO reports in `reports/`.

## 2026-12-31 — Board updates to Sam are to be brief
- Decided by: Sam
- Decision: updates to Sam are a line of status and a short list of what
  needs Sam. Detail goes in `reports/`. No message per agent report.
- Why: Sam found the first day's updates far too verbose for a board.

## 2026-12-31 — CPO accepts the alert email stack for `staging`, with two send-backs before `main`
- Decided by: CPO (acceptance), CEO (sequencing)
- Decision: PRs #8 to #14 are accepted for `staging`. Before promotion to
  `main`, one more PR must (1) stop every dog card saying "Posted just now",
  and (2) make the email's links to the results page carry the subscriber's
  search. A broken placeholder image for dogs with no photo goes in the same
  PR if it is a one-line fix.
- Why: the CPO rendered real listings through the email. The listing source
  gives no posted date, so the request time was printed on all 200 of 200
  dogs checked, which is a false claim about every dog. The results page
  reads only its URL, so the email's main button showed dogs from anywhere
  under "matched to your preferences".
- Accepted follow-up: hide four alert settings that have no effect (dogs per
  email, minimum score, photos, AI reasoning).
- Logged, not scheduled: 20% of live dogs have no listing link (4% to 44% by
  city), partly a 3-second timeout; "View profile" leads to the shelter home
  page for 61% of links; test email wording; only the first saved zip is
  searched.

## 2026-12-31 — Security hardening found during the staging question (PR #15)
- Decided by: CEO
- Decision: accepted the CTO's proposal to gate or remove debug and test
  routes (PR #15), reviewed independently and cleared to merge to `staging`
  ahead of the email stack. Accepted two follow-ups: a tidy-up of related
  scripts, docs and secret handling, and limits on routes that spend on paid
  services.
- Why: findings the CTO made while answering whether `staging` shares the
  production database. Detail is held back from this public repository until
  the fixes are in production, and will be added here then.
- With Sam: preview deployment protection, secret values, and a spending cap.

## 2026-12-31 — CPO brought on
- Decided by: Sam
- Decision: bring on the CPO now. Its first assignment, set by the CEO, is to
  accept or send back the user-visible changes in the alert email stack, give
  a recommendation on three product questions (unsubscribe also cancelling
  billing, lapsed payments still receiving alerts, the stated send time), and
  list what access the weekly scorecard needs.
- Why: governance gives acceptance of user-visible changes to the CPO, and a
  reviewed stack was waiting on it.

## 2026-12-31 — Whether `staging` shares the production database: CTO to find out
- Decided by: Sam
- Decision: Sam does not know. The CTO checks once access to Supabase and
  Vercel settings exists, before anything is tested on `staging` that could
  email real people.
- Why: Sam's instruction.

## 2026-12-31 — Code review of the alert email stack is complete
- Decided by: CEO
- Decision: PRs #8, #9, #12, #13 and #14 (and #11 with #6) have passed
  independent review and need no further code changes before `staging`.
  They are not yet cleared to merge: user-visible changes need product
  acceptance, and there is no CPO. Waiting on Sam.
- Why: a fourth and final check of PR #14 found every requested change done
  correctly and no path to a wrong, duplicate or silently missing email;
  222 tests pass and 15 of 18 deliberate breakages are caught.
- Follow-up, not blocking: three test gaps; a failed event lookup is only a
  warning; and the residual risks stated in PR #14.

## 2026-12-31 — Overlap guard removed from PR #14
- Decided by: CEO
- Decision: the guard against two overlapping runs undoing each other's send
  is left out of PR #14 and kept on branch `claude/cto-alert-claim-guard`,
  with a proposal to revisit once the real table can be queried.
- Why: the CTO flagged that it matches a timestamp against the exact text the
  database returns and could not test that. A mismatch would make every run
  send nothing. The overlap is narrow and unreproduced, and a same-day second
  email is already stopped by the provider key.

## 2026-12-31 — Record the send before sending, and make a missed alert visible
- Decided by: CEO
- Decision: the alert job marks dogs as sent before it sends, and undoes that
  if the send fails (PR #14). The job must also report "claimed but never
  sent" on the next run, so a missed alert cannot pass unseen.
- Why: the alternative, sending first, means that while a state write keeps
  failing every subscriber gets the same dogs every day once the email
  provider's 24-hour repeat protection lapses. A rare missed alert is the
  cheaper failure, provided it is visible. An independent reviewer reached the
  same view.

## 2026-12-31 — Third review: PR #14 held for changes; scope of the stack closed
- Decided by: CEO
- Decision: PR #14 needs fixes before `staging`: its three date rules disagree
  (UTC against US Eastern), a repeat refusal from the email provider is always
  read as "already delivered", a lost network response is not retried, and
  several failure paths report success. The earlier fixes to #8, #9 and #11
  are confirmed.
- Decision: this is the last round of additions to the stack. After these
  changes the difference is checked once. Anything further that is not a
  wrong, duplicate or silently missing email is logged as follow-up work.
- Why: each review has found real faults, but the job serves one subscriber
  and the returns are falling. The target is a job that runs clean for 14
  days by 31 January, which needs it in production by 17 January.

## 2026-12-31 — Second review of the alert email stack (PRs #8, #9, #12, #13, #11)
- Decided by: CEO
- Decision: three fixes before anything reaches `staging`: placeholder shelter
  names still printed in each card's "From:" line (#8), an email address still
  logged by the email service (#9), and a test in #11 that fails once #8 is
  merged. One piece of new work before promotion to `main`: an idempotency key
  on each alert send, so a failed state update or a retried request cannot
  deliver the same email twice.
- Decision: the stack is promoted to `main` together or not at all. #8 and #9
  without #12 would email non-Pro users and send weekly subscribers a daily
  email. #6 never merges without #11. Merge commits only; squashing conflicts.
- Decision: a weekly subscriber whose Monday run fails waits a week. Accepted
  as it is: the dogs are not lost, and a catch-up rule adds risk of duplicates.
- Decision: accepted the CTO's proposal (PR #13) to send the test email only to
  the signed-in user's own address, three per hour. Sending branded mail to
  arbitrary addresses risks the reputation of the domain alerts are sent from.
- Why: findings of an independent reviewer who rendered the emails, ran the
  suites and confirmed the tests catch seven deliberate breakages.
- For Sam or the CPO: whether past-due, unpaid and incomplete subscriptions
  should receive alerts; the unsubscribe link also cancelling the Stripe
  subscription; "12pm Eastern" on the settings screen when the run lands at
  1pm in daylight time.

## 2026-12-31 — PR #8 held for changes after independent review
- Decided by: CEO
- Decision: PR #8 (email alert job fix) does not go to `staging` until two
  review findings are fixed: the in-app test email now takes an untested
  real-data path and renders badly, and the dead-link wording can print the
  placeholder "Unknown Shelter". The test email is to stay on sample data
  unless the CTO makes a case otherwise.
- Why: an independent reviewer confirmed both root causes and the tests, and
  found these two regressions by reading and rendering the email code.

## 2026-12-31 — Three alert-job faults must be fixed before promotion to `main`
- Decided by: CEO
- Decision: before `staging` is promoted, the alert job must respect the
  weekly cadence, check the subscriber is on Pro at send time, and handle a
  failed "last sent" update so the same dogs are not sent twice.
- Why: found in the same review. They are not new, but merging switches the
  daily email back on after months, and the settings screen promises weekly
  subscribers a Monday email. With one subscriber the harm today is small; in
  a showcase, an alert that ignores its own settings is not.
- Held for the CPO: the dead-link card's button leads to a results page with
  no search, and the link check may mark working shelter links as dead.

## 2026-12-31 — CTO proposals for the rest of T2
- Decided by: CEO
- Decision: TLS verification accepted. Failure alerting accepted for the
  cron's status code and for removing email addresses from logs; the daily
  run check is folded into the CEO's board check-in instead of a second
  scheduled task. Tracker and branches accepted for the PR #6 follow-up only;
  archiving the tracker and deleting branches wait for Sam.
- Why: reasons are recorded at the foot of each proposal in `proposals/`.

## 2026-12-31 — PR #7 merged to `main` by the CEO on Sam's instruction
- Decided by: Sam
- Decision: Sam told the CEO to merge PR #7, which put `company/` on `main`.
- Why: Sam's instruction, for that pull request only. It is not standing
  permission for the CEO to merge to `main`.

## 2026-12-31 — The drafting session becomes the CEO
- Decided by: Sam
- Decision: the session that drafted these files as co-founder continues as
  the CEO. No separate CEO session is created for now.
- Why: it already holds the context and the CTO already reports to it, so
  there is no handoff in which to lose anything.
- Revisit: if the session becomes unreliable, or to test whether `company/`
  alone is enough for a fresh agent to run on.

## 2026-12-31 — CTO brought on; first assignment accepted
- Decided by: CEO, on Sam's instruction to bring on the CTO
- Decision: the CTO's first work is (A) fixing the two failures in the daily
  email alert job, with tests and a pull request, and (B) a written
  merge-or-close recommendation for every in-flight branch. Proposals for the
  rest of T2 follow; none of that work starts until the CEO accepts it.
- Why: both are named in T2, and the email job failing daily is the most
  visible fault in a product meant as a showcase.

## 2026-12-31 — Targets and governance ratified
- Decided by: Sam
- Decision: TARGETS.md and GOVERNANCE.md are in force as written.
- Why: Sam's ratification after review.
- Revisit: the provisional numbers in T3 and T4, once the first scorecard gives
  a baseline.

## 2026-12-31 — `company/` stays in the public repository for now
- Decided by: Sam
- Decision: keep these files in the public repository.
- Why: Sam is content with it being visible for now.
- Consequence: write everything here as something an employer may read. No
  personal data, no secrets, no customer details.
- Revisit: if Sam asks, or before anything sensitive would need recording.

## 2026-12-31 — The showcase is for employers
- Decided by: Sam
- Decision: the audience for the showcase is prospective employers.
- Why: Sam's answer.
- Consequence: what counts is a product that works when someone tries it, real
  numbers, and a clear record of what was decided and why. Anything an employer
  might open (the site, the repository, these files) should be accurate and
  free of personal data.

## 2026-12-31 — Staging merges belong to the CTO and CPO, not the CEO
- Decided by: Sam
- Decision: the CTO approves merges to `staging`; the CPO also accepts changes
  users will see. The CEO has no part in approving code or product changes.
- Why: Sam's challenge to the first draft. Approving a change is a judgement
  about the code and the product, which those roles own. The CEO decides what
  gets worked on, not whether a given change is good.

## 2026-12-31 — Purpose: showcase first, income second
- Decided by: Sam
- Decision: DogYenta is primarily a showcase and secondarily a source of income.
- Why: Sam's stated priority.
- Consequence: when the two pull apart, choose what makes the product and its
  results more credible to someone evaluating the work. Real usage and honest
  numbers serve both aims; vanity numbers serve neither.

## 2026-12-31 — Budget: up to about $500 per experiment, judged on ROAS
- Decided by: Sam
- Decision: Sam will consider spending proposals framed around return on ad
  spend. The ceiling is about $500 per experiment. More is available for an
  experiment that has already shown it works.
- Why: Sam's stated limit.
- Consequence: this is a ceiling for proposals, not pre-approval. Each
  experiment still needs Sam's approval before any money is spent, and must
  state its budget, its stop condition and the return it expects.

## 2026-12-31 — Agents will be given full access to company systems
- Decided by: Sam
- Decision: Sam will grant any agent full access to the systems it needs
  (Umami, Supabase, Stripe, Resend and others).
- Why: Sam's instruction.
- Consequence: access is not authority. An agent able to change Stripe or
  production data still needs Sam's approval to do so, per GOVERNANCE.md.
  As of this entry the access has not yet been set up.

## 2026-12-31 — Start with three roles, not a full C-suite
- Decided by: co-founder agent (ratified by Sam 2026-12-31)
- Decision: bring on CTO, CPO and CMO in that order. No CFO or COO.
- Why: a role with a title produces proposals whether or not the business needs
  them. There is no revenue or spend to manage yet, and the CEO can cover both.
- Revisit: when there is monthly revenue or an approved budget to manage.

## 2026-12-31 — Fix and measure before growing
- Decided by: co-founder agent (ratified by Sam 2026-12-31)
- Decision: T1 (numbers) and T2 (reliability) come before T3 and T4.
- Why: the daily email job fails every run and no usage numbers are visible.
  Traffic sent now could not be measured or served properly.
- Revisit: no.

## 2026-12-31 — Company files drafted before any agents are brought on
- Decided by: Sam
- Decision: the co-founder agent drafts `/company` first; role agents are
  brought on afterwards to execute against it.
- Why: Sam's instruction.
