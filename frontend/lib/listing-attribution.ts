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
const PLACEHOLDER_NAMES = new Set([
  'unknown shelter', 'local shelter', 'local rescue', 'unknown', 'n/a', 'na', 'none', 'null', 'undefined', 'tbd',
]);

/** Characters that take no space on screen, so a name made only of them looks empty. */
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/g;

/**
 * The organisation's name on one line, or null when it is missing, a placeholder,
 * or has no letter or digit in it.
 */
export function organisationName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  if (!name || PLACEHOLDER_NAMES.has(name.toLowerCase())) return null;
  if (!/[\p{L}\p{N}]/u.test(name)) return null;
  return name;
}

/** One id in the form ids are compared in: as text, with leading zeros of a number dropped. */
function normaliseId(id: unknown): string {
  const text = String(id).trim();
  return /^\d+$/.test(text) ? text.replace(/^0+(?=\d)/, '') : text;
}

const PLAIN_ID = /^[A-Za-z0-9_-]+$/;
let lastWarnedFor: string | null = null;

/**
 * The blocked organisation ids, read from the environment each time it is asked.
 * Quotes and brackets around the ids are ignored, and commas, semicolons, bars
 * and spaces all separate them, so a list pasted as JSON still works. An entry
 * that is still not a plain id is kept as written and counted in one warning.
 */
export function blockedOrgIds(): Set<string> {
  const raw = process.env[BLOCKED_ORGS_ENV] ?? '';
  const entries = raw
    .replace(/["'`\[\](){}]/g, ' ')
    .split(/[\s,;|]+/)
    .filter(Boolean);
  const notPlain = entries.filter((entry) => !PLAIN_ID.test(entry)).length;
  if (notPlain > 0 && lastWarnedFor !== raw) {
    lastWarnedFor = raw;
    console.warn(`[listings] ${BLOCKED_ORGS_ENV} has entries that are not plain ids`, { count: notPlain });
  }
  return new Set(entries.map(normaliseId));
}

/** The blocklist as one stable string, for use in a cache key. */
export function blockedOrgIdsKey(): string {
  return [...blockedOrgIds()].sort().join(',');
}

type WithShelter = { shelter?: { id?: unknown; allIds?: unknown; name?: unknown } | null } | null | undefined;

/** Every organisation id a listing carries: the one shown, and any others the animal belongs to. */
function organisationIds(dog: WithShelter): string[] {
  const shelter = dog?.shelter;
  if (!shelter) return [];
  const ids = [shelter.id, ...(Array.isArray(shelter.allIds) ? shelter.allIds : [])];
  return ids.filter((id) => typeof id === 'string' || typeof id === 'number').map(normaliseId);
}

/** Why a listing may not be shown, or null when it may. Blocked if any of its organisations is blocked. */
export function whyNotListable(dog: WithShelter, blocked: Set<string> = blockedOrgIds()): 'no-organisation-name' | 'blocked-organisation' | null {
  if (organisationIds(dog).some((id) => blocked.has(id))) return 'blocked-organisation';
  if (!organisationName(dog?.shelter?.name)) return 'no-organisation-name';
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
