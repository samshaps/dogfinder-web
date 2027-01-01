import { organisationName } from '@/lib/listing-attribution';
import { httpUrl } from '@/lib/seo/safe-url';

/**
 * The organisation a dog belongs to, linked to the organisation's own website
 * when the listing gives one.
 */
export default function OrganisationName({
  shelter,
  className,
}: {
  shelter?: { name?: string; url?: string } | null;
  className?: string;
}) {
  const name = organisationName(shelter?.name);
  if (!name) return null;
  const url = httpUrl(shelter?.url);
  return url ? (
    <a href={url} target="_blank" rel="noopener noreferrer nofollow" className={`${className ?? ''} underline underline-offset-2`.trim()}>
      {name}
    </a>
  ) : (
    <span className={className}>{name}</span>
  );
}
