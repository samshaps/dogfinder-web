# Forecasts — Q1 2027

Set by the board on 31 December 2026 (Sam's instruction). Each department
forecasts what it will contribute to the top-line numbers and is held to it
through the quarter.

## The top-line numbers

Measured monthly, for January, February and March:

| # | Number | Source |
| :-- | :-- | :-- |
| 1 | Visits from people who did not arrive directly | Umami |
| 2 | Completed searches | Umami |
| 3 | New accounts | Supabase |
| 4 | Paying customers who are not friends of Sam, at month end | Stripe |
| 5 | Monthly recurring revenue at month end | Stripe |

These follow T3 and T4 in TARGETS.md. Definitions are fixed by the CPO in the
scorecard; a forecast uses the scorecard's definition or says where it differs.

## What each department forecasts

A department forecasts the part of each number it moves, not the whole number.

- **CMO: reach.** How many visits arrive, by channel (number 1), and how many
  of those start a search.
- **CPO: conversion.** The rates between the numbers: visit to completed
  search, search to account, account to paying, and how many paying customers
  stay. Product changes are forecast by the rate they move.
- **CTO: availability.** The share of days the product does what the other
  forecasts assume: alert job clean, site up, AI reasons shown. A day the
  alert job fails is a day the CPO's retention forecast cannot hold. Also the
  date each piece of committed work is live.
- **CEO: the total.** The three combined into numbers 1 to 5, and the gap to
  the targets.

## Form of a forecast

One file per department, `forecasts/2027-Q1-<role>.md`, with for each number
it moves, for each month:

- low, expected and high;
- the assumptions behind it, each marked measured, read, or assumed;
- what it depends on from another department or from Sam, with a date;
- the early signal that would show by mid-month whether it is on track;
- what the department will do if it is behind.

A forecast with no measurement behind it says so. A range is honest; a single
confident number with nothing under it is not.

## Timetable

- **5 January:** first forecasts. There is no baseline yet, so these are
  ranges built on assumptions.
- **22 January:** one revision, using the first real data, provided access
  for the scorecard is in place by about 8 January. After this the forecast
  is fixed for the quarter. Later changes are recorded next to the original,
  never in place of it.
- **Weekly:** the scorecard shows forecast against actual for each number
  and each department.
- **End of each month:** each department reports forecast against actual,
  explains the difference, and says what it changes. The CEO brings the
  summary to the board.
- **31 March:** quarter review. Each department is judged on two things: how
  close it came, and how early it said so when it was going to miss.

## Being held to it

- A miss explained early, with a changed plan, is acceptable. A miss that is
  first reported at month end is not.
- A forecast that is beaten by a wide margin was too low; that is also a
  forecasting failure and is reviewed the same way.
- Work is ranked by its forecast effect on these numbers. A proposal states
  which number it moves and by how much.
- Nobody may change a definition, a source or a past figure to make a
  forecast look met. The CEO checks the figures against the sources.
- A department that depends on something Sam has not provided says so in the
  forecast, with the date it is needed. If the date passes, the forecast
  moves by the delay and the record says why.

## Limits

Until the scorecard has access to Umami, Supabase, Stripe and Resend, no
actual figures exist and nobody can be held to anything. That access is the
first dependency of every forecast.
