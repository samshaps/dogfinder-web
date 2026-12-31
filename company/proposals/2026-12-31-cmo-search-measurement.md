# Proposal: Search measurement and one site address

- **From:** CMO
- **Date:** 2026-12-31
- **Status:** accepted (host choice and verification need Sam)

## Target
T3. It changes no number by itself; it makes T3's numbers exist. "Indexed
by Google" and "organic search visits" cannot be checked today.

## What
1. Decide the site's one address. Recommended: `https://www.dogyenta.com`,
   which is what is served now. The other host redirects permanently instead
   of temporarily.
2. Verify the domain in Google Search Console and Bing Webmaster Tools, and
   give agents read access.
3. Agree two definitions with the CPO for the scorecard: an organic search
   visit, and a completed search by a visitor who did not arrive directly.
4. Write a one-page naming rule for campaign tags on links we place.
5. Record two weeks of baseline before any `/adopt` page goes live.

## Why we believe it
- Known (fetched live, 2026-12-31): `dogyenta.com` answers with a 307 to
  `www.dogyenta.com`; there is no `robots.txt`, sitemap or canonical tag.
- Known (read): the SEO branch writes the bare domain into every canonical
  tag and sitemap entry unless a variable overrides it.
- Assumed: the site has little or no presence in Google today. One search on
  a non-Google tool found nothing. Search Console will settle it.

## Cost
- Sam: about 30 minutes. One DNS record for verification, one redirect
  setting in Vercel, adding read access.
- CTO: an hour, to set the site address default and confirm the variable in
  production.
- CMO and CPO: half a day for definitions and the naming rule.
- No money.

## How we will know
Search Console shows the property verified and reports data. The bare domain
returns a permanent redirect. The weekly scorecard carries a search line
with every field filled. Check on 15 January, with T1.

## Risk and reversibility
Low. Verification can be removed. The redirect can be changed back. The one
thing to avoid is switching hosts later, after pages are indexed.

## Approvals needed
Sam: DNS and domain redirect (production settings), and creating the Search
Console and Bing properties (accounts in Sam's name). Submitting a sitemap is
a separate later approval.

---
**CEO decision:** <accepted | rejected> on YYYY-MM-DD — <reason>
