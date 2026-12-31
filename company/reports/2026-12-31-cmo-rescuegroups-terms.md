# RescueGroups terms: do they allow what the /adopt pages do?

Written by the CMO agent, 31 December 2026, at the CEO's request for Sam.

**I am not a lawyer, and neither is the CEO.** This file quotes RescueGroups' public
pages and sets our code beside them. Where I say "reads as allowed" or "not met as
written" that is a plain reading by a non-lawyer, not a legal conclusion. Only
RescueGroups can say what they accept; section 5 has a draft message to ask them.

## Result

- RescueGroups has an **API Terms of Service, effective 24 November 2026**. Their API
  documentation says using the API means agreeing to it. It is five weeks old, so
  our key was almost certainly issued before it.
- Nothing in it forbids public, search-engine-visible listing pages, a 24-hour cache,
  our request volume, or charging for our own service.
- **Four things we do not meet as written, or cannot show we meet:**
  1. Each listing must name the organisation and **link the name to its website**.
     Our cards show the name unlinked, and show "Local rescue" when there is no name.
  2. **AI use must be disclosed in the API key details**, and an organisation that
     opts out must not have its data sent to AI. Search sends listing descriptions
     to an AI provider. I cannot see what our key details say, and I found no
     description of how an opt-out reaches us.
  3. We must be able to **remove one organisation's data within one business day**
     on request. I found no switch for that in the code.
  4. The service **must have a privacy policy**. There is no privacy page.
- Sam must decide: check and update the key details (only Sam can sign in), approve
  the product changes below, approve a privacy policy, and whether to send the
  message in section 5.

## 1. Documents read

All by plain GET on 31 December 2026 between 23:44 and 23:46 UTC. No account, no
form, no contact. Every page answered 200 unless stated.

| # | Document | Address | What it is |
|---|---|---|---|
| D1 | API Terms of Service, "Effective: November 24, 2026" | https://rescuegroups.org/api-terms-of-service/ | **The governing document for us.** |
| D2 | API documentation, v5 | https://api.rescuegroups.org/v5/public/docs | Says D1 applies; rate limits; one key per service. |
| D3 | Adoptable Pet Data API (service page) | https://rescuegroups.org/services/adoptable-pet-data-api/ | Marketing description. Older than D1. |
| D4 | API Comparison | https://rescuegroups.org/services/rescue-groups-org-api-comparison/ | Marketing description. |
| D5 | API Developers Guide (home, "HTTP API", "Change Log") | https://guides.rescuegroups.org/s/f17c33c2-51dd-4af1-9649-93573035ef0e | Repeats D3. Nothing on terms. |
| D6 | Terms of Service, "Last Updated 6/7/2020" | https://rescuegroups.org/terms-of-service/ | Terms **for rescues and shelters**, not for API users. Relevant only for who owns photos and text. |
| D7 | Adoption Listing Websites | https://rescuegroups.org/adoption-listing-websites/ | List of public sites that use the data. |
| D8 | Privacy Statement | https://rescuegroups.org/privacy-statement/ | Nothing about API users. |
| D9 | Request an API Key | https://rescuegroups.org/services/request-an-api-key/ | A form. The server HTML has no terms text; I did not load or submit the form. |

Why D1 governs: D2 says "Your use of the RescueGroups.org API means you agree to the
API Terms of Service" and links to D1.

Not found: a separate data-use policy, attribution policy or branding guideline. D1
covers attribution itself. `https://rescuegroups.org/privacy-policy/` answered 404
(the page is `/privacy-statement/`). The old `userguide.rescuegroups.org` addresses
redirect to the guides home page.

D3 and D5 say "No limitations on total requests" and "No requirement to say
'powered by'". They are sales pages, written before D1; where they differ from D1
I have taken D1.

## 2. Question by question

"Today" is the code on the `staging` branch at commit `4e8a078`, read from the
repository. I did not fetch staging or the live site.

### 2.1 May listings be shown on pages open to search engines?

**Unclear in the strict sense (no clause mentions search engines); reads as
allowed.** D1 speaks of public display as the normal case:

> "we grant you a limited, non-exclusive, non-transferable and revocable license to
> access the API and associated documentation to develop, test, and support your
> websites, services, products, and applications"

> "These Terms do not grant you any rights to the data accessed through the API
> other than for temporary use and display in your services."

> "When you publicly display an animal or other API data, you must clearly identify
> the organization it belongs to."

One condition bears on it:

