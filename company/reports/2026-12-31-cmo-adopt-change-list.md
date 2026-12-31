# Change list: `/adopt` first tier, wording and breed data

**From:** CMO, 2026-12-31. **For:** the engineer who builds Part B of
`proposals/2026-12-31-cmo-seo-first-tier.md`, and the CPO, who accepts the
wording.

This is the single list of text and data changes to apply to the `/adopt`
pages on `claude/affectionate-cannon-xdt2bk`. It covers section 1.3 B of
`reports/2026-12-31-cmo.md` in full. File paths are relative to `frontend/`.
Breed-city pages stay held back; their wording is fixed here anyway so it is
right when they open.

Each item has an ID. **CPO: accept or change by ID.** Anything not listed
stays as it is on the branch.

## How this was checked

- Wording (part 1): every string below was read on the branch. Each
  replacement states only what the product does today, as described in
  STATE.md and the CPO's report: matching is free; AI writes reasons for the
  top matches only; alerts are part of Pro, a paid plan, and arrive daily or
  weekly by email for a saved search.
- Breed data (part 2): weight and life expectancy were read from the
  American Kennel Club breed page for each breed, fetched on 2026-12-31 from
  `https://www.akc.org/dog-breeds/<page>/`. Energy and shedding labels come
  from the 1-to-5 "Energy Level" and "Shedding Level" scores on the same
  pages. Two United Kennel Club standards were read for breeds the AKC does
  not register (`https://www.ukcdogs.com/<page>`).
- Not checked against any source: temperament descriptions, "good for"
  lists, and health statements. See decision C1.
- Five entries are not registry breeds (mixed breed, shepherd mix, hound,
  terrier mix, goldendoodle) and are marked "varies" throughout. Black Mouth
  Cur has United Kennel Club minimum weights only.

## Decisions for the CPO

- **C1. Health statements.** 22 "considerations" bullets state a health
  tendency that I did not check against a source (listed at the end).
  Default in this list: **keep them**, under the disclaimer in W20. The
  alternative is to cut them; if so, tell the engineer which.
- **C2. Naming the data source.** W6 and W13 say listings come "from
  RescueGroups.org". True, and its terms may require credit. Default:
  **name it**. If Sam's reading of the terms says otherwise, drop those
  three words.
- **C3. Daily refresh.** The wording below says pages are "updated about
  once a day". That is only true if S1 is applied. If the CTO keeps the
  hourly refresh, replace "about once a day" with "about every two hours"
  and "updated daily" with "updated through the day" everywhere.

## Part 0. Settings the wording depends on

| ID | File | Change |
| :-- | :-- | :-- |
| S1 | `lib/seo/site.ts` | `ADOPT_PAGE_REVALIDATE_SECONDS` from `60 * 60` to `60 * 60 * 24`. Set the matching literal `export const revalidate = 3600` to `86400` in `app/adopt/[breed]/page.tsx`, `app/adopt/near/[city]/page.tsx` and `app/adopt/[breed]/[city]/page.tsx` |
| S2 | `lib/seo/site.ts` | `PRODUCTION_URL` from `https://dogyenta.com` to `https://www.dogyenta.com` (assumes Sam confirms `www`) |

## Part 1. Wording

"Old" is the text on the branch; `{…}` marks a template value that stays
as it is in the code.

### `lib/seo/adopt-content.ts`

| ID | Where | Old | New |
| :-- | :-- | :-- | :-- |
| W1 | `breedFaqs`, answer 1 | Browse the {breed.plural} listed on this page, then click through to the rescue or shelter that has the dog. Each organization has its own application. DogYenta refreshes these listings every hour and can email you the moment a new {breed.name} is posted {where}. | Browse the {breed.plural} listed on this page, then follow the link to the rescue or shelter that has the dog. Each organization runs its own application. This page is updated about once a day, so check with the organization that a dog is still available. With DogYenta Pro, a paid plan, you can save a search and get a daily or weekly email of new matches. |
| W2 | `breedFaqs`, answer 2 | Adoption fees for {breed.plural} typically run from about $50 at municipal shelters to $300-$600 at breed-specific rescues, and usually include spay or neuter, vaccines, and a microchip. That is a fraction of the cost of buying a puppy. | Each shelter or rescue sets its own adoption fee, and fees vary widely by organization, region and the dog's age. Many include spay or neuter, vaccinations and a microchip, so ask the organization what its fee covers. DogYenta charges no adoption fee and takes no part in the adoption itself. |
| W3 | `breedFaqs`, answer 3 | {breed.plural} are generally a good fit for {…}. Things to plan for: {…}. DogYenta's free matching quiz weighs these against your lifestyle and explains the fit for each individual dog. | {breed.plural} often suit {…}. Things to plan for: {…}. These are breed tendencies, not promises about any one dog. DogYenta's free matching ranks dogs near you against what you tell us and writes up why your top matches fit. |
| W4 | `breedFaqs`, city answer | Listings on this page come from shelters and rescue groups within about 50 miles of {city.city}, {city.state}, including breed-specific rescues that may be located in nearby towns. The rescue name appears on each dog's card. | Listings on this page come from shelters and rescue groups within about 50 miles of {city.city}, {city.state}, which can include organizations in nearby towns. The organization's name appears on the dog's card when it is provided. |
| W5 | `cityFaqs`, answer 1 | This page lists dogs available from shelters and rescue groups within about 50 miles of {city.city}. Click any dog to reach the organization that has them. For a personalized shortlist, take DogYenta's free matching quiz. | This page lists dogs posted by shelters and rescue groups within about 50 miles of {city.city}. Most cards link to the organization that has the dog; where no working link is available, contact the organization named on the card. For a ranked shortlist, try DogYenta's free matching. |
| W6 | `cityFaqs`, answer 2 | DogYenta refreshes this page every hour with newly listed dogs. Rescues in and around {city.city} post new dogs daily, so Pro members use email alerts to hear about good matches first. | This page is updated about once a day from RescueGroups.org listings, so a dog shown here may already have been adopted. Confirm with the organization. DogYenta Pro, a paid plan, sends a daily or weekly email of new matches for a search you save. |
| W7 | `cityFaqs`, question 3 and its answer ("What does it cost to adopt a dog in {city.stateName}?") | Most shelters and rescues in {city.stateName} charge adoption fees between $50 and $500. Fees usually include spay or neuter, core vaccines, and a microchip. Some shelters waive fees for seniors or during adoption events. | **Delete the question and answer.** We hold no fee figure for any state, and the same text on 84 pages is duplicate content. `cityFaqs` returns two items. |

