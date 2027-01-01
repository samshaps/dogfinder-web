/**
 * The listings provider's terms, wherever a dog is shown: every dog names the
 * organisation it belongs to (linked to the organisation's website when there is
 * one), a listing with no organisation name is not shown, and an organisation can
 * be removed by putting its id in RESCUEGROUPS_BLOCKED_ORG_IDS.
 *
 * The provider code, the search route and the components here are the real ones;
 * only the network and the AI steps are replaced.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';

const ai = vi.hoisted(() => ({ inferDogTraitsBatch: vi.fn(async () => []), checkAiBudget: vi.fn(async () => ({ allowed: false })) }));
vi.mock('@/lib/inference/trait-inference', () => ({ inferDogTraitsBatch: ai.inferDogTraitsBatch }));
vi.mock('@/lib/api/ai-budget', () => ({ checkAiBudget: ai.checkAiBudget }));
vi.mock('@/lib/openai-client', () => ({ isOpenAIConfigured: () => true }));
vi.mock('@/lib/inference/trait-storage', () => ({ storeInferredTraits: vi.fn(), getInferredTraits: vi.fn(async () => null) }));
vi.mock('next/image', () => ({ default: (props: Record<string, unknown>) => createElement('img', { src: props.src, alt: props.alt }) }));

import { RescueGroupsDogProvider } from '@/lib/dogProviders';
import {
  BLOCKED_ORGS_ENV,
  LISTINGS_CREDIT_TEXT,
  LISTINGS_CREDIT_URL,
  blockedOrgIds,
  blockedOrgIdsKey,
  keepListable,
  organisationName,
  whyNotListable,
} from '@/lib/listing-attribution';
import AdoptDogCard from '@/components/adopt/AdoptDogCard';
import OrganisationName from '@/components/OrganisationName';
import ListingsCredit from '@/components/ListingsCredit';

// The components are compiled for Next.js, which supplies React; here it is supplied by hand.
(globalThis as Record<string, unknown>).React = React;

const PROVIDER = 'https://provider.test/v5';
const saved = { ...process.env };
let fetchMock: ReturnType<typeof vi.fn>;
let warnings: string[];

const animal = (id: string, orgId?: string) => ({
  id,
  type: 'animals',
  attributes: { name: `Dog ${id}`, breedPrimary: 'Beagle', url: `https://listing.test/dog/${id}`, descriptionText: 'A good dog.' },
  relationships: orgId ? { orgs: { data: [{ type: 'orgs', id: orgId }] } } : {},
});
const org = (id: string, attributes: Record<string, unknown>) => ({ type: 'orgs', id, attributes });

/** Five dogs: a named organisation with a site, one to block, one with no name, one with a bad site address, and one with no organisation at all. */
const BODY = {
  data: [animal('1', 'org-good'), animal('2', 'org-blockme'), animal('3', 'org-noname'), animal('4', 'org-badurl'), animal('5')],
  included: [
    org('org-good', { name: 'Happy Tails Rescue', url: 'https://happytails.example.org/' }),
    org('org-blockme', { name: 'Second Chance Dogs', url: 'https://secondchance.example.org/' }),
    org('org-noname', { name: '   ', url: 'https://noname.example.org/' }),
    org('org-badurl', { name: 'Paws & Co', url: 'javascript:alert(1)' }),
  ],
  meta: { pagination: { total: 5 } },
};
const reply = (body: unknown) => ({ ok: true, status: 200, statusText: 'OK', json: async () => body, text: async () => JSON.stringify(body) }) as unknown as Response;