> "Use of the API data shall be described in the API Key information including
> valid name, company, contact information, and description. Use of the data for
> any service that provides features other than those described in the API Key
> will be considered a violation of these terms."

- Today: /adopt pages are public and indexable once released.
- To change: nothing in the pages. **Sam should check that the key's description
  and URL cover public listing pages, not only a search tool.** I cannot see it.

### 2.2 Attribution

Two different things.

**(a) Crediting RescueGroups: not required. Allowed as we do it, with one small
change.**

> "RescueGroups.org does not require any attribution or logo in your Service when
> using our API or API data. However, if a link or attribution is included, it
> should be "Powered by RescueGroups.org" or similar and link to our main corporate
> website."

- Today: the line "Listings are provided by RescueGroups.org." under the grid, with
  no link (`components/adopt/AdoptDogGrid.tsx`).
- To change: link the name to `https://rescuegroups.org/`. Whether our wording
  counts as "or similar" is for them; "Powered by RescueGroups.org" is the safe form.

**(b) Naming the rescue or shelter: required. Not met as written.**

> "When you publicly display an animal or other API data, you must clearly identify
> the organization it belongs to. Show the organization's name with each animal
> listing, or with the data wherever it appears. If the organization has a website,
> link the name to it."

> "Attribution must be visible to visitors where they view the animal or data. Your
> service must not suggest that an animal is yours or belongs to a different
> organization."

- Today (`components/adopt/AdoptDogCard.tsx`): the card shows the organisation's
  name as plain text. If the name is missing it shows "Local rescue". A separate
  button, "View on rescue site", goes to the animal's adoption page if there is
  one, otherwise the organisation's address. The name itself is not a link.
- To change: (1) make the organisation's name a link to the organisation's website
  whenever the API gives one (we already request the `url` field); (2) do not show
  a listing that has no organisation name; (3) the same on search results and in
  alert emails, which show the name unlinked and fall back to "Local Shelter" or
  "Unknown Shelter" (`app/results/page.tsx`, `lib/email/alert-matches.ts`).
- Unclear: the hidden structured data lists each dog's name, photo and link without
  the organisation (see 2.7).

### 2.3 Storing and caching (we keep listings 24 hours)

**Allowed.**

> "The data may be temporarily cached in your system for use in your applications."

> "If your service caches data from the API, you shall update that data on a
> schedule. We recommend updating daily, but no less frequently than weekly."

- Today: /adopt listings are cached for a day (`lib/seo/listings.ts`).
- To change: nothing. See 2.8 for removal, and note this on ending the service:

> "All copies of the data, including backups, and all information derived or
> extracted from the data must be immediately removed if your access to the API is
> terminated."

  "Information derived" would seem to include AI-written reasons and tags if any
  are stored. I did not check what is stored.

### 2.4 Request volume (about 144 calls a day for these pages, plus search and alerts)

**Allowed on its face; no number is published.**

> "We ask that you take steps to avoid flooding the API with requests. The API may
> return an HTTP Status Code of 429 if we detect that your service is flooding our
> system." (D1)

> "Although we do not advertise specific rate limits, the API will return 429 Too
> Many Requests if we see an abnormal number of requests from your key." (D2)

- Today: one call per page per day at most, by design.
- To change: nothing. What they count as "abnormal" only they can say.

### 2.5 Commercial use (paid Pro tier; ads possibly later)

**Charging for our service: allowed. Ads: unclear, nothing found.**

> "You may charge a fee for your services, however you may not sell, rent, or lease
> access to the API or the API data. You may not require an organization to create
> an account with your service, or to pay you a fee, in order to receive
> information you collect by utilizing that organization's information or data
> retrieved from the API. This includes, but is not limited to, inquiries,
> applications, or contact details from potential adopters, donors, or volunteers."

- Today: Pro sells alert emails about listings that match saved preferences. We do
  not collect inquiries or applications; cards send people to the organisation.
- Unclear: whether paid alerts made of listing data could be read as selling "access
  to the API data". I read it as a fee for our service, which the clause permits,
  but it is their call.
- Ads: no clause mentions advertising beside listings. D3 and D4 say their data is
  "free of logos or advertisements"; that describes their feed and is not a rule
  for us.
- Related rule if we ever take inquiries, applications or donations:

> "Organizations must opt in to any service you provide beyond listing their
> animals for adoption. This includes collecting donations, accepting adoption
> applications or inquiries, or offering other services on the organization's
> behalf. You must keep a written record..."

### 2.6 Photos and descriptions