### `components/adopt/AdoptCta.tsx`

| ID | Where | Old | New |
| :-- | :-- | :-- | :-- |
| W8 | Paragraph | Tell us about your home, schedule, and experience, and our AI matchmaker reads every {context} listing to explain which dogs actually fit your life. Pro members get new matches emailed before the good ones are gone. | Tell us about your home, schedule and experience. DogYenta scores the dogs near you against what you tell us and writes up why your top matches fit. Matching is free. DogYenta Pro, a paid plan, emails you new matches daily or weekly. |
| W9 | Second button (links to `/pricing`) | Set up email alerts | See Pro email alerts |

The `context` prop is no longer used in W8. Remove it from the component and
its four call sites. Heading and first button ("Get matched for free") stay.

### `components/adopt/AdoptDogGrid.tsx` and `AdoptDogCard.tsx`

| ID | Where | Old | New |
| :-- | :-- | :-- | :-- |
| W10 | Grid, failed-load heading | Live listings are refreshing right now. | We couldn't load listings just now. |
| W11 | Grid, failed-load body | Check back in a few minutes, or run a personalized search to see what is available today. | Please try again in a few minutes, or run a search to see dogs near you. (Keep the link on "run a search".) |
| W12 | Grid, empty-state button (links to `/pricing`) | Get an email alert when one is listed | See Pro email alerts |
| W13 | Card, no photo | Photo coming soon | No photo provided |

### `app/adopt/page.tsx` (hub) and `app/adopt/near/page.tsx`

| ID | Where | Old | New |
| :-- | :-- | :-- | :-- |
| W14 | Hub `DESCRIPTION` | Browse adoptable rescue dogs by breed and by city across the United States. Listings refresh hourly from shelters and rescue groups, with AI matching to find your fit. | Browse adoptable rescue dogs by breed and by city across the United States, from shelter and rescue group listings updated daily. Free matching ranks dogs against your lifestyle. |
| W15 | Hub intro paragraph | Every dog here is waiting in a shelter or rescue right now. Start with a breed you love or a city you live in, then let DogYenta's matchmaker narrow it down to the dogs that fit your life. | The dogs on these pages are listed by shelters and rescue groups. Start with a breed you love or a city you live in, then let DogYenta's matching narrow it down to the dogs that fit your life. |
| W16 | Hub breed tile caption `{b.energy} energy · {b.size}` | e.g. "high energy · large" | `{ENERGY_LABEL[b.energy]} · {SIZE_LABEL[b.size]}`, e.g. "High energy · Large". When both are "varies", show "Size and energy vary" |
| W17 | City index `DESCRIPTION` | Find adoptable rescue dogs in your city. Live listings from shelters and rescue groups in major US metros, refreshed hourly. | Find adoptable rescue dogs in your city. Listings from shelters and rescue groups in cities across the US, updated daily. |

### `app/adopt/[breed]/page.tsx`

| ID | Where | Old | New |
| :-- | :-- | :-- | :-- |
| W18 | Meta description, last sentence | Listings refresh hourly. | Updated daily. |
| W19 | Listings heading; caption | Adoptable {breed.plural} right now; "· refreshed hourly" | Adoptable {breed.plural}; "· updated daily" |
| W20 | New line directly under the four fact cards, caption style | (none) | Breed notes are general tendencies, not a description of any one dog. Weight, life expectancy, energy and shedding are from the breed's registry page (American Kennel Club, or United Kennel Club where the AKC has none). Size uses DogYenta's search bands: small under 25 lbs, medium 25-50, large 50-90, XL 90 and over. |
| W21 | Empty-state body | {breed.plural} tend to be adopted quickly. New ones are posted every week, and an alert will catch the next one. | Try a search by ZIP code for similar dogs near you. With DogYenta Pro, a paid plan, you can save a search and get new matches by email. |
| W22 | Caption under the grid | Search by ZIP code to see {breed.plural} within driving distance. | Search by ZIP code to see dogs within 50 miles of you. |
| W23 | Section heading | Who {breed.plural} are great for | Who {breed.plural} often suit |
| W24 | "Weight · Lifespan" card | `{breed.weight} · {breed.lifespan}` | Same, except: if both are "Varies" show "Varies" once; if lifespan is "Not listed" show the weight only |

