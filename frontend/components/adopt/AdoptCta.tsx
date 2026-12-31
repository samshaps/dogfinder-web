import Link from 'next/link';

/** `findHref` is the search form's address, with a ZIP code or breed filled in where the page has one. */
export default function AdoptCta({ findHref = '/find' }: { findHref?: string }) {
  return (
    <section className="card card-padding bg-surface-gradient" aria-labelledby="adopt-cta-heading">
      <h2 id="adopt-cta-heading" className="text-2xl font-bold text-slate-900">
        Let DogYenta find your match
      </h2>
      <p className="body-text mt-2 text-measure">
        Tell us about your home, schedule and experience. DogYenta scores the dogs near you against what you
        tell us and writes up why your top matches fit. Matching is free. DogYenta Pro, a paid plan, emails
        you new matches daily or weekly.
      </p>
      <div className="mt-5 flex flex-col sm:flex-row gap-3">
        <Link href={findHref} className="btn-primary">
          Get matched for free
        </Link>
        <Link href="/pricing" className="btn-ghost">
          See Pro email alerts
        </Link>
      </div>
    </section>
  );
}
