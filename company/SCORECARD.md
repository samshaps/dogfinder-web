# Scorecard specification

Owner: CPO. This file fixes what each number on the weekly scorecard means and
where it is read from. Forecasts (FORECASTS.md) use these definitions. A
definition changes only by a dated entry in the change record at the bottom,
never to make a figure look better.

Status on 31 December 2026: definitions written from the code. None has been
checked against real data, because the scorecard has no access yet to Umami,
Supabase or Stripe. Each definition says what must be confirmed on first
access.

## Conventions

- **Month** means the calendar month in US Eastern time. "At month end" means
  the state at 23:59 Eastern on the last day.
- **Site** means the production hostnames `dogyenta.com` and
  `www.dogyenta.com` only. Staging and preview deployments are excluded.
- **Visit** is Umami's visit (one visitor's activity, ending after 30 minutes
  idle). It is not a person: one person on two devices is two visitors.
- **Internal** means Sam, the agents' own page loads, and anyone on the list
  in "Who is excluded" below. Internal activity is excluded where the source
  allows it and stated as a known error where it does not.

## The five top-line numbers

| # | Number | Definition | Source |
| :-- | :-- | :-- | :-- |
| 1 | Visits not arrived directly | Visits to the site in the month whose first page view carries a referrer from another domain, or a `utm_source`, excluding `utm_source=email` (our own alert emails, which are returning customers, not new demand). | Umami: visits, filtered by referrer and by query parameter. |
| 2 | Completed searches | Visits in the month in which the results page was opened with a location at least once: one or more `results_viewed` events with `has_zip` true. Counted once per visit, so reloads and refinements do not add. | Umami: event `results_viewed`, property `has_zip`. |
| 3 | New accounts | Rows in the `users` table whose `created_at` falls in the month, excluding internal accounts. An account is created on first Google sign-in. | Supabase: `users.created_at`. |
| 4 | Paying customers, not friends of Sam, at month end | Stripe customers with a Pro subscription whose status is `active` at month end and whose most recent invoice is paid with an amount above zero, excluding internal customers. A subscription set to cancel at period end still counts until the period ends. | Stripe: subscriptions and their latest invoice. |
| 5 | Monthly recurring revenue at month end | The sum of the monthly price actually charged, after any discount, on the subscriptions counted in number 4. With one price and no discounts this is number 4 multiplied by $9.99. Internal subscriptions are excluded, as in number 4, and reported on a separate line. | Stripe: subscription items and discounts. |

## The rates between them

These are the rates the CPO forecasts. Each is computed from the numbers
above, for the same month, with no cohort tracking.

| Rate | Definition |
| :-- | :-- |
| Visit to completed search | Number 2 restricted to visits counted in number 1, divided by number 1. |
| Search to account | Number 3 divided by number 2 for all visits (direct included, because an account cannot be tied to a visit's source). |
| Account to paying | New paying customers in the month (first paid invoice in the month, internal excluded) divided by number 3. |
| Retention | Of the customers counted in number 4 at the end of the previous month, the share still counted at the end of this month. |

## Two definitions the CMO's targets use (agreed with the CMO, 31 December 2026)

| Number | Definition |
| :-- | :-- |
| Organic search visit | A visit to the site whose first page view has a referrer domain belonging to a search engine (Google, Bing, DuckDuckGo, Yahoo, Brave, Ecosia, Startpage), with no `utm_medium` of `cpc`, `paid` or `email` and no `utm_source=email`. Always a subset of number 1. |
| Completed search by a visitor who did not arrive directly | Number 2 restricted to visits counted in number 1: a visit with at least one `results_viewed` event where `has_zip` is true, whose first page view has a referrer from another site or any `utm_source`. Counted once per visit. Visits with `utm_source=email` are reported on a separate line, not in this count. This is the figure target T3 counts. |

Both depend on two campaign-tag values: `utm_source=email` is reserved for
emails the product sends, and any paid placement carries `utm_medium=cpc` or
`paid`.

## What each definition leaves out, and why

1. **Number 1 undercounts.** Visits from apps that strip the referrer (many
   mail and messaging apps, some browsers' private modes) look direct. Links
   we place ourselves must carry `utm_source` so they are counted. Browsers
   that block the analytics script are not counted at all, in any number
   from Umami.
2. **Number 2 counts a results page shown, not a good result.** The event
   fires once when the results page loads, whether or not any dogs came back.
   A results page opened with no location (possible today from some links)
   is not a completed search. A visitor who searches in two separate visits
   counts twice.
3. **Number 3 counts sign-ins, not intent to pay.** Sign-in is required
   before checkout, so some accounts are created seconds before a payment.
4. **Number 4 follows Stripe, not the app.** The app currently treats
   past-due, unpaid and incomplete subscriptions as Pro (question B2 in the
   CPO report of 31 December). The scorecard does not: a customer whose
   latest invoice is unpaid is not a paying customer. Trials and fully
   discounted subscriptions are not paying customers either.
5. **Number 5 is what is charged, not what is collected.** Refunds and
   failed payments show in number 4 the following month, not in number 5
   on the day.

## Who is excluded

Numbers 3, 4 and 5 exclude a list of internal accounts: Sam, and any friend
or family member of Sam who has an account or a subscription. The list is
kept by Sam outside this repository (the repository is public) and is given
to the scorecard as Stripe customer IDs and Supabase user IDs, not as names
or email addresses. **Needed from Sam by 8 January:** that list, or
confirmation that Sam's own account is the only entry.

Numbers 1 and 2 cannot exclude internal visits by account. Sam and anyone
testing should set Umami's opt-out flag in their browser (in the browser
console on the site: `localStorage.setItem('umami.disabled', 1)`). The
agents' headless page loads are excluded if Umami's bot filter catches them;
to be confirmed on first access.

## To confirm on first access

| # | Check | Why it matters |
| :-- | :-- | :-- |
| 1 | Umami has data for the production site, and reports visits by referrer domain and by `utm_source`. | A headless page load on 31 December loaded the script but showed no page-view request; whether real visits are recorded is unverified. |
| 2 | Umami can count visits (not just events) filtered on an event property. | If not, number 2 falls back to the count of `results_viewed` events with `has_zip` true, which runs higher, and the change is recorded here. |
| 3 | `users.created_at` is set on first sign-in and never rewritten. | Otherwise number 3 drifts. |
| 4 | Every live Stripe subscription is on the one $9.99 Pro price, and how many are internal. | Fixes numbers 4 and 5 at the start of the quarter. |
| 6 | Umami can report an event by the referrer of the visit's first page view. | If not, the non-direct completed-search figure needs the entry referrer and `utm_source` sent as properties on `results_viewed`, a small change for the CTO. |
| 5 | Umami's reporting timezone can be set to US Eastern. | Otherwise months are cut at UTC midnight and the record says so. |

## Change record

- 2026-12-31: first written. No figures yet.
- 2026-12-31: the two CMO definitions agreed and replaced the provisional
  versions. Organic search visit no longer excludes every `utm_source`, only
  paid and email tags.