### `app/adopt/near/[city]/page.tsx`

| ID | Where | Old | New |
| :-- | :-- | :-- | :-- |
| W25 | Meta description, last sentence | Listings refresh hourly, with free AI matching to find your fit. | Updated daily, with free matching to rank them against your lifestyle. |
| W26 | Intro paragraph | Rescue dogs listed by shelters and rescue groups within about 50 miles of {city.city}, newest first. Listings refresh every hour, so what you see is what is actually available. | Dogs listed by shelters and rescue groups within about 50 miles of {city.city}. This page is updated about once a day, so check with the organization that a dog is still available. |
| W27 | Listings heading | Newest adoptable dogs near {city.city} | Adoptable dogs near {city.city} |
| W28 | Empty-state body | Rescues post new dogs daily. Set an alert and we will email you when a match appears. | Try again later, or add a nearby ZIP code to your search. With DogYenta Pro, a paid plan, you can save a search and get new matches by email. |
| W29 | Caption under the grid | Take the free matching quiz and we will rank every dog near {city.city} against your lifestyle. | Try the free matching and we will rank dogs near {city.city} against your lifestyle. (Keep the link.) |

### `app/adopt/[breed]/[city]/page.tsx` (held back; fix now)

| ID | Where | Old | New |
| :-- | :-- | :-- | :-- |
| W30 | Meta description, last sentence | Listings refresh hourly, with free AI matching. | Updated daily, with free matching. |
| W31 | Intro, end of second sentence | refreshed every hour. | updated about once a day. |
| W32 | Empty-state body | Try the nationwide {breed.name} page, widen your search, or set an alert so you hear about the next one first. | Try the nationwide {breed.name} page or a search by ZIP code. With DogYenta Pro, a paid plan, you can save a search and get new matches by email. |

### Share images (`app/adopt/**/opengraph-image.tsx`, four files)

| ID | Old | New |
| :-- | :-- | :-- |
| W33 | Live listings from shelters and rescues, refreshed every hour. | Listings from shelters and rescues, updated daily. |
| W34 | Live listings from shelters and rescues near {city.city}, refreshed hourly. | Listings from shelters and rescues near {city.city}, updated daily. |
| W35 | Any other subtitle ending "refreshed hourly." | Same sentence ending "updated daily." |

After applying, a search of `app/adopt`, `components/adopt` and `lib/seo`
for `hour`, `moment`, `newest`, `right now`, `quiz`, `AI match` and `\$`
should return nothing in user-facing text.

## Part 2. Breed data (`lib/seo/breeds.ts`)

### Types and labels

| ID | Change |
| :-- | :-- |
| B1 | `BreedSize` adds `'varies'`. `BreedEnergy` becomes `'low' \| 'medium' \| 'high' \| 'varies'` (the product's own three levels; "moderate" and "very high" go). `BreedCoat` adds `'varies'` |
| B2 | `SIZE_LABEL`: small "Small", medium "Medium", large "Large", giant "XL", varies "Varies". No weight ranges in the label; the weight is shown beside it and the bands are stated once in W20 |
| B3 | `ENERGY_LABEL`: low "Low energy", medium "Medium energy", high "High energy", varies "Varies" |
| B4 | `COAT_LABEL` adds varies "Varies" |
| B5 | Add a field `source: string[]` to `BreedEntry` holding the reference page addresses from the table below, so the source stays with the data. Empty array where the table says "none" |
| B6 | Update `__tests__/seo-adopt.spec.ts` where it depends on the old values |

### Rules used, so the table can be re-derived

- **Size:** DogYenta's search bands (small under 25 lbs, medium 25 to under
  50, large 50 to under 90, XL 90 and over), applied to the midpoint of the
  registry's full weight range across both sexes. Where the registry gives
  no closed range, the note says what was used.
- **Energy:** AKC score 1-2 low, 3 medium, 4-5 high. Where an entry covers
  several AKC breeds, the mean, rounded up.
- **Shedding:** AKC score 1-2 low, 3 moderate, 4-5 heavy. Where an entry
  covers several AKC breeds, the highest.

### Values for all 60 entries

Bold marks a value that differs from the branch. In the "AKC scores" column,
E is energy and S is shedding. Reference pages are under
`https://www.akc.org/dog-breeds/` (AKC) or `https://www.ukcdogs.com/` (UKC).