beforeEach(() => {
  process.env.RESCUEGROUPS_API_KEY = 'test-key';
  process.env.RESCUEGROUPS_BASE_URL = PROVIDER;
  delete process.env[BLOCKED_ORGS_ENV];
  warnings = [];
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
    warnings.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
  });
  fetchMock = vi.fn(async () => reply(BODY));
  vi.stubGlobal('fetch', fetchMock);
  delete (globalThis as Record<string, unknown>).__DOGS_CACHE__;
});
afterEach(() => {
  process.env = { ...saved };
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const search = () => new RescueGroupsDogProvider().searchDogs({ zip: '78701', page: 1, limit: 20, skipLinkChecks: true });

describe('the rules', () => {
  it('treats a missing name and every stand-in name as no name', () => {
    const standIns = [
      undefined, null, '', '   ', 'Unknown Shelter', 'unknown shelter', ' Local Shelter ', 'Local rescue', 'Unknown', 'N/A', 42, {},
      'NA', 'None', 'null', 'undefined', 'TBD', ' tbd ', '-', '...', '???', '—', '\u200B', '\u200B\uFEFF ', 'N\u200B/A',
    ];
    for (const value of standIns) {
      expect(organisationName(value), String(value)).toBeNull();
    }
    expect(organisationName('  Happy Tails Rescue ')).toBe('Happy Tails Rescue');
    // Real names that look a little like the refused ones are kept.
    for (const name of ['Nana\'s Rescue', 'None Left Behind', 'K9', '4 Paws', 'Ñandú Rescate', '保護犬の家']) {
      expect(organisationName(name), name).toBe(name);
    }
    // One line, whatever the provider sent.
    expect(organisationName('Happy\r\nTails\n\tRescue\u2028Inc')).toBe('Happy Tails Rescue Inc');
    expect(organisationName('Happy\u200B Tails')).toBe('Happy Tails');
  });

  it('reads the blocklist from the environment each time, however it is separated', () => {
    expect([...blockedOrgIds()]).toEqual([]);
    expect(blockedOrgIdsKey()).toBe('');
    process.env[BLOCKED_ORGS_ENV] = ' 77, 12 ,,abc-9\n4 ';
    expect([...blockedOrgIds()].sort()).toEqual(['12', '4', '77', 'abc-9']);
    expect(blockedOrgIdsKey()).toBe('12,4,77,abc-9');
    process.env[BLOCKED_ORGS_ENV] = '12';
    expect([...blockedOrgIds()]).toEqual(['12']);
  });

  it.each([
    ['quoted ids', '"12","34"'],
    ['single-quoted ids', "'12', '34'"],
    ['a JSON list', '[12,34]'],
    ['a JSON list of text', '["12", "34"]'],
    ['bars', '12|34'],
    ['semicolons and new lines', '12;\n34'],
    ['leading zeros', '0012, 034'],
  ])('reads %s as the two ids, so the list does not quietly block nothing', (_label, value) => {
    process.env[BLOCKED_ORGS_ENV] = value;
    expect([...blockedOrgIds()].sort()).toEqual(['12', '34']);
    expect(whyNotListable({ shelter: { id: '12', name: 'A' } })).toBe('blocked-organisation');
    expect(whyNotListable({ shelter: { id: 34, name: 'A' } })).toBe('blocked-organisation');
    expect(whyNotListable({ shelter: { id: '0034', name: 'A' } })).toBe('blocked-organisation');
    expect(whyNotListable({ shelter: { id: '56', name: 'A' } })).toBeNull();
    expect(warnings.filter((w) => w.includes('not plain ids'))).toEqual([]);
  });

  it('warns once, with a count and no values, about entries that are still not plain ids', () => {
    process.env[BLOCKED_ORGS_ENV] = '12, org=34, 5.6, ok-id_7';
    blockedOrgIds();
    blockedOrgIds();
    const lines = warnings.filter((w) => w.includes('not plain ids'));
    expect(lines).toEqual([`[listings] ${BLOCKED_ORGS_ENV} has entries that are not plain ids {"count":2}`]);
    expect(lines.join('')).not.toMatch(/org=34|5\.6/);
    // The plain ones still work.
    expect(blockedOrgIds().has('12')).toBe(true);
    expect(blockedOrgIds().has('ok-id_7')).toBe(true);
  });

  it('blocks a listing when any of its organisations is blocked, and does not throw on a missing one', () => {
    process.env[BLOCKED_ORGS_ENV] = '34';
    expect(whyNotListable({ shelter: { id: '12', allIds: ['12', '34'], name: 'A' } })).toBe('blocked-organisation');
    expect(whyNotListable({ shelter: { id: '12', allIds: ['12', '56'], name: 'A' } })).toBeNull();
    expect(whyNotListable({ shelter: { id: '12', allIds: 'not a list', name: 'A' } })).toBeNull();
    expect(keepListable([null, undefined, { shelter: { id: '12', name: 'A' } }] as never)).toEqual({
      kept: [{ shelter: { id: '12', name: 'A' } }],
      noOrganisationName: 2,
      blockedOrganisation: 0,
    });
  });

  it('says why a listing may not be shown, and counts without naming anything', () => {
    process.env[BLOCKED_ORGS_ENV] = '9';
    expect(whyNotListable({ shelter: { id: '1', name: 'Happy Tails' } })).toBeNull();
    expect(whyNotListable({ shelter: { id: 9, name: 'Happy Tails' } })).toBe('blocked-organisation');
    expect(whyNotListable({ shelter: { id: '1', name: 'Unknown Shelter' } })).toBe('no-organisation-name');
    expect(whyNotListable({ shelter: null })).toBe('no-organisation-name');
    expect(whyNotListable({})).toBe('no-organisation-name');
    const result = keepListable([{ shelter: { id: '1', name: 'A' } }, { shelter: { id: '9', name: 'B' } }, { shelter: { name: '' } }, {}]);
    expect(result).toEqual({ kept: [{ shelter: { id: '1', name: 'A' } }], noOrganisationName: 2, blockedOrganisation: 1 });
  });
});

describe('the provider code', () => {
  it('gives each dog its organisation: id, name, and website when it is an http(s) address', async () => {
    const page = await search();
    expect(page.items.map((d) => d.id)).toEqual(['1', '2', '4']);
    expect(page.items[0].shelter).toMatchObject({ id: 'org-good', name: 'Happy Tails Rescue', url: 'https://happytails.example.org/' });
    expect(page.items[2].shelter).toMatchObject({ id: 'org-badurl', name: 'Paws & Co' });
    expect('url' in page.items[2].shelter).toBe(false);
  });

  it('drops a listing with no organisation name, and never uses a stand-in name', async () => {
    const page = await search();
    expect(page.items.map((d) => d.id)).not.toContain('3');
    expect(page.items.map((d) => d.id)).not.toContain('5');
    expect(JSON.stringify(page)).not.toMatch(/Unknown Shelter|Local Shelter|Local rescue/i);
  });

  it('drops every dog of a blocked organisation, as soon as the variable names it', async () => {
    process.env[BLOCKED_ORGS_ENV] = 'org-blockme';
    expect((await search()).items.map((d) => d.id)).toEqual(['1', '4']);
    process.env[BLOCKED_ORGS_ENV] = 'org-blockme, org-good,org-badurl';
    expect((await search()).items).toEqual([]);
    delete process.env[BLOCKED_ORGS_ENV];
    expect((await search()).items.map((d) => d.id)).toEqual(['1', '2', '4']);
  });

  it('drops an animal tied to two organisations when the second one is blocked', async () => {
    const shared = { ...animal('9', 'org-good'), relationships: { orgs: { data: [{ type: 'orgs', id: 'org-good' }, { type: 'orgs', id: 'org-blockme' }] } } };
    fetchMock.mockResolvedValue(reply({ ...BODY, data: [animal('1', 'org-good'), shared] }));
    const open = await search();
    expect(open.items.map((d) => d.id)).toEqual(['1', '9']);
    expect(open.items[1].shelter).toMatchObject({ id: 'org-good', allIds: ['org-good', 'org-blockme'] });
    expect('allIds' in open.items[0].shelter).toBe(false);

    process.env[BLOCKED_ORGS_ENV] = 'org-blockme';
    expect((await search()).items.map((d) => d.id)).toEqual(['1']);
  });

  it('prints nothing about an animal or an organisation in any log line, with or without link checks', async () => {
    const logs: string[] = [];
    for (const level of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
      });
    }
    // Dog 6 has no address of its own and its organisation has a site; dog 7's organisation has none.
    const noAddress = (id: string, orgId: string) => ({ ...animal(id, orgId), attributes: { name: `Dog ${id}`, breedPrimary: 'Beagle' } });
    fetchMock.mockResolvedValue(reply({
      ...BODY,
      data: [...BODY.data, noAddress('6', 'org-good'), noAddress('7', 'org-nosite'), noAddress('8', 'org-missing')],
      included: [...BODY.included, org('org-nosite', { name: 'Quiet Paws Rescue', email: 'hello@quietpaws.example.org' })],
    }));
    await search();
    await new RescueGroupsDogProvider().searchDogs({ zip: '78701', page: 1, limit: 20 });
    const all = logs.join('\n');
    expect(all).toContain('Response summary');
    expect(all).not.toMatch(/Quiet Paws|quietpaws|org-nosite|org-missing|Happy Tails|Second Chance|Paws & Co|happytails|secondchance|noname\.example|org-good|org-blockme|org-noname|org-badurl|javascript:/);
    expect(all).not.toMatch(/relationshipsFull|orgRelId|org data/);
  });

  it('logs how many it dropped and why, and nothing about the dogs or the organisations', async () => {
    process.env[BLOCKED_ORGS_ENV] = 'org-blockme';
    await search();
    const line = warnings.find((w) => w.includes('listings dropped'));
    expect(line).toBe('[RescueGroups] listings dropped {"noOrganisationName":2,"blockedOrganisation":1}');
    expect(warnings.join('\n')).not.toMatch(/Second Chance|org-blockme|Dog 2|secondchance/);
  });

  it('does no link check for a dropped listing', async () => {
    process.env[BLOCKED_ORGS_ENV] = 'org-blockme';
    await new RescueGroupsDogProvider().searchDogs({ zip: '78701', page: 1, limit: 20 });
    const asked = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(asked.some((url) => url.includes('/dog/1'))).toBe(true);
    expect(asked.some((url) => /\/dog\/(2|3|5)$/.test(url))).toBe(false);
  });

  it('does not return a single dog that may not be shown', async () => {
    const one = (animalId: string, orgId?: string) => ({ ...BODY, data: [animal(animalId, orgId)] });
    fetchMock.mockResolvedValue(reply(one('1', 'org-good')));
    expect((await new RescueGroupsDogProvider().getDogById('1'))?.shelter.name).toBe('Happy Tails Rescue');
    fetchMock.mockResolvedValue(reply(one('3', 'org-noname')));
    expect(await new RescueGroupsDogProvider().getDogById('3')).toBeNull();
    process.env[BLOCKED_ORGS_ENV] = 'org-good';
    fetchMock.mockResolvedValue(reply(one('1', 'org-good')));
    expect(await new RescueGroupsDogProvider().getDogById('1')).toBeNull();
  });
});

