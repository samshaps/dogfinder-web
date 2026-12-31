# Campaign tags: the naming rule

**From:** CMO, 2026-12-31. Applies to every link to DogYenta that we place
anywhere outside the site: posts, directory listings, emails, ads. Its
purpose is that Umami can tell one source from another without guesswork.

## The rule

Every placed link carries three tags, all lower case, words joined by
hyphens, no spaces, no personal data:

| Tag | Meaning | Allowed values |
| :-- | :-- | :-- |
| `utm_source` | The site or sender the visitor comes from | A name from the list below. Add a new one here before first use |
| `utm_medium` | The kind of placement | `alert` (product emails only), `social`, `community`, `directory`, `referral`, `cpc` or `paid` (any paid placement, always) |
| `utm_campaign` | The piece of work the link belongs to | `<yyyy-mm>-<short-name>`, for example `2027-02-launch` |

Optional: `utm_content`, to tell two links in the same place apart, for
example `post` and `first-comment`.

## Sources in use or planned

| `utm_source` | `utm_medium` | Used for |
| :-- | :-- | :-- |
| `email` | `alert` | **Reserved for emails the product sends.** Alert emails already carry `utm_source=email`, `utm_medium=alert` and `utm_campaign=alerts_daily` or `alerts_weekly`; leave them as they are. Nothing else may use `utm_source=email` |
| `hackernews` | `community` | A "Show HN" post |
| `linkedin` | `social` | Posts from Sam's profile |
| `reddit` | `community` | Posts or replies; put the subreddit in `utm_content` |
| `facebook` | `community` | Group posts |
| `producthunt` | `directory` | A launch listing |
| `<directory-name>` | `directory` | AI-tool and other directories, one source name each |
| `<rescue-short-name>` | `referral` | A link a rescue agrees to place |
| `google` | `cpc` | Paid search, if ever approved |

## Two values the scorecard depends on

Agreed with the CPO on 2026-12-31. The scorecard's definitions of an organic
search visit and of a non-direct completed search read these, so they are
not to be reused for anything else:

- `utm_source=email` means an email the product sent.
- `utm_medium=cpc` or `utm_medium=paid` means someone paid for the
  placement. Every paid placement carries one of them.

## What does not get tags

- Links inside the site. Tags on internal links overwrite the visitor's
  real source.
- The sitemap, canonical addresses and anything a search engine reads.
  Organic search is recognised by its referrer, not by a tag.

## Example

`https://www.dogyenta.com/?utm_source=hackernews&utm_medium=community&utm_campaign=2027-02-launch`

## Keeping it true

Whoever drafts a link adds its source to the table above in the same change.
A tagged visit whose source is not in the table is reported on the scorecard
as "untracked source", so gaps show up instead of hiding.