| Slug | size | weight | lifespan | energy | coat | AKC scores | Reference page |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| `labrador-retriever` | large | 55-80 lbs | **11-13 years** | high | heavy-shedding | E5 S4 | AKC labrador-retriever |
| `pit-bull-terrier` | medium | **24-70 lbs** | **12-16 years** | high | **moderate-shedding** | E3 S2 / E5 S3 | AKC american-staffordshire-terrier, AKC staffordshire-bull-terrier |
| `german-shepherd` | large | 50-90 lbs | **12-14 years** | high | heavy-shedding | E5 S4 | AKC german-shepherd-dog |
| `chihuahua` | small | **Up to 6 lbs** | **14-16 years** | **high** | low-shedding | E4 S2 | AKC chihuahua |
| `golden-retriever` | large | 55-75 lbs | 10-12 years | **medium** | heavy-shedding | E3 S4 | AKC golden-retriever |
| `boxer` | large | 50-80 lbs | 10-12 years | high | low-shedding | E4 S2 | AKC boxer |
| `beagle` | small | **Under 20 lbs (13-inch variety) or 20-30 lbs (15-inch variety)** | **10-15 years** | **high** | moderate-shedding | E4 S3 | AKC beagle |
| `husky` | medium | 35-60 lbs | 12-14 years | high | heavy-shedding | E5 S4 | AKC siberian-husky |
| `border-collie` | medium | 30-55 lbs | 12-15 years | high | moderate-shedding | E5 S3 | AKC border-collie |
| `australian-shepherd` | **large** | 40-65 lbs | 12-15 years | high | **moderate-shedding** | E5 S3 | AKC australian-shepherd |
| `dachshund` | small | **Miniature 11 lbs and under; standard 16-32 lbs** | 12-16 years | medium | **low-shedding** | E3 S2 | AKC dachshund |
| `shih-tzu` | small | 9-16 lbs | **10-18 years** | **medium** | low-shedding | E3 S1 | AKC shih-tzu |
| `poodle` | **varies** | **Toy 4-6 lbs; miniature 10-15 lbs; standard 40-70 lbs** | **10-18 years** | **high** | low-shedding | E4 S1 / E4 S1 / E4 S1 | AKC poodle-standard, AKC poodle-miniature, AKC poodle-toy |
| `yorkshire-terrier` | small | **About 7 lbs** | **11-15 years** | **high** | low-shedding | E4 S1 | AKC yorkshire-terrier |
| `rottweiler` | **giant** | 80-135 lbs | 9-10 years | medium | moderate-shedding | E3 S3 | AKC rottweiler |
| `great-dane` | giant | 110-175 lbs | 7-10 years | **high** | moderate-shedding | E4 S3 | AKC great-dane |
| `doberman-pinscher` | large | 60-100 lbs | 10-12 years | high | **heavy-shedding** | E5 S4 | AKC doberman-pinscher |
| `australian-cattle-dog` | medium | 35-50 lbs | 12-16 years | high | moderate-shedding | E5 S3 | AKC australian-cattle-dog |
| `mixed-breed` | **varies** | Varies | **Varies** | **varies** | **varies** | none | none |
| `shepherd-mix` | **varies** | **Varies** | **Varies** | **varies** | **varies** | none | none |
| `hound` | **varies** | **Varies** | **Varies** | **varies** | **varies** | none | none |
| `terrier-mix` | **varies** | **Varies** | **Varies** | **varies** | **varies** | none | none |
| `boston-terrier` | small | 12-25 lbs | 11-13 years | **high** | low-shedding | E4 S2 | AKC boston-terrier |
| `french-bulldog` | small | **Under 28 lbs** | 10-12 years | **medium** | **moderate-shedding** | E3 S3 | AKC french-bulldog |
| `pug` | small | 14-18 lbs | 13-15 years | **medium** | heavy-shedding | E3 S4 | AKC pug |
| `maltese` | small | **Under 7 lbs** | 12-15 years | **medium** | low-shedding | E3 S1 | AKC maltese |
| `pomeranian` | small | 3-7 lbs | 12-16 years | medium | **low-shedding** | E3 S2 | AKC pomeranian |
| `corgi` | **medium** | **Pembroke up to 30 lbs; Cardigan 25-38 lbs** | **12-15 years** | **high** | heavy-shedding | E4 S4 / E4 S3 | AKC pembroke-welsh-corgi, AKC cardigan-welsh-corgi |
| `cocker-spaniel` | medium | 20-30 lbs | **10-14 years** | **high** | moderate-shedding | E4 S3 | AKC cocker-spaniel |
| `bulldog` | medium | 40-50 lbs | 8-10 years | **medium** | moderate-shedding | E3 S3 | AKC bulldog |
| `great-pyrenees` | giant | **85 lbs and up (female), 100 lbs and up (male)** | 10-12 years | **medium** | **moderate-shedding** | E3 S3 | AKC great-pyrenees |
| `catahoula-leopard-dog` | large | 50-95 lbs | 10-14 years | high | **moderate-shedding** | E5 S3 | AKC catahoula-leopard-dog |
| `jack-russell-terrier` | small | **9-17 lbs** | **12-15 years** | high | moderate-shedding | E5 S3 / E5 S2 | AKC russell-terrier, AKC parson-russell-terrier |
| `rat-terrier` | small | 10-25 lbs | 12-18 years | high | **moderate-shedding** | E4 S3 | AKC rat-terrier |
| `american-bulldog` | large | **60-100 lbs** | **10-12 years** | **medium** | low-shedding | E3 S2 | AKC american-bulldog |
| `mastiff` | giant | 120-230 lbs | 6-10 years | **medium** | moderate-shedding | E3 S3 | AKC mastiff |
| `cane-corso` | **large** | **Not set by the AKC standard (proportionate to height: 23.5-27.5 inches)** | 9-12 years | **high** | low-shedding | E4 S2 | AKC cane-corso |
| `bernese-mountain-dog` | giant | 70-115 lbs | 7-10 years | **high** | heavy-shedding | E4 S5 | AKC bernese-mountain-dog |
| `greyhound` | large | 60-70 lbs | **10-13 years** | **high** | low-shedding | E4 S2 | AKC greyhound |
| `whippet` | medium | 25-40 lbs | 12-15 years | **high** | low-shedding | E4 S2 | AKC whippet |
| `bichon-frise` | small | 12-18 lbs | 14-15 years | **high** | low-shedding | E4 S1 | AKC bichon-frise |
| `cavalier-king-charles-spaniel` | small | 13-18 lbs | **12-15 years** | medium | **low-shedding** | E3 S2 | AKC cavalier-king-charles-spaniel |
| `miniature-pinscher` | small | 8-10 lbs | 12-16 years | high | **moderate-shedding** | E5 S3 | AKC miniature-pinscher |
| `schnauzer` | **varies** | **Miniature 11-20 lbs; standard 30-50 lbs; giant 55-95 lbs** | **10-16 years** | **high** | **moderate-shedding** | E3 S3 / E3 S1 / E5 S2 | AKC miniature-schnauzer, AKC standard-schnauzer, AKC giant-schnauzer |
| `shar-pei` | **large** | 45-60 lbs | 8-12 years | **medium** | **moderate-shedding** | E3 S3 | AKC chinese-shar-pei |
| `weimaraner` | large | 55-90 lbs | 10-13 years | high | **moderate-shedding** | E5 S3 | AKC weimaraner |
| `vizsla` | **large** | **44-60 lbs** | **12-14 years** | high | **moderate-shedding** | E5 S3 | AKC vizsla |
| `basset-hound` | **large** | 40-65 lbs | 12-13 years | low | **low-shedding** | E2 S2 | AKC basset-hound |
| `bloodhound` | **giant** | 80-110 lbs | 10-12 years | medium | moderate-shedding | E3 S3 | AKC bloodhound |
| `akita` | **giant** | 70-130 lbs | **10-14 years** | **high** | **moderate-shedding** | E4 S3 | AKC akita |
| `chow-chow` | **large** | 45-70 lbs | 8-12 years | **medium** | **moderate-shedding** | E3 S3 | AKC chow-chow |
| `dalmatian` | large | 45-70 lbs | 11-13 years | high | heavy-shedding | E4 S4 | AKC dalmatian |
| `collie` | large | 50-75 lbs | 12-14 years | medium | **moderate-shedding** | E3 S3 | AKC collie |
| `shetland-sheepdog` | small | 15-25 lbs | 12-14 years | high | **moderate-shedding** | E4 S3 | AKC shetland-sheepdog |
| `havanese` | small | 7-13 lbs | 14-16 years | medium | low-shedding | E3 S2 | AKC havanese |
| `saint-bernard` | giant | 120-180 lbs | 8-10 years | **medium** | **moderate-shedding** | E3 S3 | AKC st-bernard |
| `belgian-malinois` | large | 40-80 lbs | 14-16 years | high | moderate-shedding | E4 S3 | AKC belgian-malinois |
| `black-mouth-cur` | large | **35 lbs and up (female), 40 lbs and up (male)** | **Not listed** | **varies** | **varies** | none | UKC black-mouth-cur |
| `shiba-inu` | small | 17-23 lbs | 13-16 years | medium | **moderate-shedding** | E3 S3 | AKC shiba-inu |
| `goldendoodle` | **varies** | **Varies** | **Varies** | **varies** | **varies** | none | none |

