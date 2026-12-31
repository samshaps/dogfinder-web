# Targets — Q1 2027 (1 January to 31 March)

**Status: PROPOSED.** Drafted by the co-founder agent. Not in force until Sam
ratifies them; numbers marked *(provisional)* were set without a baseline and
must be revisited once T1 is met.

## The question this quarter answers

DogYenta is first a showcase and second a source of income (DECISIONS.md,
2026-12-31). A showcase needs proof, so the question is: does anyone outside
the founder's circle want DogYenta enough to come back, and will any of them
pay? Everything below serves that question. If the answer by 31 March is no,
that is a useful result and the board decides what follows.

The showcase is for prospective employers. They will judge a product that
works when they try it, numbers that are real, and decisions that are
explained.

When income and showcase value pull apart, prefer the option that leaves a
better product and a more credible result to show.

## Targets

### T1 — Know our numbers
**By 15 January.** A weekly scorecard exists in `company/reports/` and is
produced without manual effort from Sam: visitors and their sources, searches
completed, sign-ups, alert subscribers, Pro subscribers, MRR, alert emails sent
and failed, monthly running cost.

- Owner: CPO, with CTO for access and instrumentation.
- Done when: two consecutive weekly scorecards have every line filled.

### T2 — A product that runs unattended
**By 31 January.**

- The daily email alert job runs 14 days in a row with zero errors.
- Every in-flight branch is merged or closed: `staging`, PR #6, and the SEO
  branch `claude/affectionate-cannon-xdt2bk`. Production equals `main`.
- TLS verification is on for all production connections.
- Owner: CTO.

### T3 — First real demand
**By 31 March.**

- The `/adopt` SEO pages are live, in the sitemap and indexed by Google.
- 1,000 organic search visits per month *(provisional)*.
- 150 completed searches per month from visitors who did not arrive
  directly *(provisional)*.
- Owner: CMO, with CPO for the landing-to-search funnel.

### T4 — Proof someone will pay
**By 31 March.**

- 10 paying customers who are not friends or family *(provisional)*, on
  whatever pricing model the board has chosen by then. The baseline is zero:
  the only payment to date is the founder's.
- If the board has not settled the model question (STATE.md, question 2) by
  15 February, the CEO brings a recommendation with evidence.
- Owner: CPO.

## Sequencing

T1 and T2 come first. Sending traffic to a product we cannot measure, with an
email job that fails daily, wastes the traffic.

| When | Focus | Role brought on |
| --- | --- | --- |
| Weeks 1–2 | T2 fixes, T1 access and instrumentation | CTO, then CPO |
| Weeks 3–4 | T1 scorecard running, T2 closed out, SEO pages shipped | CMO |
| Weeks 5–13 | T3 and T4 | all |

## Constraints

- **Budget:** up to about $500 per experiment, judged on return on ad spend.
  More is available to scale an experiment that has shown it works. Nothing is
  pre-approved: each experiment goes to Sam with its budget, stop condition
  and expected return before any money is spent. Paid experiments wait until
  T1 is met, because return cannot be measured without the scorecard.
- **No dark patterns.** Easy cancellation and honest claims about dogs are part
  of the product. The AI guardrails in `docs/AI_SYSTEM_EXPLANATION.md` stay.
- **User data stays private.** No personal data in analytics, logs, reports or
  these files.

## Out of scope this quarter

A mobile app, new sign-in providers, a rewrite of the matching engine, and
shelter-facing features, unless the board changes the pricing model in a way
that requires them.
