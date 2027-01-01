/**
 * Rules from the listings provider's terms that apply wherever a dog is shown:
 * pages, search results and alert emails.
 *
 *  - Every dog is shown with the name of the organisation it belongs to, linked
 *    to the organisation's website when the provider gives one. A listing with
 *    no organisation name is not shown at all.
 *  - An organisation can be removed from the site on request, without a code
 *    change, by adding its id to RESCUEGROUPS_BLOCKED_ORG_IDS and redeploying.
 *  - The credit for the listings reads "Powered by RescueGroups.org" and links
 *    to the provider's main site.
 */

export const LISTINGS_CREDIT_TEXT = 'Powered by RescueGroups.org';
export const LISTINGS_CREDIT_URL = 'https://rescuegroups.org/';

/** The environment variable that holds the blocked organisation ids, comma-separated. */
export const BLOCKED_ORGS_ENV = 'RESCUEGROUPS_BLOCKED_ORG_IDS';

/** Names that stand in for a missing organisation name. None of them is ever shown. */
const PLACEHOLDER_NAMES = new Set(['unknown shelter', 'local shelter', 'local rescue', 'unknown', 'n/a']);

/** The organisation's name, or null when it is missing or a placeholder. */
export function organisationName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if (!name || PLACEHOLDER_NAMES.has(name.toLowerCase())) return null;
  return name;
}

/** The blocked organisation ids, read from the environment each time it is asked. */
export function blockedOrgIds(): Set<string> {
  return new Set(
    (process.env[BLOCKED_ORGS_ENV] ?? '')
      .split(/[\s,;]+/)
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

/** The blocklist as one stable string, for use in a cache key. */
export function blockedOrgIdsKey(): string {
  return [...blockedOrgIds()].sort().join(',');
}

type WithShelter = { shelter?: { id?: unknown; name?: unknown } | null };

/** Why a listing may not be shown, or null when it may. */
export function whyNotListable(dog: WithShelter, blocked: Set<string> = blockedOrgIds()): 'no-organisation-name' | 'blocked-organisation' | null {
  const id = dog.shelter?.id;
  if (id !== undefined && id !== null && blocked.has(String(id))) return 'blocked-organisation';
  if (!organisationName(dog.shelter?.name)) return 'no-organisation-name';
  return null;
}

/**
 * The listings that may be shown, and how many were dropped for each reason.
 * The counts are numbers only: nothing about a dog or an organisation.
 */
export function keepListable<T extends WithShelter>(dogs: T[]): { kept: T[]; noOrganisationName: number; blockedOrganisation: number } {
  const blocked = blockedOrgIds();
  const kept: T[] = [];
  let noOrganisationName = 0;
  let blockedOrganisation = 0;
  for (const dog of dogs) {
    const reason = whyNotListable(dog, blocked);
    if (reason === 'no-organisation-name') noOrganisationName++;
    else if (reason === 'blocked-organisation') blockedOrganisation++;
    else kept.push(dog);
  }
  return { kept, noOrganisationName, blockedOrganisation };
}