Notes on single entries:

- `pit-bull-terrier`: Not one registry breed. Range spans the AKC Staffordshire Bull Terrier (24-38 lbs) and American Staffordshire Terrier (40-70 lbs); the UKC American Pit Bull Terrier standard gives 30-60 lbs, inside that range.
- `boxer`: AKC: males 65-80 lbs, females about 15 lbs less.
- `beagle`: Two varieties. Size follows the AKC page, which classes the breed as small.
- `dachshund`: Two sizes; both sit mostly under 25 lbs.
- `poodle`: Three sizes.
- `mixed-breed`: Not a breed. No reference applies.
- `shepherd-mix`: Not a breed. No reference applies.
- `hound`: A group of breeds, not one breed. No single reference applies.
- `terrier-mix`: Not a breed. No reference applies.
- `french-bulldog`: AKC gives an upper limit only and classes the breed as small.
- `corgi`: Two breeds. AKC life expectancy: Pembroke 12-13, Cardigan 12-15.
- `cocker-spaniel`: Midpoint is exactly 25 lbs, the lower edge of medium.
- `bulldog`: AKC: 50 lbs male, 40 lbs female.
- `great-pyrenees`: AKC gives minimums only and classes the breed as extra large.
- `catahoula-leopard-dog`: AKC Foundation Stock Service page.
- `jack-russell-terrier`: Spans the AKC Russell Terrier (9-15 lbs, 12-14 years) and Parson Russell Terrier (13-17 lbs, 13-15 years).
- `american-bulldog`: AKC Foundation Stock Service page.
- `cane-corso`: No weight in the AKC standard. Size follows the AKC page, which classes the breed as large.
- `schnauzer`: Three breeds. AKC life expectancy: miniature 12-15, standard 13-16, giant 10-13.
- `basset-hound`: Short but heavy: large by weight.
- `black-mouth-cur`: Not an AKC breed. The UKC standard gives minimum weights only and no life expectancy. Size is my judgement from those minimums; energy and shedding have no reference.
- `shiba-inu`: AKC: 23 lbs male, 17 lbs female.
- `goldendoodle`: A cross, not a registry breed. No reference applies.