**No separate conditions found. Using their photo addresses is allowed.**

> "The API data encompasses all information, data, files, and pictures that are
> accessible via the API."

> "You may use image URLs that utilize the RescueGroups.org hosting. However, if
> your application causes undue load or cost we may request with 30-days notice
> that you provide your own image hosting."

Who owns them (D6, the terms rescues accept):

> "You remain the owner of all individual data and animal pictures when uploaded to
> the Service. By uploading the data and pictures to the Service, you are granting
> a non-exclusive, royalty-free, worldwide right and license (with right of
> sublicense) to RescueGroups.org... to collect, compile, use, reproduce, display,
> distribute, create derivatives works of, and transmit the data and pictures to
> third parties"

- Today: cards load the photo straight from the address the API returns (not copied
  or resized by us). /adopt cards do not show description text.
- To change: nothing.

### 2.7 Structured data, changing descriptions, AI processing

**Structured data: unclear, nothing found.** Today each /adopt page carries a hidden
list of up to 24 dogs with name, breed, age, size, sex, photo address and link
(`lib/seo/structured-data.ts`), with no organisation name. The attribution clause
in 2.2 says "or with the data wherever it appears"; whether machine-readable data
counts is for them. Cautious change: add the organisation's name and link to each
item, or drop the per-dog list.

**Changing descriptions: unclear, nothing found** beyond "Your service must not
suggest that an animal is yours or belongs to a different organization." Search
shows AI-written reasons based on the description; /adopt pages do not.

**AI processing: allowed only with disclosure, and subject to each organisation's
opt-out. Cannot show we meet it.**

> "If your service uses API data with any artificial intelligence (AI) tool, any
> machine learning (ML) tool, or any large language model (LLM), you must disclose
> this in your API key details. This includes using API data to train, fine-tune,
> or evaluate a model, or sending API data to an AI model or third-party AI service
> for processing."

> "This disclosure will be visible to organizations. Each organization may choose
> not to share its data with services that use AI. You may not use an
> organization's API data with AI tools if that organization has opted out."

- Today: the search sends the cleaned listing description, with other fields, to
  OpenAI to write reasons (`lib/explanation.ts`). The /adopt pages do not call AI
  (stated in `lib/seo/listings.ts`).
- To change: **Sam signs in to the key details and declares AI use, if not already
  done.** I cannot see the key details.
- Only RescueGroups can answer: once AI use is declared, does the API simply stop
  returning organisations that opted out, or must we filter them ourselves, and
  from what field? I found no description of this in D1, D2 or D5.

### 2.8 Removing a listing on request; keeping it current

**Keeping current: met (daily). Removal on request: not met as far as I can see.**

> "You shall have the ability to remove an organization's data within 1 business
> day on request from RescueGroups.org. This removal should be independent of the
> update schedule such that an organization can be removed from your service even
> if the scheduled updates are not functioning."

> "In cases where you may be able to remedy an issue, we may contact you instead of
> intervening. If you fail to respond in three business days, we will consider you
> in violation of these terms."

- Today: I found no list of blocked organisations and no way to drop one
  organisation's dogs from pages, search and emails without a code change. Clearing
  the cache would not help if the API still returned the organisation.
- To change: a small blocklist of organisation ids, applied wherever listings are
  shown or emailed, that can be changed without a release; and someone reading the
  contact address on the key within three business days. Describe to the CTO; I
  have not written code.

### 2.9 The key: one application, one organisation?

**One key per service; the key's details must be true and current; the key must
stay private. Partly cannot verify.**

> "If you provide more than one service you must obtain separate API Keys for each."

> "You may not share data with other parties or use the data with any website or
> service other than what is specifically described in your API Key without the
> express permission of RescueGroups.org."

> "You agree to keep your API key private using reasonable security precautions.
> This includes not publishing it in public code repositories or exposing it in
> client-side code"

> "You will update your service information immediately with any changes, including
> contact email address, status of your service (publicly accessible or private),
> and the categories of services you provide."

> "Your API Key may be disabled if it is not used for 90 days."

- Today: one site, one key, read from a server-side setting. The repository is
  public. I searched its history for a line setting the key and found only the
  placeholder in the template file. That is one search, not a full secret scan.
- "You may not share data with other parties": sending descriptions to an AI
  provider is a transfer to another party. The AI section (2.7) appears to be the
  permitted route for it, by disclosure. Their call.
- To change: Sam confirms the key details name DogYenta, its public address, a
  working contact address, public status and the right categories.

### 2.10 One more requirement nobody asked about