describe('the search route (/api/dogs), which the results page and the alert job both read', () => {
  const get = async () => {
    const { GET } = await import('@/app/api/dogs/route');
    const response = await GET(new NextRequest('https://www.dogyenta.com/api/dogs?zip=78701&radius=50'));
    return (await response.json()) as { items: Array<{ id: string; shelter: { id?: string; name: string; url?: string } }> };
  };

  it('returns only dogs that name their organisation, with its website', async () => {
    const body = await get();
    expect(body.items.map((d) => d.id)).toEqual(['1', '2', '4']);
    expect(body.items[0].shelter).toMatchObject({ name: 'Happy Tails Rescue', url: 'https://happytails.example.org/' });
    expect(JSON.stringify(body)).not.toMatch(/Unknown Shelter|Local Shelter/i);
  });

  it('returns no dog of a blocked organisation, and sends none to the AI step', async () => {
    process.env[BLOCKED_ORGS_ENV] = 'org-blockme';
    ai.checkAiBudget.mockResolvedValue({ allowed: true } as never);
    ai.inferDogTraitsBatch.mockClear();
    const body = await get();
    expect(body.items.map((d) => d.id)).toEqual(['1', '4']);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const sentToAi = JSON.stringify(ai.inferDogTraitsBatch.mock.calls);
    expect(sentToAi).not.toMatch(/Second Chance|Dog 2|Dog 3|Dog 5/);
  });
});