### Text edits per breed

Rules applied, so the CPO can accept them as a set:

- **R1.** No statement about how common a breed is in rescue, where, or why
  dogs are given up. Nothing in the product supports one.
- **R2.** No urging to set alerts.
- **R3.** No price comparisons with buying a dog.
- **R4.** No allergy claims. "Allergy-conscious homes" becomes "Low-shedding
  households" where the AKC shedding score is 1 or 2, and is removed
  otherwise.
- **R5.** No superlative stated as fact.
- **R6.** Text must not contradict the new size, energy or shedding label.

Apply exactly these edits. Unchanged: `terrier-mix`.

**`labrador-retriever`**

- `summary` becomes: "Labrador Retrievers are friendly, food-motivated dogs that tend to be forgiving of first-time owners. They need real daily exercise to stay out of trouble, and most love water and a game of fetch."

**`pit-bull-terrier`**

- `summary` becomes: "Pit bull type dogs are usually affectionate, goofy and strongly attached to their people. The label covers several breeds and many mixes, so individual dogs vary a great deal. Some do best as the only dog in the home."

**`german-shepherd`**

- `summary` becomes: "German Shepherds are loyal, intelligent working dogs that bond closely with their people. They reward owners who give them a job, daily exercise and consistent training."

**`chihuahua`**

- `summary` becomes: "Chihuahuas are devoted, portable and long-lived small dogs. Many are more confident than their size suggests, and they do best with gentle handling and a warm place to sleep."
- `goodFor`: remove "Low-exercise lifestyles"

**`golden-retriever`**

- `summary` becomes: "Golden Retrievers are gentle, eager to please and known for their patience with children. They need daily exercise and regular brushing, and they like to be included in family life."
- `considerations`: remove "Purebreds are in high demand in rescue"

**`boxer`**

- `summary` becomes: "Boxers are playful, clownish, and protective of their families. They stay puppy-like well into adulthood and love to be in the middle of everything."

**`beagle`**

- `summary` becomes: "Beagles are merry, sturdy scent hounds that get along with nearly everyone, dogs and children included. Their nose rules their world, so a secure yard and leash are essential."
- `goodFor`: replace "Moderate-activity households" with "Active households"

**`husky`**

- `summary` becomes: "Huskies are striking, independent, and built to run for hours. Their exercise needs and talent for escape surprise many owners. For runners, hikers, and people in cooler climates, a Husky can be an extraordinary companion."

**`border-collie`**

- `summary` becomes: "Border Collies are exceptionally bright herding dogs, and they need an outlet for it. They excel at agility, herding, frisbee, and any job you can invent. Without one, they invent their own, which rarely goes well."

**`australian-shepherd`**

- `considerations`: replace "Heavy shedding and regular grooming" with "Sheds and needs regular grooming"

**`dachshund`**

- `summary` becomes: "Dachshunds are brave, comic, and stubborn in equal measure. They come in standard and miniature sizes with smooth, wire, or long coats. They are devoted lap dogs who still think of themselves as badger hunters."
- `goodFor`: replace "Low-to-moderate activity" with "Moderate activity"

**`shih-tzu`**

- `summary` becomes: "Shih Tzus were bred purely for companionship and it shows: they are affectionate, adaptable, and happy on a lap. Their coat needs regular grooming or a short puppy cut."
- `goodFor`: replace "Allergy-conscious homes" with "Low-shedding households"
- `goodFor`: remove "Low-exercise households"

**`poodle`**

- `summary` becomes: "Poodles are clever, athletic dogs that shed very little. They come in toy, miniature, and standard sizes, and they are quick learners who love to work with their people."
- `goodFor`: replace "Allergy-conscious homes" with "Low-shedding households"

**`yorkshire-terrier`**

- `summary` becomes: "Yorkies are tiny dogs with big terrier personalities. They are bold, affectionate, and portable enough for city life, and their long coat needs regular grooming."
- `goodFor`: replace "Allergy-conscious homes" with "Low-shedding households"

**`rottweiler`**

- `summary` becomes: "Rottweilers are calm, confident guardians who are surprisingly silly with their own families. They are steady, trainable dogs that do best with a clear leader and early socialization."

**`great-dane`**

- `summary` becomes: "Great Danes are patient, affectionate giants that like to be close to their people. They need daily exercise and plenty of room, and everything about them is bigger, from food bills to beds."
- `goodFor`: remove "People who want a mellow dog"

**`doberman-pinscher`**

- `goodFor`: remove "Low-shedding households"

**`australian-cattle-dog`**

- `summary` becomes: "Heelers are tough, tireless, and fiercely loyal to one person or family. Give them a job and they will work at it all day, and without one they find their own."

**`mixed-breed`**

- `summary` becomes: "Mixed breed dogs come in every size, coat and temperament. Without a breed stereotype to lean on, you get to meet the individual dog in front of you. DogYenta's free matching can help you sort through them."
- `goodFor`: remove "Budget-conscious adopters"
- `goodFor`: replace "Health-conscious adopters" with "Adopters open to meeting the individual dog"

**`shepherd-mix`**

