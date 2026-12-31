# Branch reconciliation — CTO, 2026-12-31

A recommendation for every branch other than `main`. Nothing here has been
merged, closed or deleted. Counts are from `git rev-list --left-right --count`
against `origin/main` at 34cfe34 (after PR #7 merged).

## Intended flow

Feature branch, then `staging` (auto-deploys to staging.dogyenta.com), then
`main` (production). Evidence: the README deployment section, pull requests 1
to 3 (`staging` into `main`), PR #6 targeting `staging`, and the merge commit
0083728 on `main`. The March work stopped half way through that flow: stories
3-1 to 3-5 reached `staging` on 2026-03-14 and were never promoted.

## Recommended order

1. PR #8 (email fix) into `staging`.
2. `staging` into `main`. Sam merges. The alert job starts working.
3. PR #6 plus its follow-up into `staging`, then `main`.
4. SEO branch through a pull request into `staging`, then `main`.
5. Delete the five stale branches.

Steps 3 and 4 do not depend on each other.

## `staging` — merge to `main`

- **Contains:** 9 commits from 2026-03-14 (6 changes, 3 merge commits).
  Stories 3-1 to 3-5: remove dead `matchScore` code from the email pipeline,
  strip citation-style parentheticals from AI blurbs, breed filter fixes with
  regression tests, a dead code audit, sort "All Matches" by AI score. Plus a
  fix to the breed "touched" flag on `/find`. 17 files, +497 −202.
- **Safe to ship:** yes, with normal caution.
  - Verified: `tsc` clean and 131 tests pass on `staging` plus PR #8.
    staging.dogyenta.com `/api/health` returns 200. `main` has no code that
    `staging` lacks (the only difference in that direction is `company/`).
  - Not verified: I did not click through the staging site. The changes to
    the results page are user-visible.
- **Note:** `staging` is now also 7 commits behind `main` (the company files).
  Merging `staging` into `main` resolves it. No conflict.

## PR #6 `claude/heuristic-austin` — merge after a follow-up

- **Contains:** 1 commit, 2026-03-13, 2 files. Maps colloquial breed names
  ("doodle", "lab mix") to names RescueGroups understands before the provider
  query, tells the AI when a breed match is fuzzy, and changes `/api/dogs` to
  read the `includeBreeds` query parameter instead of `breed`.
- **Safe to ship:** not as written.
  - The parameter change fixes interactive search, where the client sends
    `includeBreeds` and the route reads `breed`, so the breed pre-filter is
    ignored today.
  - It breaks the alert emails. The cron and the test email both call
    `/api/dogs?breed=...` (`route.ts` and `lib/email/service.ts`). After PR
    #6 that parameter is ignored and alerts would include dogs of any breed.
    Nothing would error. This is from reading the code, not from a run.
  - Verified: merges cleanly into `staging`, `tsc` clean, existing tests pass.
    It adds no tests of its own.
- **Follow-up needed:** have `/api/dogs` accept both parameter names, or
  switch the two email callers to `includeBreeds`, with a test. Small. It
  should be a new pull request on top, since PR #6 is not the CTO's to push to.

## `claude/affectionate-cannon-xdt2bk` (SEO) — merge, via a pull request

- **Contains:** 5 commits, 2026-11-07, 46 files, about 17,000 lines of which
  about 13,700 are keyword research CSVs under `docs/ads/`.
  - Product code: `/adopt` hub, breed pages (62 breeds), city pages (86
    cities), breed-by-city pages on demand, `sitemap.xml` (about 630 URLs),
    `robots.txt`, Open Graph images, structured data, a "Browse Breeds" link
    in the main navigation, and two additions to the dog provider (a
    server-side breed filter and optional caching).
  - Not product code: SEO and paid campaign plan, Google Ads import files, a
    Python keyword research script and its output.
- **Safe to ship:** probably, but it has had no review.
  - Verified: merges cleanly into `staging`; on the trial merge `tsc` is clean
    and 133 tests pass, including its own `seo-adopt.spec.ts`. Its Vercel
    preview built successfully in November. Listings are cached for an hour,
    and pages with no dogs are marked noindex.
  - Not verified: I did not review the page code line by line or load the
    preview. Open questions for review: each uncached page makes a
    RescueGroups search plus up to 24 link checks, so a crawler walking 62 ×
    86 on-demand pages could put real load on the provider quota and on
    function time; and the pages are the first thing a visitor from search
    will see, so the copy needs product eyes.
- **Why merge rather than close:** it is the whole of T3's first line, it
  works, and it conflicts with nothing.
- **Suggested handling:** open a pull request into `staging` after the email
  fix is live. CTO reviews the code, CPO or CMO accepts the pages. The Google
  Ads files are drafts; using them spends money and needs Sam.

## `claude/strange-hellman` — close

0 commits ahead of `main`, 15 behind. Everything on it is already in `main`.
Safe to delete.

## `improve-ai-output-quality` — close

0 ahead, 25 behind. Already in `main`. Safe to delete.

## `feature/rescuegroups-migration` — close

419 commits, last 2025-12-04. It shares no history with `main`: `main` was
restarted from a single commit (2fc9b60, 2025-12-04). That commit differs from
this branch's tip in 3 files only (the React and Next.js security upgrade), so
the branch's content is where `main` began. Nothing to recover. Safe to
delete.

## `feature/google-oauth-integration` — close

60 commits, last 2025-10-09, from before `main` was restarted. Google sign-in
through NextAuth is in `main` and live. Superseded. Tag the tip
(`archive/google-oauth-integration`) before deleting if the old history is
wanted.

## `web-v1` — close

1 commit, 2025-09-25, "init monorepo fe and be". The original scaffold.
Superseded. Tag before deleting if wanted.

## Also present

- `claude/eager-brown-usvkw1`: PR #7, merged 2026-12-31. Can be deleted.
- `claude/cto-email-cron-fix`: PR #8, open.
- `claude/cto-report-2026-12-31`: this report and the proposals.