> "Your service must provide a privacy policy that describes how you use and share
> data. You must promptly notify us via email... of any security or data breaches
> of your service."

**Not met.** No privacy page exists in the code (the sign-in page links to
`/privacy` and `/terms`, which do not exist; reported on 31 December). Legal text
needs Sam's approval.

## 3. Summary table

| Question | Reading | Today | Change needed |
|---|---|---|---|
| Pages open to search engines | Unclear (silent); reads as allowed | Public pages | Key description must cover it (Sam to check) |
| Credit to RescueGroups | Not required; allowed | Text line, no link | Add link to rescuegroups.org |
| Name and link the organisation | **Required; not met as written** | Name unlinked; "Local rescue" fallback | Link name to organisation site; hide listings with no name; same in search and emails |
| 24-hour cache | Allowed | Daily | None |
| Request volume | Allowed; no number published | About 144 a day plus search and alerts | None |
| Paid Pro tier | Allowed | Paid alerts | None; edge case is their call |
| Ads | Unclear (silent) | None | Ask before adding |
| Photos, descriptions | No separate conditions; their photo addresses allowed | Photos loaded from their addresses | None |
| Structured data | Unclear (silent) | Per-dog list without organisation | Add organisation or drop list |
| AI processing | **Allowed only if declared; opt-outs must be honoured** | Search sends descriptions to AI | Sam declares AI in key details; learn how opt-out works |
| Removal on request | **Required; not met as far as I can see** | No per-organisation block | Blocklist that works without a release |
| Keep current | Met | Daily | None |
| Key scope | One key per service; details accurate; private | One site, server-side key | Sam checks key details |
| Privacy policy | **Required; not met** | None | Write one; Sam approves |

## 4. What I could not find or verify

- What our key's details say now (name, address, description, categories, public or
  private, AI disclosure). Only Sam can sign in.
- Whether the key was issued under earlier terms, and whether RescueGroups told key
  holders about the 24 November 2026 terms.
- How an organisation's opt-out, from our service or from AI use, reaches us.
- Any published request limit.
- Any rule on advertising, on structured data, or on rewriting descriptions.
- Whether "Listings are provided by RescueGroups.org." counts as "or similar".
- I did not read the older v2 pages of the guide, the developers' discussion group,
  or the key request form itself.
- I did not check what AI output we store, or run a full secret scan of the
  repository history.

## 5. Draft message for Sam to send (NOT SENT)

To the support address given in the API Terms of Service. Fill in the brackets.

> Subject: API Terms of Service (24 November 2026): questions from DogYenta
>
> Hello,
>
> I run DogYenta (www.dogyenta.com), a small site that helps people find rescue
> dogs. It uses your v5 public API under the key registered to [name on the key].
> I have read the API Terms of Service effective 24 November 2026 and want to be
> sure we comply. Could you help with a few points?
>
> 1. AI use. Our search sends a listing's description to a third-party AI service
>    to write a short reason why a dog may suit a person. I [have updated / will
>    update] our key details to say so. When an organisation opts out of AI use,
>    does the API stop returning its animals to our key, or is there a field we
>    should read and filter on?
> 2. Public pages. We plan public pages, visible to search engines, listing
>    adoptable dogs by breed and by city, refreshed once a day. Each dog shows the
>    organisation's name linked to its website. Is that within the terms, and is
>    there anything you would want done differently, including in schema.org
>    structured data?
> 3. Volume. We expect roughly 150 to 300 requests a day. Is that acceptable?
> 4. Paid features. Matching is free. A paid tier ($9.99 a month) emails people
>    when new dogs match their saved preferences. Organisations are never charged
>    and we do not collect inquiries or applications. Is that acceptable? Would
>    advertising on the site be?
> 5. Removal. What address will you use for removal requests, so we can make sure
>    it is watched?
>
> Thank you for making this data available.
>
> [Sam]

## Evidence

- Pages saved at the time of reading in this session's scratch folder (not in the
  repository); quotes above were copied from those saved copies.
- Code read from `origin/staging` at `4e8a078`: `components/adopt/AdoptDogCard.tsx`,
  `components/adopt/AdoptDogGrid.tsx`, `lib/seo/listings.ts`,
  `lib/seo/structured-data.ts`, `lib/dogProviders.ts`, `lib/explanation.ts`,
  `app/results/page.tsx`, `lib/email/alert-matches.ts`.
- No site, staging or preview was fetched. No form was submitted. Nobody was
  contacted. No code was changed.
