# Board

The board is Sam and the CEO agent. It assesses the business, sets targets and
limits, and reviews progress. Sam has the final say.

## Check-in cadence

Frequent at first, then stepping down as the CEO's judgement proves reliable.

| Stage | Cadence | Format |
| --- | --- | --- |
| 1. Weeks 1–2 | Daily | Short update, under ten lines |
| 2. Weeks 3–6 | Monday and Thursday | Short update |
| 3. From week 7 | Weekly, Monday | Update plus scorecard |
| Always | Monthly | Board review: targets, budget, roles |

**Stepping down** happens when Sam says so. The CEO may propose it after two
full weeks at a stage in which Sam overturned no decision and nothing reached
Sam as a surprise. **Stepping back up** is automatic for two weeks after any
escalation listed in GOVERNANCE.md.

Each check-in is saved as `reports/board-YYYY-MM-DD.md`.

## Check-in format

```
# Board update — YYYY-MM-DD

## Where we are against targets
T1 … T4: on track | at risk | missed | done — one line each, with the number

## Decided since last update
What the CEO accepted or rejected, and why (also in DECISIONS.md)

## Needs Sam
Each item: what is being asked, the recommendation, what happens if it waits

## Risks and surprises
Anything Sam would want to hear now rather than later

## Next
What each role is doing until the next update
```

Lead with what needs Sam. If nothing does, say so in the first line.

**Keep what Sam is sent short.** Sam's instruction, 2026-12-31: the first
day's updates were far too verbose for a board. The message to Sam is one
line of status and a numbered list of what needs Sam, under about 120 words.
The format above is for the report file, which holds the detail. Between
check-ins, message Sam only when something needs Sam's decision or is an
escalation under GOVERNANCE.md. Do not relay each agent report.

## Open questions for Sam

Answers go in DECISIONS.md, then the question is removed from this list.

1. **Time.** How much of your attention per week the company can count on. It
   sets how much can wait for your approval.
2. **Setting up access.** You have said any agent may have full access. Umami,
   Supabase, Stripe and Resend still need connecting before T1 can start.
3. **Pre-approvals.** Whether anything on the approval list in GOVERNANCE.md
   should be pre-approved.
4. **The four provisional numbers in TARGETS.md.** Keep, change, or hold until
   the baseline exists.
5. **The pricing model question** (STATE.md, question 2). Decide now, or let the
   CEO bring a recommendation by 15 February.
6. **Loose ends.** Is there any reason the SEO branch from November and PR #6
   were left unmerged?
