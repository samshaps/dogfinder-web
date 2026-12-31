/**
 * Read the breed pre-filter from an /api/dogs query string.
 *
 * Two names are in use and both must keep working:
 *  - `includeBreeds`: sent by the interactive search (lib/api.ts)
 *  - `breed`: sent by the alert email cron and the test email
 *    (app/api/cron/email-alerts/route.ts, lib/email/service.ts)
 *
 * Reading only one of them silently drops the filter for the other caller.
 */
export function readIncludeBreedsParam(searchParams: URLSearchParams): string[] {
  const seen = new Set<string>();
  const breeds: string[] = [];
  for (const name of ['includeBreeds', 'breed']) {
    for (const value of searchParams.getAll(name)) {
      for (const part of value.split(',')) {
        const breed = part.trim();
        const key = breed.toLowerCase();
        if (breed && !seen.has(key)) {
          seen.add(key);
          breeds.push(breed);
        }
      }
    }
  }
  return breeds;
}
