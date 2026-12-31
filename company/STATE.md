# State of the Business

**As of 2026-12-31.** Assessed from the repository, GitHub, the Vercel project
and the live site. Everything under "What we could not see" is a gap in this
assessment, not a finding.

## Summary

DogYenta is a finished, live product with no customers: Stripe is live and the
founder is the only person who has paid. The
engineering has been done to a high standard for a business at this stage; the
distribution has not been started. The one piece of growth work that exists has
sat unmerged for eight weeks. The company's problem is not building, it is
finding out whether anyone wants this, and then getting it in front of them.

## What exists

- **Product:** AI dog-adoption matching at dogyenta.com. A visitor describes
  what they want, gets scored matches from shelter listings (RescueGroups) with
  AI-written reasons for the top three. Next.js 15 on Vercel, Supabase, Stripe,
  Resend, OpenAI, Upstash rate limiting, Umami analytics.
- **Pricing:** Free (search) and Pro at $9.99/month (email alerts for new
  matches). Google sign-in only.
- **Live:** dogyenta.com, staging.dogyenta.com and `/api/health` all return 200.
- **Quality:** 14 test files, security hardening epic completed in March 2026,
  extensive runbooks and test plans in `docs/`.

## What the evidence says

| Finding | Evidence |
| --- | --- |
| Development stopped in March 2026 | Last commit on `main` is 2026-03-13 |
| Growth work is built but not shipped | `claude/affectionate-cannon-xdt2bk`, 5 commits from 2026-11-07: programmatic `/adopt` SEO pages, sitemap, robots, and a keyword research run (7,306 queries, Google Ads import files). Never merged, no pull request |
| Production is behind staging | `staging` is 9 commits ahead of `main` (last 2026-03-14): stories 3-1 to 3-5, never promoted. Since PR #7 merged, `staging` is also 7 behind (company files only). See `reports/2026-12-31-cto-branches.md` |
| One pull request has been open nine months | PR #6, doodle breed pre-filter fix, opened March 2026 |
| The daily email job fails every day | Vercel runtime errors on `/api/cron/email-alerts`, last 7 days: 7 failures writing the email event (an email address is passed where a user UUID is expected), and 6 "Invalid url" template validation failures for dog links |
| The cause of the email failures is known and a fix is in review | PR #8, not yet in production. Root causes and evidence in `reports/2026-12-31-cto.md` |
| A failing alert run looks healthy to Vercel | The cron returns HTTP 200 with `errors: 1` in the body |
| Email alert volume looks like one recipient | Error counts are about one per daily run. Consistent with a single subscriber, probably the founder. Not confirmed |
| TLS verification is disabled somewhere in production | `NODE_TLS_REJECT_UNAUTHORIZED=0` warning on `/api/health`; set in or around `frontend/lib/db.ts` |
| The sprint tracker is stale | `_bmad-output/.../sprint-status.yaml` lists four stories as ready-for-dev that are already merged |
| Vercel Web Analytics is not enabled | API returns "Web Analytics not found". Traffic is only in Umami |

## What we could not see

These are the numbers a board would normally start from. None were available
to this assessment.

- **Traffic:** visitors, sources, searches run (in Umami).
- **Users:** sign-ups, saved preferences, alert subscribers (in Supabase).
- **Revenue:** Stripe dashboard figures. Sam confirms Stripe is live and that
  Sam is the only person who has ever paid, so revenue from customers is zero.
- **Costs:** monthly spend on Vercel Pro, OpenAI, Supabase, Resend, Upstash.
- **Email:** deliverability, opens, clicks (in Resend).

Getting these is target T1.

## Strategic questions for the board

These are the co-founder's observations. They are not decisions.

1. **What is this company for?** *Answered by Sam, 2026-12-31:* primarily a
   showcase, secondarily a source of income. A showcase is only convincing
   with real users and real numbers behind it, so the quarter's question is
   unchanged, but polish, reliability and a result worth showing now count
   for more than revenue alone.
2. **The subscription fights the customer's journey.** Someone looking for a
   dog searches for a few weeks, adopts, and is done. A monthly plan has
   churn built in, and the best outcome for the customer ends the revenue.
   Options worth weighing: a one-off pass (for example 60 days of alerts),
   revenue after adoption (insurance, food, training referrals), or shelters
   and rescues as the paying customer.
3. **The free tier has no reason to return.** Alerts are the only recurring
   value and they are Pro only. A free weekly digest with Pro for daily or
   instant alerts would give us an audience to convert and to learn from.
4. **Listings are a commodity.** Petfinder and Adopt-a-Pet have the same dogs
   and far more traffic. Our difference is the matching and the explanation.
   Growth work should lead with that, not with listings.
