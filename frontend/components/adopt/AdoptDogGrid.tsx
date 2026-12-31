import Link from 'next/link';
import type { AdoptListings } from '@/lib/seo/listings';
import AdoptDogCard from './AdoptDogCard';
import ListingsCredit from '@/components/ListingsCredit';

export default function AdoptDogGrid({
  listings,
  emptyHeading,
  emptyBody,
  unnarrowedHeading = 'We couldn\u2019t narrow the listings for this page just now.',
  findHref = '/find',
}: {
  listings: AdoptListings;
  emptyHeading: string;
  emptyBody: string;
  /** Shown when the provider returned dogs and none matched the page. */
  unnarrowedHeading?: string;
  /** The search form's address, with a ZIP code or breed filled in where the page has one. */
  findHref?: string;
}) {
  if (!listings.ok) {
    return (
      <div className="card p-6 text-center">
        <p className="text-slate-700 font-medium">We couldn&apos;t load listings just now.</p>
        <p className="body-text mt-1">
          Please try again in a few minutes, or{' '}
          <Link href={findHref} className="text-primary underline underline-offset-2">
            run a search
          </Link>{' '}
          to see dogs near you.
        </p>
      </div>
    );
  }

  if (listings.couldNotNarrow) {
    // Dogs came back but none matched this page, so it cannot say that none are listed.
    return (
      <div className="card p-6 text-center">
        <p className="text-slate-700 font-medium">{unnarrowedHeading}</p>
        <p className="body-text mt-1">
          <Link href={findHref} className="text-primary underline underline-offset-2">
            Run a search
          </Link>{' '}
          to see dogs near you.
        </p>
      </div>
    );
  }

  if (listings.dogs.length === 0) {
    return (
      <div className="card p-6 text-center">
        <p className="text-slate-700 font-medium">{emptyHeading}</p>
        <p className="body-text mt-1">{emptyBody}</p>
        <Link href="/pricing" className="btn-primary-sm mt-4">
          See Pro email alerts
        </Link>
      </div>
    );
  }

  return (
    <>
      <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4" aria-label="Adoptable dogs">
        {listings.dogs.map((dog) => (
          <li key={dog.id}>
            <AdoptDogCard dog={dog} />
          </li>
        ))}
      </ul>
      <ListingsCredit />
    </>
  );
}
