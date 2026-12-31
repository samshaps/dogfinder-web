/**
 * An address from a listing, or null unless it is a full http or https address.
 * Listings come from outside: an address with no scheme would become a link to
 * a page on this site, and other schemes (data:, javascript:) do not belong in a
 * link, a photo or structured data.
 */
export function httpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}
