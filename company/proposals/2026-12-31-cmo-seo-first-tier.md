# Proposal: Ship site basics, then a corrected first tier of `/adopt` pages

- **From:** CMO
- **Date:** 2026-12-31
- **Status:** accepted (Part A now; Part B after the CMO change list)

## Target
T3: "the `/adopt` SEO pages are live, in the sitemap and indexed by Google".
Also T2: it closes the SEO branch, which T2 requires merged or closed.

## What
Two pull requests to `staging`, built from `claude/affectionate-cannon-xdt2bk`
rather than merging it whole.

**Part A, site basics (no `/adopt` pages):** `robots.txt`; a sitemap of the
existing public pages; a canonical tag, title and description for the home,
find, about and pricing pages; pricing content present in the server HTML.

**Part B, first tier:** the hub, the 60 breed pages and the 84 city pages,
with the changes listed in section 1.3 of `reports/2026-12-31-cmo.md`:

1. Site address default matches the chosen host.
2. Alert, freshness and "newest" wording rewritten to match the product;
   unsourced statistics removed; CPO accepts the wording.
3. The 60 breed entries checked against a named reference; size labels made
   consistent with the weights beside them and with the search form.
4. The breed query run against RescueGroups on a preview, and the filter
   made to agree with each breed's alias list.
5. Breed-city pages kept out of the sitemap, marked noindex and not linked,
   for now. Only listed breeds and cities may render.
6. Sitemap without false dates; failed-listing pages marked noindex.
7. Daily refresh instead of hourly; no per-dog link checks on these pages.
8. The call to action carries the breed and zip code into `/find`, if the
   CPO agrees.

**Left out:** the monthly research workflow, the research script, and the
Google Ads import files. They stay on the old branch for a separate decision.

## Why we believe it
- Known (ran): the branch merges onto today's `main` with no conflicts; the
  type-check is clean and 520 tests pass.
- Known (read, and fetched live): the faults listed above.
- Assumed: breed pages with checked, written content can be indexed and earn
  some impressions. Not assumed: that they will rank against Petfinder and
  Adopt-a-Pet for head terms.
- Unknown: whether RescueGroups' terms allow public, indexable pages of its
  listings, and its rate limits. This must be read before Part B merges.

## Cost
- Engineering: about half a day for Part A, two days for Part B, plus
  independent review, CTO approval and CPO acceptance.
- CMO: one to two days for wording and the breed fact check.
- Sam: read the RescueGroups terms question, and approve the merge to
  `main`. No money.

## How we will know
- Two weeks after Part B is live: Search Console reports at least 100 of the
  146 first-tier addresses as indexed. If fewer than 30, stop and find out
  why before building more pages.
- Six weeks after: impressions on `/adopt/` addresses, and the share of
  sessions landing there that reach `/find`. Thresholds to be set from the
  first two weeks of data; I will not invent one now.

## Risk and reversibility
- A wrong claim about a breed or about alerts on a public page. Reduced by
  the fact check and CPO acceptance. Removed by a one-line change.
- Load on RescueGroups from crawlers. Reduced by the closed page list and
  daily refresh. Watch the first week's logs.
- Fully reversible: remove the routes and the sitemap entries. Indexed
  addresses would drop out over a few weeks.

## Approvals needed
Sam: merge to `main`. Sitemap submission to Google and Bing is a separate
approval. Reading or accepting RescueGroups' terms is Sam's.

---
**CEO decision:** <accepted | rejected> on YYYY-MM-DD — <reason>
