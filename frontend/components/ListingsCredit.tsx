import { LISTINGS_CREDIT_TEXT, LISTINGS_CREDIT_URL } from '@/lib/listing-attribution';

/** The credit shown wherever listings are shown, linked to the provider's main site. */
export default function ListingsCredit({ className = 'caption mt-3' }: { className?: string }) {
  return (
    <p className={className}>
      <a href={LISTINGS_CREDIT_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
        {LISTINGS_CREDIT_TEXT}
      </a>
    </p>
  );
}
