import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  COAT_LABEL,
  ENERGY_LABEL,
  SIZE_LABEL,
  getBreedBySlug,
  getPopularBreeds,
} from '@/lib/seo/breeds';
import { breedPageState, getAdoptListings } from '@/lib/seo/listings';
import { adoptPageMetadata, findHref } from '@/lib/seo/site';
import { breadcrumbJsonLd, collectionPageJsonLd, faqJsonLd } from '@/lib/seo/structured-data';
import {
  BREED_FACTS_NOTE,
  breedFaqs,
  breedTemperamentChips,
  breedWeightAndLifespan,
} from '@/lib/seo/adopt-content';
import JsonLd from '@/components/adopt/JsonLd';
import Breadcrumbs from '@/components/adopt/Breadcrumbs';
import AdoptDogGrid from '@/components/adopt/AdoptDogGrid';
import AdoptCta from '@/components/adopt/AdoptCta';
import LinkChips from '@/components/adopt/LinkChips';

// How often a page is rebuilt. The listings inside it are fetched at most once a day
// (ADOPT_LISTINGS_REVALIDATE_SECONDS); the page is rebuilt hourly so that a page built
// while the provider was failing does not stay failed, and unindexed, for a whole day.
// Next.js needs a literal here.
export const revalidate = 3600;
export const dynamicParams = true;
// Room to build and store the "couldn't load" page when the provider is slow (it is cut off after 8 seconds).
export const maxDuration = 30;

export function generateStaticParams() {
  // Built on first request and then cached, so the build makes no calls to the listings provider.
  // Addresses that are not a listed breed never get here: the middleware answers them.
  return [];
}

type Params = { breed: string };

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { breed: slug } = await params;
  const breed = getBreedBySlug(slug);
  if (!breed) return {};
  const listings = await getAdoptListings(breed);
  return adoptPageMetadata({
    title: `${breed.plural} for Adoption`,
    description: `Meet adoptable ${breed.plural} from shelters and rescues across the US. ${breed.summary.split('. ')[0]}. Updated daily.`,
    path: `/adopt/${breed.slug}`,
    // A page built without its listings is kept out of the index until it is rebuilt.
    state: breedPageState(listings),
  });
}

export default async function BreedPage({ params }: { params: Promise<Params> }) {
  const { breed: slug } = await params;
  const breed = getBreedBySlug(slug);
  if (!breed) notFound();

  const listings = await getAdoptListings(breed);
  const path = `/adopt/${breed.slug}`;
  const crumbs = [
    { name: 'Home', path: '/' },
    { name: 'Adopt', path: '/adopt' },
    { name: breed.plural, path },
  ];
  const faqs = breedFaqs(breed);
  const chips = breedTemperamentChips(breed);
  // The search form, with this breed already filled in.
  const searchHref = findHref({ breed: breed.keyword });
  const relatedBreeds = getPopularBreeds()
    .filter((b) => b.slug !== breed.slug)
    .slice(0, 12)
    .map((b) => ({ label: b.plural, href: `/adopt/${b.slug}` }));

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8 section-gap-lg">
      <JsonLd
        data={[
          breadcrumbJsonLd(crumbs),
          collectionPageJsonLd({
            name: `${breed.plural} for adoption`,
            description: breed.summary,
            path,
            dogs: listings.dogs,
          }),
          faqJsonLd(faqs),
        ]}
      />

      <header className="text-measure-wide">
        <Breadcrumbs crumbs={crumbs} />
        <h1 className="headline">{breed.plural} for Adoption</h1>
        <p className="subhead mt-3">{breed.summary}</p>
        <dl className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div className="card p-3">
            <dt className="caption">Size</dt>
            <dd className="font-medium text-slate-800">{SIZE_LABEL[breed.size]}</dd>
          </div>
          <div className="card p-3">
            <dt className="caption">Energy</dt>
            <dd className="font-medium text-slate-800">{ENERGY_LABEL[breed.energy]}</dd>
          </div>
          <div className="card p-3">
            <dt className="caption">Coat</dt>
            <dd className="font-medium text-slate-800">{COAT_LABEL[breed.coat]}</dd>
          </div>
          <div className="card p-3">
            <dt className="caption">Weight · Lifespan</dt>
            <dd className="font-medium text-slate-800">
              {breedWeightAndLifespan(breed)}
            </dd>
          </div>
        </dl>
        <p className="caption mt-3">{BREED_FACTS_NOTE}</p>
        {chips.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2" aria-label="Typical temperament">
            {chips.map((chip) => (
              <li key={chip} className="rounded-full bg-blue-50 text-blue-800 px-3 py-1 text-sm">
                {chip}
              </li>
            ))}
          </ul>
        )}
      </header>

      <section aria-labelledby="listings-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <h2 id="listings-heading" className="text-2xl font-bold text-slate-900">
            Adoptable {breed.plural}
          </h2>
          {listings.ok && listings.dogs.length > 0 && (
            // Only what is shown is counted: the provider's total can include other breeds.
            <p className="caption">Showing {listings.dogs.length} · updated daily</p>
          )}
        </div>
        <AdoptDogGrid
          listings={listings}
          emptyHeading={`No ${breed.plural} are currently listed.`}
          unnarrowedHeading={`We couldn\u2019t narrow today\u2019s listings to ${breed.plural}.`}
          emptyBody="Try a search by ZIP code to see dogs near you. With DogYenta Pro, a paid plan, you can save your preferences and get new matches by email."
          findHref={searchHref}
        />
        <p className="caption mt-3">
          Looking somewhere specific?{' '}
          <Link href={searchHref} className="text-primary underline underline-offset-2">
            Search by ZIP code
          </Link>{' '}
          to see dogs near you.
        </p>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-6" aria-labelledby="fit-heading">
        <div className="card card-padding">
          <h2 id="fit-heading" className="text-xl font-semibold text-slate-900 mb-3">
            Who {breed.plural} often suit
          </h2>
          <ul className="list-disc pl-5 body-text space-y-1">
            {breed.goodFor.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </div>
        <div className="card card-padding">
          <h2 className="text-xl font-semibold text-slate-900 mb-3">Before you adopt a {breed.name}</h2>
          <ul className="list-disc pl-5 body-text space-y-1">
            {breed.considerations.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      </section>

      <AdoptCta findHref={searchHref} />

      <section aria-labelledby="faq-heading">
        <h2 id="faq-heading" className="text-2xl font-bold text-slate-900 mb-4">
          Adopting a {breed.name}: common questions
        </h2>
        <div className="space-y-4">
          {faqs.map((f) => (
            <details key={f.question} className="card p-4 group">
              <summary className="font-medium text-slate-900 cursor-pointer list-none flex justify-between items-center">
                {f.question}
                <span aria-hidden="true" className="text-slate-400 group-open:rotate-45 transition-transform">
                  +
                </span>
              </summary>
              <p className="body-text mt-2">{f.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <LinkChips id="related-heading" heading="Other breeds people adopt" links={relatedBreeds} />
    </div>
  );
}
