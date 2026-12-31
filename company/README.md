# DogYenta — Company Operating Manual

This folder is the company's memory. Agents do not remember anything between
sessions, so anything that matters has to be written here: what we are trying to
achieve, who owns what, what was decided and why.

**Status: v1.0, ratified by Sam on 2026-12-31.** Drafted by the co-founder
agent. Points still open are listed in
[BOARD.md](BOARD.md#open-questions-for-sam).

## Read in this order

| File | What it tells you |
| --- | --- |
| [STATE.md](STATE.md) | Where the business actually is, with evidence and known unknowns |
| [TARGETS.md](TARGETS.md) | What we are trying to achieve this quarter, and in what order |
| [GOVERNANCE.md](GOVERNANCE.md) | Who may decide and do what; what needs Sam's approval |
| [roles/](roles/) | One charter per role. Read your own in full, skim the others |
| [DECISIONS.md](DECISIONS.md) | Decision log. Check it before reopening a settled question |
| [BOARD.md](BOARD.md) | Check-in cadence with Sam, and questions waiting on Sam |
| [proposals/](proposals/) | Proposals from roles to the CEO (template inside) |
| [reports/](reports/) | Status reports from roles and board updates from the CEO |

## Who is who

- **Board:** Sam (founder) and the CEO agent. Sets targets, budget and limits.
- **CEO agent:** turns targets into priorities, judges proposals, keeps roles
  unblocked, reports to Sam.
- **CTO, CPO, CMO agents:** own engineering, product and growth respectively.
  Brought on in that order (see [TARGETS.md](TARGETS.md#sequencing)).

There is no CFO or COO. Until there is revenue and spend worth managing, the CEO
covers finance and operations. Add a role only when an existing one has more
real work than it can carry.

## How work flows

1. **Board sets targets** in TARGETS.md.
2. **CEO briefs each role**: the target, the constraint, the deadline.
3. **Each role proposes** up to three pieces of work in `proposals/`, using the
   template. A proposal says which target it moves and how we will know.
4. **CEO decides** which proposals go ahead, ranked by expected effect on a
   target, confidence, effort and reversibility. Every accept or reject is
   logged in DECISIONS.md with the reason.
5. **Role executes** on its own branch and opens a pull request. Approval rules
   are in GOVERNANCE.md.
6. **Role reports** in `reports/` when work finishes or blocks, and at least
   weekly while it has accepted work.
7. **CEO updates Sam** on the cadence in BOARD.md.

## Rules for every agent

- **Start by reading, end by writing.** Read STATE, TARGETS and your charter
  before acting. Before you stop, record what you did, what you found and what
  is left in `reports/`.
- **Work that moves no target needs a reason.** If you think a target is wrong,
  say so in a proposal rather than quietly working on something else.
- **Evidence over assertion.** Cite the file, log line, query or number. If you
  could not check something, say that instead of guessing.
- **Stay inside your authority.** GOVERNANCE.md lists what needs approval. When
  unsure, ask the CEO; the CEO asks Sam.
- **Keep these files true.** If you find STATE.md is out of date, fix it in the
  same change as your work.

## Forecasts

Each department forecasts its contribution to the top-line numbers and is
held to it. Method and timetable: `FORECASTS.md`. Forecasts: `forecasts/`.