describe('what a visitor sees', () => {
  const dog = (shelter: Record<string, unknown> | undefined) => ({
    id: '1', name: 'Rex', breeds: ['Beagle'], age: 'adult', size: 'small', gender: 'Male', photos: [], publishedAt: '2026-01-01',
    location: { distanceMi: 1 }, city: 'Austin', state: 'TX', tags: [], url: 'https://listing.test/dog/1', shelter,
  });
  const card = (shelter: Record<string, unknown> | undefined) => renderToStaticMarkup(createElement(AdoptDogCard, { dog: dog(shelter) as never }));

  it('an /adopt card names the organisation, linked to its own website', () => {
    const html = card({ id: 'o', name: 'Happy Tails Rescue', url: 'https://happytails.example.org/', email: '', phone: '' });
    expect(html).toMatch(/<a href="https:\/\/happytails\.example\.org\/"[^>]*>Happy Tails Rescue<\/a>/);
    expect(html).toContain('Austin, TX');
  });

  it('shows the name without a link when there is no website, or the address is not http(s)', () => {
    for (const url of [undefined, '', 'www.happytails.example.org', 'javascript:alert(1)', 'data:text/html,x']) {
      const html = card({ name: 'Happy Tails Rescue', url, email: '', phone: '' });
      expect(html, String(url)).toContain('Happy Tails Rescue');
      expect(html, String(url)).not.toMatch(/<a [^>]*>Happy Tails Rescue/);
      expect(html, String(url)).not.toMatch(/javascript:|data:text/);
    }
  });

  it('shows no card at all for a dog with no organisation name', () => {
    for (const shelter of [undefined, { name: '' }, { name: 'Unknown Shelter' }, { name: 'Local rescue', url: 'https://x.example.org/' }]) {
      expect(card(shelter as never), JSON.stringify(shelter)).toBe('');
    }
  });

  it('a search result names the organisation the same way', () => {
    const render = (shelter: Record<string, unknown> | undefined) => renderToStaticMarkup(createElement(OrganisationName, { shelter: shelter as never }));
    expect(render({ name: 'Happy Tails Rescue', url: 'https://happytails.example.org/' })).toMatch(/^<a href="https:\/\/happytails\.example\.org\/"[^>]*>Happy Tails Rescue<\/a>$/);
    expect(render({ name: 'Happy Tails Rescue' })).toBe('<span>Happy Tails Rescue</span>');
    expect(render({ name: 'Happy Tails Rescue', url: 'javascript:alert(1)' })).toBe('<span>Happy Tails Rescue</span>');
    expect(render({ name: 'Unknown Shelter' })).toBe('');
    expect(render(undefined)).toBe('');

    const results = readFileSync(path.join(process.cwd(), 'app/results/page.tsx'), 'utf8');
    expect(results.match(/<OrganisationName shelter=\{dog\.shelter\}/g)).toHaveLength(2);
    expect(results).not.toMatch(/\{dog\.shelter\.name\}/);
    expect(results).toContain('keepListable(response.items).kept');
  });

  it('the credit reads "Powered by RescueGroups.org" and links to the provider\'s main site', () => {
    expect(LISTINGS_CREDIT_TEXT).toBe('Powered by RescueGroups.org');
    expect(LISTINGS_CREDIT_URL).toBe('https://rescuegroups.org/');
    expect(renderToStaticMarkup(createElement(ListingsCredit))).toMatch(/<a href="https:\/\/rescuegroups\.org\/"[^>]*>Powered by RescueGroups\.org<\/a>/);
    expect(readFileSync(path.join(process.cwd(), 'components/adopt/AdoptDogGrid.tsx'), 'utf8')).toContain('<ListingsCredit />');
    expect(readFileSync(path.join(process.cwd(), 'app/results/page.tsx'), 'utf8')).toContain('<ListingsCredit ');
  });

  it('no stand-in name and no old credit line is left in anything a visitor is shown', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/.test(name)) files.push(full);
      }
    };
    for (const dir of ['app', 'components', 'lib']) walk(path.join(process.cwd(), dir));
    for (const file of files) {
      if (file.endsWith(path.join('lib', 'listing-attribution.ts'))) continue; // the list of names that are refused
      const text = readFileSync(file, 'utf8').split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n');
      expect(text, file).not.toMatch(/'Unknown Shelter'|'Local Shelter'|'Local rescue'|Listings are provided by/);
    }
  });
});

describe('the blocklist is documented', () => {
  it('in the environment template and the deployment guide', () => {
    const template = readFileSync(path.join(process.cwd(), 'ENV_TEMPLATE.txt'), 'utf8');
    expect(template).toContain(`${BLOCKED_ORGS_ENV}=`);
    const guide = readFileSync(path.join(process.cwd(), '..', 'docs', 'DEPLOYMENT_GUIDE.md'), 'utf8');
    expect(guide).toContain(BLOCKED_ORGS_ENV);
    expect(guide).toMatch(/Redeploy/);
  });
});
