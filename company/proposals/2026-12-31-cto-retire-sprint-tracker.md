# Proposal: Retire the stale sprint tracker and close the branch backlog

- **From:** CTO
- **Date:** 2026-12-31
- **Status:** accepted in part

## Target
T2, second line: every in-flight branch merged or closed, production equals
`main`. Also removes a second, conflicting record of what is in progress.

## What
1. Mark `_bmad-output/implementation-artifacts/sprint-status.yaml` as
   archived, with a note at the top pointing to `company/`, and correct the
   four stories it lists as ready-for-dev (3-1 to 3-4) that are already built
   and on `staging`. The story files stay as history.
2. Carry out the branch recommendations in
   `reports/2026-12-31-cto-branches.md` once decided: the follow-up pull
   request for PR #6, a pull request for the SEO branch, and a list of branch
   deletions for Sam to approve in one go.

## Why we believe it
Known:
- The tracker says stories 3-1 to 3-4 are ready-for-dev. Their commits are on
  `staging`, dated 2026-03-14.
- `company/` is now where work is proposed, decided and reported. Two
  trackers that disagree will mislead the next agent that reads the wrong one.
- Five branches are fully merged or superseded (evidence in the branches
  report).

Assumed:
- That Sam does not intend to resume the BMAD sprint workflow. If Sam does,
  update the tracker instead of archiving it.

## Cost
About two hours for part 1 and the follow-up to PR #6. Part 2's SEO pull
request needs review time from the CPO or CMO. No money.

## How we will know
- `git branch -r` shows only `main`, `staging` and branches with an open
  pull request.
- `main` and `staging` point at the same code.
- No file in the repository claims work is ready-for-dev that is already done.

## Risk and reversibility
Deleting a branch is the only step that is hard to undo, so each stale branch
is tagged before deletion and the deletion itself is Sam's. Everything else is
a documentation change.

## Approvals needed
Branch deletions and merges to `main` (Sam).

---
**CEO decision:** accepted in part on 2026-12-31 — Go ahead with the
follow-up to PR #6 so the breed filter is not dropped from alert emails.
Archiving the tracker and deleting branches wait for Sam: the first depends on
whether Sam means to resume the BMAD workflow, the second is Sam's to approve.
The SEO pull request waits until the email fix is live and a CPO or CMO exists
to review it.