- `summary` becomes: "Shepherd mix is a broad label that covers a huge range of dogs. Many are smart, loyal and somewhat watchful, and most enjoy having a job. Meet the individual dog, because the label says little about size or coat."
- `considerations`: replace "Moderate to heavy shedding" with "Coat and shedding vary"

**`hound`**

- `summary` becomes: "Hounds and hound mixes are typically easygoing, affectionate and sociable with other dogs. Expect a loud, musical voice and a nose that leads the way, so a leash or a secure fence matters."

**`boston-terrier`**

- `summary` becomes: "Boston Terriers are the American gentleman: tuxedo-coated, friendly, and compact enough for any apartment. They are lively and usually good with kids."

**`french-bulldog`**

- `summary` becomes: "French Bulldogs are affectionate, comic companions that are happy with indoor life and short walks. Their flat faces make heat and hard exercise risky, so ask the rescue what is known about a dog's breathing, skin and spine."
- `goodFor`: remove "Low-activity households"

**`pug`**

- `summary` becomes: "Pugs are cheerful, sociable clowns who live to be with their people. They fit easily into apartments and do not need long runs, but they do need company."
- `goodFor`: remove "Low-exercise households"

**`maltese`**

- `summary` becomes: "The Maltese is a gentle, playful lap dog with a silky white coat and a fearless little heart. They shed very little and suit small homes."
- `goodFor`: replace "Allergy-conscious homes" with "Low-shedding households"

**`pomeranian`**

- `summary` becomes: "Pomeranians are bright, bold, and endlessly curious little dogs with a fox-like face and a plush double coat. They are alert watchdogs in a tiny package."
- `considerations`: replace "Heavy shedding for their size" with "Thick double coat needs regular brushing"

**`corgi`**

- `summary` becomes: "Corgis are big dogs on short legs: smart, bossy, and hilarious. There are two breeds, the Pembroke and the Cardigan, and both have a strong herding drive. They are devoted family dogs who love a routine."

**`cocker-spaniel`**

- `summary` becomes: "Cocker Spaniels are sweet, soft-eyed companions who love to be near their people. They enjoy walks and play, and their coat and ears need regular care."
- `goodFor`: replace "Moderate-activity households" with "Active households"

**`bulldog`**

- `summary` becomes: "Bulldogs are calm, courageous, and deeply attached to their families. They are usually gentle with children and happy with short walks, and their flat faces make heat and hard exercise risky."
- `goodFor`: remove "Low-activity households"

**`great-pyrenees`**

- `summary` becomes: "Great Pyrenees are serene, independent livestock guardians who are gentle with children and small animals. They prefer cool weather and a yard to patrol."
- `considerations`: replace "Heavy shedding, big coat" with "Thick double coat that sheds"

**`catahoula-leopard-dog`**

- `summary` becomes: "Catahoulas are Louisiana's state dog: striking, merle-coated hunters and herders with pale eyes and serious drive. They need a job, a leader, and a lot of room to run."

**`jack-russell-terrier`**

- `summary` becomes: "Jack Russells are small terriers with a great deal of energy. They are smart, fearless, and endlessly entertaining for owners who can keep up. They are not lap dogs."

**`rat-terrier`**

- `summary` becomes: "Rat Terriers are affectionate, sturdy little farm dogs who are calmer than most terriers indoors. They are easy to groom and tend to live a long time."
- `goodFor`: remove "Low-shedding households"

**`american-bulldog`**

- `summary` becomes: "American Bulldogs are athletic, confident working dogs with a soft spot for their families. They are powerful and protective yet goofy at home. They do best with experienced owners who provide structure."

**`mastiff`**

- `summary` becomes: "Mastiffs are massive, dignified, and gentle with their families. They want to be near their people and need room, a moderate daily walk and an owner ready for their size."

**`cane-corso`**

- `summary` becomes: "The Cane Corso is an Italian guardian breed that is imposing, intelligent, and devoted to its family. They require an experienced, confident owner and early socialization."

**`bernese-mountain-dog`**

- `summary` becomes: "Berners are big, gentle, tri-colored sweethearts who tend to adore children and cold weather. They like a daily outing and are happy to hike on weekends."

**`greyhound`**

- `summary` becomes: "Greyhounds are quiet, gentle sprinters that are calm indoors between bursts of running. They need a soft bed, a coat in cold weather and a safe, fenced place to run."
- `goodFor`: replace "Allergy-conscious homes" with "Low-shedding households"

**`whippet`**

- `summary` becomes: "Whippets are sleek, sweet, quiet dogs that are calm at home and rockets in the yard. They are affectionate and usually gentle with children."

**`bichon-frise`**

- `summary` becomes: "Bichons are cheerful, fluffy, low-shedding companions that tend to love everyone they meet. They are playful, and their coat needs regular professional grooming."
- `goodFor`: replace "Allergy-conscious homes" with "Low-shedding households"

**`cavalier-king-charles-spaniel`**

- `summary` becomes: "Cavaliers are gentle, affectionate companion dogs that are happy to match your pace, whether that is a hike or a nap. Most get along well with children and other pets."

**`miniature-pinscher`**

- `summary` becomes: "Min Pins are the "King of Toys": fearless, energetic, and full of swagger. They are easy to groom and fit well in apartments as long as they get daily play."

**`schnauzer`**

