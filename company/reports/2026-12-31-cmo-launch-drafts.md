# Launch drafts — NOT POSTED

**From:** CMO, 2026-12-31. **Status: drafts for Sam to edit, post or
discard.** Nothing here has been sent anywhere. Each post needs Sam's
approval on its own (GOVERNANCE.md, item 3).

## Before any of these goes out

- The alert email has run clean and the scorecard exists, so the visits can
  be read.
- Site basics are live: one host, page titles, a privacy page. Readers of
  these venues look.
- The CTO has said what the daily AI limit allows. After it is reached,
  visitors see matches without written reasons.
- Every claim below is checked again against the product on the day. Facts
  marked [CHECK] are ones I read in company files and did not verify myself.
- Links use the tags in `2026-12-31-cmo-campaign-tags.md`.

These are written in the first person because they only work in Sam's own
voice. Sam should rewrite freely; the structure matters more than my words.

---

## 1. Show HN

**Venue rules I am relying on (Sam to confirm on the day):** the title
starts "Show HN:", the thing can be tried without signing up, the maker is
present to answer, and no one is asked to upvote.

**Title**

> Show HN: DogYenta – rescue dog search that explains why each dog fits you

**Link**

`https://www.dogyenta.com/?utm_source=hackernews&utm_medium=community&utm_campaign=2027-02-launch`

**First comment**

> I built DogYenta because looking for a rescue dog meant scrolling
> hundreds of listings that all say "sweet and loving". You tell it about
> your home, schedule and what you want; it searches shelter and rescue
> listings near your ZIP code, ranks them, and writes a short explanation
> for the top matches.
>
> How it works:
>
> - Listings come from RescueGroups.org. I don't host dogs or take part in
>   adoptions; every dog links to the organization that has it.
> - Ranking is ordinary scoring code, not a language model: your stated
>   preferences count for more than ones inferred from free text, and breed
>   tendencies fill gaps when a listing says nothing.
> - A language model writes the "why" for the top three only, from what the
>   scoring matched. If it has nothing to go on, the page says so rather
>   than inventing a reason.
> - Searching is free and needs no account. There is a paid plan
>   ($9.99/month) that emails new matches for a saved search.
>
> What is not solved:
>
> - Shelter data is messy. Roughly one listing in five has no working link
>   to the dog, so those cards show the organization to contact instead.
> - Breed labels on shelter dogs are often guesses, so anything inferred
>   from breed is a tendency at best.
> - A subscription is an odd fit for something people do once. I'd like to
>   hear how others would charge for this, or whether they would.
>
> Stack: Next.js on Vercel, Supabase, Stripe, OpenAI. [CHECK] Happy to
> answer anything, including what went wrong.

**Optional paragraph, only if Sam wants to tell this part:**

> Since December the project has also been an experiment in running a small
> product with AI agents in defined roles, with me approving anything that
> ships, spends or goes public. The operating files are in the repository.

---

## 2. LinkedIn post (Sam's profile)

`https://www.dogyenta.com/?utm_source=linkedin&utm_medium=social&utm_campaign=2027-02-launch`

> When I was looking for a rescue dog, every listing said the same thing.
> So I built the tool I wanted: DogYenta.
>
> You describe your life. It searches shelter and rescue listings near you,
> ranks them, and tells you in plain words why the top matches fit, and
> where they might not.
>
> Three things I cared about more than features:
>
> 1. It never claims more than it knows. If there is no good reason to
>    show, it says so.
> 2. It sends you to the rescue. DogYenta takes no part in the adoption.
> 3. It runs without me: alerts, limits on AI cost, monitoring.
>
> It is live and free to search. I'd value blunt feedback, especially from
> anyone who has adopted or works in rescue: [link]

Under 150 words on purpose. One image: a real result card with its written
reason, taken by Sam from a real search, with no personal data in view.

---

## 3. Directory listing text

For free AI-tool directories that accept a listing without payment. One
`utm_source` per directory, `utm_medium=directory`.

- **Name:** DogYenta
- **One line (under 60 characters):** Rescue dog search that explains each match
- **Short description (under 160 characters):** Describe your home and
  lifestyle; DogYenta ranks adoptable shelter dogs near you and explains
  why the top matches fit.
- **Long description:** DogYenta searches shelter and rescue listings near
  a US ZIP code and ranks them against what you tell it about your home,
  schedule and experience. Its top matches come with a short written reason.
  Searching is free with no account. A paid plan emails new matches for a
  saved search. DogYenta does not handle adoptions; each dog links to the
  organization that has it.
- **Category:** Pets, or Lifestyle. **Pricing:** Free; paid plan
  $9.99/month. **Region:** United States.

Do not accept "featured" or paid placement offers; those are spending and
need Sam.

---

## 4. Community reply (Reddit, Facebook groups)

Only where the community's rules allow mentioning your own project, only in
reply to someone asking how to find a dog that fits, and only from Sam's own
account with the connection stated. Never as a new promotional thread.

> A few things that helped me: search by what your days actually look like
> rather than by breed, ask the rescue what the foster has seen at home, and
> treat breed labels on shelter dogs as a guess.
>
> Disclosure: I built a free tool for the first part. You describe your
> home and schedule and it ranks adoptable dogs near your ZIP and says why.
> No account needed. Happy to hear where it gets things wrong: [link with
> `utm_source=reddit&utm_medium=community&utm_content=<subreddit>`]

If a moderator objects, the post comes down and that community is not
tried again.

---

## What I could not check

- Each venue's current rules; they change, and Sam should read them on the
  day.
- The "one in five" link figure is the CPO's measurement of 200 listings on
  31 December; it should be re-measured before it is quoted.
- That a search needs no account on the day of posting.