- `summary` becomes: "Schnauzers are spirited, bearded, and smart as a whip. They come in miniature, standard and giant sizes, which differ a lot in weight and exercise needs. They are alert watchdogs who love having a routine."
- `goodFor`: remove "Allergy-conscious homes"
- `goodFor`: replace "Apartments" with "Apartments (miniature)"

**`shar-pei`**

- `summary` becomes: "Shar-Peis are calm, independent, and quietly devoted to their families. Their wrinkles and hippo face make them unmistakable, and they tend to be reserved with strangers."
- `goodFor`: remove "Low-exercise homes"

**`weimaraner`**

- `summary` becomes: "Weimaraners are silver-coated athletes who want to be with you every second of the day. They are brilliant, affectionate, and tireless. They need a great deal of exercise and company."

**`vizsla`**

- `summary` becomes: "Vizslas are affectionate, sensitive velcro dogs with boundless energy and a gorgeous rust coat. They excel as running partners and family dogs when they get enough exercise."

**`basset-hound`**

- `summary` becomes: "Bassets are laid-back, lovable, and stubborn in the sweetest way. They are usually good with kids and other dogs and do not need much exercise. Their long ears and sad eyes hide a cheerful temperament."
- `considerations`: replace "Drool and shedding" with "Drool"

**`bloodhound`**

- `summary` becomes: "Bloodhounds are gentle, affectionate giants with a famously keen nose. They are usually patient with children and tolerant of other pets. They need a securely fenced yard, because once on a scent they will not stop."

**`akita`**

- `summary` becomes: "Akitas are dignified, quiet, and intensely loyal to their family. They are clean, cat-like dogs that are naturally reserved with strangers. They do best with experienced owners."
- `goodFor`: replace "People who want a calm, loyal dog" with "People who want a loyal dog"
- `considerations`: replace "Heavy seasonal shedding" with "Sheds seasonally"

**`chow-chow`**

- `summary` becomes: "Chows are serious, cat-like dogs with lion manes and blue-black tongues. They are clean, quiet, and deeply loyal to their family while aloof with everyone else."

**`dalmatian`**

- `summary` becomes: "Dalmatians were bred to run alongside carriages for miles, and they still want to. They are outgoing, playful, and great running partners. Their energy is easy to underestimate."

**`collie`**

- `summary` becomes: "Collies are a classic family dog: gentle, devoted, and attentive to children. They are easier to live with than most herding breeds and love a daily walk and a family to watch over."

**`shetland-sheepdog`**

- `summary` becomes: "Shelties are bright, sensitive, and eager to please, basically a Collie in a small package. They excel at obedience and agility and love a family routine. Many are shy at first and respond best to gentle handling."

**`havanese`**

- `summary` becomes: "Havanese are cheerful, sociable, and adaptable little dogs from Cuba. They are low-shedding, usually great with kids, and happy in apartments."
- `goodFor`: replace "Allergy-conscious homes" with "Low-shedding households"

**`saint-bernard`**

- `summary` becomes: "Saint Bernards are patient, gentle giants who are known for being good with children. They are calm indoors and happiest in cool climates, and they need space."

**`belgian-malinois`**

- `summary` becomes: "Malinois are elite working dogs: fast, intense, and brilliant. They need far more work and training than most homes can give. For experienced handlers with a job in mind, they are an outstanding partner."

**`black-mouth-cur`**

- `summary` becomes: "Black Mouth Curs are hardworking Southern farm dogs that are loyal, protective, and gentle with their own family. They need exercise and a job but are easygoing at home."

**`shiba-inu`**

- `summary` becomes: "Shibas are fox-like, fastidious, and famously independent. They are clean, quiet, and bold, with a personality more cat than dog."
- `considerations`: replace "Heavy seasonal shedding" with "Sheds seasonally"

**`goldendoodle`**

- `summary` becomes: "Goldendoodles and other doodle mixes are usually friendly, social and quick to learn. Coat type and shedding vary from dog to dog, so do not count on a low-shedding coat. They do best with daily exercise, regular grooming and plenty of company."
- `goodFor`: remove "Allergy-conscious homes"

### C1: health statements kept by default, not checked against a source

- `labrador-retriever`: "Prone to weight gain"
- `golden-retriever`: "Prone to certain cancers and hip issues"
- `dachshund`: "Back problems mean no jumping off furniture"
- `shih-tzu`: "Eye and breathing issues due to flat face"
- `doberman-pinscher`: "Heart conditions are common in the breed"
- `boston-terrier`: "Eyes are prone to injury"
- `french-bulldog`: "Breathing, skin, and spine problems are common"
- `pug`: "Prone to obesity and breathing issues"
- `pomeranian`: "Delicate bones"
- `corgi`: "Prone to obesity and back problems"
- `cocker-spaniel`: "Prone to ear infections and eye issues"
- `bulldog`: "Heat intolerance and breathing issues"
- `greyhound`: "Sensitive to anesthesia"
- `bichon-frise`: "Separation anxiety if left alone a lot"
- `cavalier-king-charles-spaniel`: "Heart disease is very common in the breed"
- `schnauzer`: "Prone to pancreatitis, watch the diet"
- `shar-pei`: "Skin and eye issues require attention"
- `weimaraner`: "Severe separation anxiety is common"
- `basset-hound`: "Prone to obesity and back issues"
- `dalmatian`: "Deafness is common in the breed"
- `collie`: "Sensitive to certain medications (MDR1 gene)"
- `havanese`: "Separation anxiety"
