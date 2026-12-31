/**
 * The /adopt pages: the breed and city lists, the wording rules, what is in the
 * sitemap, how the listings are fetched, and that breed-in-a-city pages are held back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';

const searchDogs = vi.fn();
vi.mock('@/lib/dogProviders', () => ({ getActiveDogProvider: () => ({ searchDogs }) }));
// The real cache needs a running Next.js server. This stand-in does what the real
// one is relied on for: it stores a successful result per set of arguments, stores
// nothing when the loader throws, and records how it was set up.
const cacheSpy = vi.hoisted(() => ({
  store: new Map<string, unknown>(),
  setups: [] as Array<{ keys: unknown; options: unknown }>,
}));
vi.mock('next/cache', () => ({
  unstable_cache: (fn: (...args: unknown[]) => Promise<unknown>, keys: unknown, options: unknown) => {
    cacheSpy.setups.push({ keys, options });
    return async (...args: unknown[]) => {
      const key = JSON.stringify(args);
      if (!cacheSpy.store.has(key)) cacheSpy.store.set(key, await fn(...args));
      return cacheSpy.store.get(key);
    };
  },
}));
const renderAdoptOgImage = vi.hoisted(() => vi.fn(() => 'IMAGE'));
vi.mock('@/lib/seo/og', () => ({ renderAdoptOgImage, OG_SIZE: { width: 1200, height: 630 }, OG_CONTENT_TYPE: 'image/png' }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

import {
  BREEDS,
  COAT_LABEL,
  ENERGY_LABEL,
  SIZE_LABEL,
  dogMatchesBreed,
  getBreedBySlug,
  getPopularBreeds,
} from '@/lib/seo/breeds';
import { CITIES, getCityBySlug, getMajorCities } from '@/lib/seo/cities';
import { isValidSlug, slugify } from '@/lib/seo/slug';
import { breadcrumbJsonLd, collectionPageJsonLd, faqJsonLd, serializeJsonLd } from '@/lib/seo/structured-data';
import {
  BREED_FACTS_NOTE,
  breedFaqs,
  breedTemperamentChips,
  breedTileCaption,
  breedWeightAndLifespan,
  cityFaqs,
} from '@/lib/seo/adopt-content';
import { breedPageState, cityPageState, getAdoptListings } from '@/lib/seo/listings';
import {
  ADOPT_LISTINGS_REVALIDATE_SECONDS,
  BREED_CITY_PAGES_OPEN,
  adoptPageMetadata,
  adoptRobots,
  capDescription,
  findHref,
} from '@/lib/seo/site';
import { httpUrl } from '@/lib/seo/safe-url';
import { ADOPT_NOT_FOUND_PATH, isServedAdoptPath } from '@/lib/seo/adopt-paths';
import { cityLabel } from '@/lib/seo/cities';
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';
import { applyFindPrefill, readFindPrefill } from '@/lib/find-prefill';
import sitemap from '@/app/sitemap';
import robots from '@/app/robots';

const saved = { ...process.env };
beforeEach(() => {
  process.env.VERCEL_ENV = 'production';
  delete process.env.NEXT_PUBLIC_BASE_URL;
  searchDogs.mockReset();
  cacheSpy.store.clear();
  renderAdoptOgImage.mockClear();
});
afterEach(() => {
  process.env = { ...saved };
  vi.restoreAllMocks();
});

const dog = (over: Record<string, unknown> = {}) => ({
  id: '1',
  name: 'Rex',
  breeds: ['Beagle'],
  age: 'adult',
  size: 'small',
  gender: 'Male',
  photos: ['https://example.com/rex.jpg'],
  publishedAt: '2025-01-01',
  location: { distanceMi: 1 },
  tags: [],
  url: 'https://example.com/rex',
  shelter: { name: 'S', email: '', phone: '' },
  ...over,
});

/** Every file under a folder, as text, with comment lines removed. */
function sourceText(dir: string): Array<{ file: string; text: string }> {
  const out: Array<{ file: string; text: string }> = [];
  const walk = (folder: string) => {
    for (const name of readdirSync(folder)) {
      const full = path.join(folder, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(name)) {
        const text = readFileSync(full, 'utf8')
          .split('\n')
          .filter((line) => !/^\s*(\/\/|\/\*|\*|\{\/\*)/.test(line))
          .join('\n');
        out.push({ file: path.relative(process.cwd(), full), text });
      }
    }
  };
  walk(path.join(process.cwd(), dir));
  return out;
}

describe('breed and city lists', () => {
  it('has 60 breeds and 84 cities with unique, URL-safe slugs', () => {
    expect(BREEDS).toHaveLength(60);
    expect(CITIES).toHaveLength(84);
    for (const list of [BREEDS.map((b) => b.slug), CITIES.map((c) => c.slug)]) {
      expect(new Set(list).size).toBe(list.length);
      for (const slug of list) expect(isValidSlug(slug)).toBe(true);
    }
  });

  it('gives every city a 5-digit ZIP code and a state', () => {
    for (const c of CITIES) {
      expect(c.zip).toMatch(/^\d{5}$/);
      expect(c.state).toMatch(/^[A-Z]{2}$/);
      expect(c.slug.endsWith(`-${c.state.toLowerCase()}`)).toBe(true);
    }
  });

  it('gives every breed a summary, who it suits and at least one thing to plan for', () => {
    for (const b of BREEDS) {
      expect(b.summary.length, b.slug).toBeGreaterThan(120);
      expect(b.goodFor.length, b.slug).toBeGreaterThanOrEqual(3);
      expect(b.considerations.length, b.slug).toBeGreaterThanOrEqual(1);
      expect(b.keyword.length, b.slug).toBeGreaterThan(2);
    }
  });

  it('finds a listed breed or city and nothing else', () => {
    expect(getBreedBySlug('golden-retriever')?.name).toBe('Golden Retriever');
    expect(getBreedBySlug('not-a-breed')).toBeUndefined();
    expect(getCityBySlug('philadelphia-pa')?.zip).toBe('19107');
    expect(getCityBySlug('nowhere-zz')).toBeUndefined();
    expect(getPopularBreeds().length).toBeGreaterThanOrEqual(15);
    expect(getMajorCities().length).toBeGreaterThanOrEqual(15);
  });
});

describe('breed facts', () => {
  it('uses only the labels the product uses, and has a label for each', () => {
    for (const b of BREEDS) {
      expect(SIZE_LABEL[b.size], b.slug).toBeTruthy();
      expect(ENERGY_LABEL[b.energy], b.slug).toBeTruthy();
      expect(COAT_LABEL[b.coat], b.slug).toBeTruthy();
    }
    expect(Object.keys(ENERGY_LABEL).sort()).toEqual(['high', 'low', 'medium', 'varies']);
    expect(SIZE_LABEL.giant).toBe('XL');
    for (const label of Object.values(SIZE_LABEL)) expect(label).not.toMatch(/\d/);
  });

  it('records where each registry breed\'s figures came from', () => {
    for (const b of BREEDS) {
      for (const address of b.source) {
        expect(address, b.slug).toMatch(/^https:\/\/www\.(akc\.org\/dog-breeds\/[a-z-]+\/|ukcdogs\.com\/[a-z-]+)$/);
      }
    }
    const unsourced = BREEDS.filter((b) => b.source.length === 0).map((b) => b.slug).sort();
    expect(unsourced).toEqual(['goldendoodle', 'hound', 'mixed-breed', 'shepherd-mix', 'terrier-mix']);
  });

  it('marks an entry with no reference as "varies" throughout', () => {
    for (const b of BREEDS.filter((entry) => entry.source.length === 0)) {
      expect([b.size, b.energy, b.coat, b.weight, b.lifespan], b.slug).toEqual(['varies', 'varies', 'varies', 'Varies', 'Varies']);
    }
  });

  it('carries the values from the change list for a sample of breeds', () => {
    expect(getBreedBySlug('labrador-retriever')).toMatchObject({ size: 'large', weight: '55-80 lbs', lifespan: '11-13 years', energy: 'high', coat: 'heavy-shedding' });
    expect(getBreedBySlug('golden-retriever')).toMatchObject({ energy: 'medium' });
    expect(getBreedBySlug('rottweiler')).toMatchObject({ size: 'giant' });
    expect(getBreedBySlug('poodle')).toMatchObject({ size: 'varies', energy: 'high', coat: 'low-shedding' });
    expect(getBreedBySlug('black-mouth-cur')).toMatchObject({ lifespan: 'Not listed', energy: 'varies' });
    expect(getBreedBySlug('beagle')?.summary).toMatch(/^Beagles are merry, sturdy scent hounds that tend to get along with people and other dogs\./);
    expect(getBreedBySlug('great-pyrenees')?.summary).toContain('who are often gentle with children and other animals');
  });

  it('shows the tile caption and the weight and lifespan card as the change list says', () => {
    expect(breedTileCaption({ energy: 'high', size: 'large' })).toBe('High energy · Large');
    expect(breedTileCaption({ energy: 'varies', size: 'varies' })).toBe('Size and energy vary');
    expect(breedTileCaption({ energy: 'high', size: 'varies' })).toBe('High energy · Varies');
    expect(breedWeightAndLifespan({ weight: 'Varies', lifespan: 'Varies' })).toBe('Varies');
    expect(breedWeightAndLifespan({ weight: '35 lbs and up', lifespan: 'Not listed' })).toBe('35 lbs and up');
    expect(breedWeightAndLifespan({ weight: '55-80 lbs', lifespan: '11-13 years' })).toBe('55-80 lbs · 11-13 years');
  });
});

describe('wording rules', () => {
  const written = (): Array<{ where: string; text: string }> => {
    const out: Array<{ where: string; text: string }> = [{ where: 'facts note', text: BREED_FACTS_NOTE }];
    const austin = getCityBySlug('austin-tx')!;
    for (const b of BREEDS) {
      out.push({ where: `${b.slug} summary`, text: b.summary });
      out.push({ where: `${b.slug} lists`, text: [...b.goodFor, ...b.considerations].join(' | ') });
      for (const f of [...breedFaqs(b), ...breedFaqs(b, austin)]) out.push({ where: `${b.slug} faq`, text: `${f.question} ${f.answer}` });
    }
    for (const c of CITIES) for (const f of cityFaqs(c)) out.push({ where: `${c.slug} faq`, text: `${f.question} ${f.answer}` });
    return out;
  };

  it.each([
    ['freshness claims', /every hour|hourly|refresh|the moment|newest|right now|live listings/i],
    ['a quiz or an AI matchmaker', /quiz|AI match|matchmaker reads/i],
    ['prices', /\$\s?\d/],
    ['allergy claims', /allerg/i],
    ['how common a breed is in rescue', /most common|largest share|in high demand|adopted quickly/i],
    ['urging to set alerts', /set an alert|alert will catch|emailed? you the moment/i],
    ['"save a search"', /save a search|search you save/i],
    ['diagnoses of separation anxiety', /separation anxiety/i],
  ])('no breed or city text makes %s', (_name, banned) => {
    for (const { where, text } of written()) expect(text, where).not.toMatch(banned);
  });

  it.each(['app/adopt', 'components/adopt'])('no page or component under %s makes them either', (dir) => {
    for (const { file, text } of sourceText(dir)) {
      expect(text, file).not.toMatch(/\bhour|moment|newest|right now|quiz|AI match|coming soon|\$\s?\d/i);
      expect(text, file).not.toMatch(/save a search|set an alert|refresh/i);
    }
  });

  it('says alerts are a paid plan wherever it mentions them', () => {
    for (const { where, text } of written()) {
      if (/email/i.test(text)) expect(text, where).toMatch(/DogYenta Pro, a paid plan/);
    }
  });

  it('names the source of the listings', () => {
    expect(cityFaqs(getCityBySlug('austin-tx')!)[1].answer).toContain('RescueGroups.org');
    const grid = readFileSync(path.join(process.cwd(), 'components/adopt/AdoptDogGrid.tsx'), 'utf8');
    expect(grid).toContain('<ListingsCredit />');
    expect(grid).not.toContain('provided by');
  });

  it('tells the reader the notes are tendencies and to ask the shelter', () => {
    expect(BREED_FACTS_NOTE).toMatch(/general tendencies, not a description of any one dog/);
    expect(BREED_FACTS_NOTE).toMatch(/Ask the shelter or rescue about an individual dog's health and how it is with children and other pets\.$/);
  });

  it('builds the breed and city questions', () => {
    const beagle = getBreedBySlug('beagle')!;
    const city = getCityBySlug('austin-tx')!;
    expect(breedFaqs(beagle)).toHaveLength(3);
    expect(breedFaqs(beagle, city)).toHaveLength(4);
    expect(breedFaqs(beagle, city)[0].question).toContain('Austin, TX');
    expect(cityFaqs(city)).toHaveLength(2);
    expect(breedTemperamentChips(beagle).length).toBeGreaterThan(0);
  });
});

describe('breed matching', () => {
  it('matches the provider\'s labels by keyword and alias, and respects exclusions', () => {
    const pit = getBreedBySlug('pit-bull-terrier')!;
    expect(dogMatchesBreed(['Pit Bull Terrier'], pit)).toBe(true);
    expect(dogMatchesBreed(['American Staffordshire Terrier', 'Mixed Breed'], pit)).toBe(true);
    expect(dogMatchesBreed(['Labrador Retriever'], pit)).toBe(false);
    expect(dogMatchesBreed(['German Shepherd Dog'], getBreedBySlug('german-shepherd')!)).toBe(true);
    const collie = getBreedBySlug('collie')!;
    expect(dogMatchesBreed(['Collie'], collie)).toBe(true);
    expect(dogMatchesBreed(['Border Collie'], collie)).toBe(false);
  });

  it('turns names into slugs', () => {
    expect(slugify('St. Louis, MO')).toBe('st-louis-mo');
    expect(slugify('  Great  Dane ')).toBe('great-dane');
  });
});

describe('structured data', () => {
  it('builds breadcrumbs, a collection and questions on the site address', () => {
    const crumbs = breadcrumbJsonLd([{ name: 'Home', path: '/' }, { name: 'Adopt', path: '/adopt' }]);
    expect(crumbs.itemListElement[1].item).toBe('https://www.dogyenta.com/adopt');

    const collection = collectionPageJsonLd({ name: 'x', description: 'y', path: '/adopt/beagle' });
    expect(collection.url).toBe('https://www.dogyenta.com/adopt/beagle');

    expect(faqJsonLd([{ question: 'Q', answer: 'A' }]).mainEntity[0].acceptedAnswer.text).toBe('A');
  });
});

describe('sitemap and robots', () => {
  it('lists the public pages, the hub, the city index, and every breed and city page once', () => {
    const urls = sitemap().map((e) => e.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toHaveLength(4 + 2 + BREEDS.length + CITIES.length);
    expect(urls).toContain('https://www.dogyenta.com/adopt');
    expect(urls).toContain('https://www.dogyenta.com/adopt/near');
    expect(urls).toContain('https://www.dogyenta.com/adopt/golden-retriever');
    expect(urls).toContain('https://www.dogyenta.com/adopt/near/philadelphia-pa');
  });

  it('lists no breed-in-a-city page and gives no dates', () => {
    for (const entry of sitemap()) {
      const parts = new URL(entry.url).pathname.split('/').filter(Boolean);
      if (parts[0] === 'adopt' && parts.length === 3) expect(parts[1], entry.url).toBe('near');
      expect(parts.length, entry.url).toBeLessThanOrEqual(3);
      expect(Object.keys(entry)).toEqual(['url']);
    }
  });

  it('is empty outside production', () => {
    process.env.VERCEL_ENV = 'preview';
    expect(sitemap()).toEqual([]);
  });

  it('leaves /adopt open to crawlers in production', () => {
    const r = robots();
    const rule = Array.isArray(r.rules) ? r.rules[0] : r.rules;
    const blocked = ([] as string[]).concat(rule.disallow ?? []);
    expect(blocked.some((p) => '/adopt/beagle'.startsWith(p.replace(/\/$/, '')))).toBe(false);
    expect(blocked).toEqual(expect.arrayContaining(['/api/', '/profile', '/results']));
  });
});

describe('fetching listings', () => {
  it('asks the provider once, directly, with no link checks, a short timeout and a strict reading of the answer', async () => {
    searchDogs.mockResolvedValue({ items: [dog()], total: 1 });
    const result = await getAdoptListings(getBreedBySlug('beagle')!, undefined);

    expect(result).toMatchObject({ ok: true, couldNotNarrow: false });
    expect(result.dogs).toHaveLength(1);
    expect(searchDogs).toHaveBeenCalledTimes(1);
    expect(searchDogs).toHaveBeenCalledWith(
      expect.objectContaining({ breedKeyword: 'Beagle', limit: 50, page: 1, skipLinkChecks: true, allowCaching: true, timeoutMs: 8000, strictResponse: true }),
    );
  });

  it('searches 50 miles around a city\'s ZIP code, for the 24 dogs it shows', async () => {
    searchDogs.mockResolvedValue({ items: [], total: 0 });
    await getAdoptListings(undefined, getCityBySlug('denver-co')!);
    expect(searchDogs).toHaveBeenCalledWith(expect.objectContaining({ zip: '80202', radius: 50, limit: 24, skipLinkChecks: true, timeoutMs: 8000 }));
  });

  it('stores a successful answer: asking again for the same page makes no second provider call', async () => {
    searchDogs.mockResolvedValue({ items: [dog()], total: 1 });
    await getAdoptListings(getBreedBySlug('beagle')!, undefined);
    await getAdoptListings(getBreedBySlug('beagle')!, undefined);
    await getAdoptListings(getBreedBySlug('beagle')!, undefined);
    expect(searchDogs).toHaveBeenCalledTimes(1);

    await getAdoptListings(getBreedBySlug('boxer')!, undefined);
    expect(searchDogs).toHaveBeenCalledTimes(2);
  });

  it('stores it for a day, under one key', () => {
    expect(ADOPT_LISTINGS_REVALIDATE_SECONDS).toBe(86400);
    expect(cacheSpy.setups).toHaveLength(1);
    expect(cacheSpy.setups[0].options).toMatchObject({ revalidate: 86400 });
    // The second part of the key is the blocklist, empty here.
    expect(cacheSpy.setups[0].keys).toEqual([expect.stringMatching(/^adopt-listings/), '']);
  });

  it('does not store a failure, or an answer that is not a list', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    searchDogs.mockRejectedValueOnce(new Error('down'));
    expect((await getAdoptListings(getBreedBySlug('pug')!, undefined)).ok).toBe(false);
    searchDogs.mockResolvedValueOnce({ total: 0 });
    expect((await getAdoptListings(getBreedBySlug('pug')!, undefined)).ok).toBe(false);
    searchDogs.mockResolvedValueOnce(undefined);
    expect((await getAdoptListings(getBreedBySlug('pug')!, undefined)).ok).toBe(false);
    searchDogs.mockResolvedValue({ items: [dog({ breeds: ['Pug'] })], total: 1 });
    expect((await getAdoptListings(getBreedBySlug('pug')!, undefined)).ok).toBe(true);
    expect(searchDogs).toHaveBeenCalledTimes(4);
  });

  it('shows only dogs whose labels match the breed, at most 24, and never the provider\'s total beside them', async () => {
    const borders = Array.from({ length: 30 }, (_, n) => dog({ id: `b${n}`, breeds: ['Border Collie'] }));
    searchDogs.mockResolvedValue({ items: [...borders, dog({ id: 'a', breeds: ['Collie'] }), dog({ id: 'c', breeds: ['Collie', 'Mixed'] })], total: 4321 });
    const collies = await getAdoptListings(getBreedBySlug('collie')!, undefined);
    expect(collies.dogs.map((d) => d.id)).toEqual(['a', 'c']);
    expect('total' in collies).toBe(false);
    expect(JSON.stringify(collies)).not.toContain('4321');
    expect(collies.couldNotNarrow).toBe(false);
    expect(breedPageState(collies)).toBe('listed');

    searchDogs.mockResolvedValue({ items: Array.from({ length: 50 }, (_, n) => dog({ id: `g${n}`, breeds: ['Beagle'] })), total: 900 });
    const beagles = await getAdoptListings(getBreedBySlug('beagle')!, undefined);
    expect(beagles.dogs).toHaveLength(24);
    expect('total' in beagles).toBe(false);
  });

  it('says it could not narrow, not that there are none, when every dog returned is another breed', async () => {
    searchDogs.mockResolvedValue({ items: Array.from({ length: 50 }, (_, n) => dog({ id: `b${n}`, breeds: ['Border Collie'] })), total: 800 });
    const collies = await getAdoptListings(getBreedBySlug('collie')!, undefined);
    expect(collies).toEqual({ ok: true, dogs: [], couldNotNarrow: true });
    expect(breedPageState(collies)).toBe('failed');

    searchDogs.mockResolvedValue({ items: [], total: 0 });
    const whippets = await getAdoptListings(getBreedBySlug('whippet')!, undefined);
    expect(whippets).toEqual({ ok: true, dogs: [], couldNotNarrow: false });
    expect(breedPageState(whippets)).toBe('listed');
  });

  it('carries no total from the provider on a city page either', async () => {
    searchDogs.mockResolvedValue({ items: [dog()], total: 312 });
    const result = await getAdoptListings(undefined, getCityBySlug('austin-tx')!);
    expect(result).toEqual({ ok: true, dogs: [expect.objectContaining({ id: '1' })], couldNotNarrow: false });
    expect(JSON.stringify(result)).not.toContain('312');
    expect(cityPageState(result)).toBe('listed');
    searchDogs.mockResolvedValue({ items: [], total: 0 });
    expect(cityPageState(await getAdoptListings(undefined, getCityBySlug('miami-fl')!))).toBe('empty');
  });

  it('no page prints a total: each says only how many dogs it shows', () => {
    for (const { file, text } of [...sourceText('app/adopt'), ...sourceText('components/adopt')]) {
      expect(text, file).not.toMatch(/\.total\b|\} of \{|listed<\/p>/);
    }
    expect(readFileSync(path.join(process.cwd(), 'app/adopt/near/[city]/page.tsx'), 'utf8')).toContain('Showing {listings.dogs.length} · updated daily');
    expect(readFileSync(path.join(process.cwd(), 'app/adopt/[breed]/page.tsx'), 'utf8')).toContain('Showing {listings.dogs.length} · updated daily');
  });

  it('asks for Collies by exact label, so the answer is not filled with Border Collies; other breeds by keyword', async () => {
    searchDogs.mockResolvedValue({ items: [dog({ breeds: ['Collie'] })], total: 1 });
    await getAdoptListings(getBreedBySlug('collie')!, undefined);
    expect(searchDogs).toHaveBeenLastCalledWith(expect.objectContaining({ breedKeyword: 'Collie', breedExact: true }));
    await getAdoptListings(getBreedBySlug('beagle')!, undefined);
    expect(searchDogs.mock.calls[1][0].breedExact).toBeFalsy();
    expect(BREEDS.filter((b) => b.searchExact).map((b) => b.slug)).toEqual(['collie']);
  });

  it('shows no dog without an organisation name, even if the provider code let one through', async () => {
    searchDogs.mockResolvedValue({
      items: [dog({ id: 'a' }), dog({ id: 'b', shelter: { name: '' } }), dog({ id: 'c', shelter: { name: 'Unknown Shelter' } }), dog({ id: 'd', shelter: undefined })],
      total: 4,
    });
    const result = await getAdoptListings(getBreedBySlug('beagle')!, undefined);
    expect(result.dogs.map((d) => d.id)).toEqual(['a']);
  });

  it('checks the blocklist again when a stored answer is read, so a stored dog of a blocked organisation is not shown', async () => {
    searchDogs.mockResolvedValue({
      items: [dog({ id: 'a', shelter: { id: 'org-1', name: 'Happy Tails' } }), dog({ id: 'b', shelter: { id: 'org-2', name: 'Second Chance' } })],
      total: 2,
    });
    expect((await getAdoptListings(getBreedBySlug('beagle')!, undefined)).dogs.map((d) => d.id)).toEqual(['a', 'b']);

    process.env.RESCUEGROUPS_BLOCKED_ORG_IDS = 'org-2';
    const after = await getAdoptListings(getBreedBySlug('beagle')!, undefined);
    expect(searchDogs).toHaveBeenCalledTimes(1); // the stored answer was used
    expect(after.dogs.map((d) => d.id)).toEqual(['a']);
  });

  it('keys the store on the blocklist, so a deployment with a changed list starts from fresh answers', () => {
    const loader = readFileSync(path.join(process.cwd(), 'lib/seo/listings.ts'), 'utf8');
    expect(loader).toContain("['adopt-listings-v4', blockedOrgIdsKey()]");
  });

  it('passes the organisation\'s website through only when it is an http(s) address', async () => {
    searchDogs.mockResolvedValue({
      items: [dog({ id: 'a', shelter: { name: 'A', url: 'https://a.example.org/' } }), dog({ id: 'b', shelter: { name: 'B', url: 'javascript:alert(1)' } }), dog({ id: 'c', shelter: { name: 'C', url: 'a.example.org' } })],
      total: 3,
    });
    const result = await getAdoptListings(getBreedBySlug('beagle')!, undefined);
    expect(result.dogs.map((d) => d.shelter.url)).toEqual(['https://a.example.org/', undefined, undefined]);
  });

  it('reports a provider failure as not ok, and logs no more than the error\'s name', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    searchDogs.mockRejectedValue(new Error('upstream said: key abc123 rejected'));
    const result = await getAdoptListings(getBreedBySlug('pug')!, undefined);

    expect(result).toEqual({ ok: false, dogs: [], couldNotNarrow: false });
    expect(breedPageState(result)).toBe('failed');
    expect(cityPageState(result)).toBe('failed');
    expect(JSON.stringify(log.mock.calls)).not.toContain('abc123');
  });

  it('does not go through the search API, the AI steps or the link checker', () => {
    const loader = readFileSync(path.join(process.cwd(), 'lib/seo/listings.ts'), 'utf8');
    expect(loader).not.toMatch(/from '[^']*(openai|ai-budget|matching|explanation|validate-url)[^']*'/);
    expect(loader).not.toMatch(/fetch\(/);
    for (const { file, text } of [...sourceText('app/adopt'), ...sourceText('components/adopt')]) {
      expect(text, file).not.toMatch(/\/api\/|openai|ai-budget|validateUrl/);
    }
  });
});

describe('addresses that come from listings', () => {
  const BAD = ['www.shelter.org/rex', '/rex', 'shelter.org', 'data:text/html,<b>x</b>', 'javascript:alert(1)', 'ftp://shelter.org/rex', 'mailto:a@b.co', '', '   ', undefined, null, 42];

  it('accepts only full http and https addresses', () => {
    for (const value of BAD) expect(httpUrl(value), String(value)).toBeNull();
    expect(httpUrl('https://shelter.org/rex?id=1')).toBe('https://shelter.org/rex?id=1');
    expect(httpUrl(' http://shelter.org/rex ')).toBe('http://shelter.org/rex');
  });

  it('drops any other link or photo before a page sees the dog', async () => {
    searchDogs.mockResolvedValue({
      items: BAD.map((value, n) => dog({ id: `d${n}`, url: value, photos: [value, 'https://img.example/ok.jpg', 'data:image/png;base64,AAAA'] })),
      total: BAD.length,
    });
    const result = await getAdoptListings(getBreedBySlug('beagle')!, undefined);
    expect(result.dogs).toHaveLength(BAD.length);
    for (const d of result.dogs) {
      expect(d.url).toBe('');
      expect(d.photos).toEqual(['https://img.example/ok.jpg']);
    }
  });

  it('carries no dog in structured data: no name, photo or link of a listing', () => {
    const collection = collectionPageJsonLd({ name: 'n', description: 'd', path: '/adopt/beagle', ...({ dogs: [dog()] } as object) });
    expect(Object.keys(collection).sort()).toEqual(['@context', '@type', 'description', 'isPartOf', 'name', 'url']);
    expect(JSON.stringify(collection)).not.toMatch(/Rex|example\.com|ItemList|mainEntity/);
    for (const file of ['app/adopt/[breed]/page.tsx', 'app/adopt/near/[city]/page.tsx', 'app/adopt/[breed]/[city]/page.tsx']) {
      expect(readFileSync(path.join(process.cwd(), file), 'utf8'), file).not.toContain('dogs: listings.dogs');
    }
  });

  it('the card checks the link and the photo itself', () => {
    const card = readFileSync(path.join(process.cwd(), 'components/adopt/AdoptDogCard.tsx'), 'utf8');
    expect(card).toContain('const photo = httpUrl(dog.photos?.[0]);');
    expect(card).toContain('const link = httpUrl(dog.url);');
    expect(card).toContain('href={link}');
    expect(card).not.toMatch(/href=\{dog\.url\}|src=\{dog\./);
  });

  it('writes structured data so that listing text cannot close the script tag', () => {
    const text = serializeJsonLd({ name: '</script><script>alert(1)</script>', note: 'a < b' });
    expect(text).not.toContain('<');
    expect(JSON.parse(text)).toEqual({ name: '</script><script>alert(1)</script>', note: 'a < b' });
    const component = readFileSync(path.join(process.cwd(), 'components/adopt/JsonLd.tsx'), 'utf8');
    expect(component).toContain('__html: serializeJsonLd(item)');
    expect(component).not.toContain('JSON.stringify');
  });
});

describe('pages that may render', () => {
  it('holds breed-in-a-city pages back: 404 and no provider call', async () => {
    expect(BREED_CITY_PAGES_OPEN).toBe(false);
    const page = await import('@/app/adopt/[breed]/[city]/page');
    const params = Promise.resolve({ breed: 'beagle', city: 'austin-tx' });

    await expect(page.default({ params })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(await page.generateMetadata({ params })).toEqual({ robots: { index: false, follow: false } });
    expect(searchDogs).not.toHaveBeenCalled();
  });

  it.each([
    ['a breed', '@/app/adopt/[breed]/page', { breed: 'not-a-breed' }],
    ['a breed in the wrong case', '@/app/adopt/[breed]/page', { breed: 'Beagle' }],
    ['a city', '@/app/adopt/near/[city]/page', { city: 'nowhere-zz' }],
    ['a city in the wrong case', '@/app/adopt/near/[city]/page', { city: 'Austin-TX' }],
  ])('answers 404 for %s, with no provider call', async (_name, file, params) => {
    const page = await import(/* @vite-ignore */ file);
    await expect(page.default({ params: Promise.resolve(params) })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(await page.generateMetadata({ params: Promise.resolve(params) })).toEqual({});
    expect(searchDogs).not.toHaveBeenCalled();
  });

  it('looks slugs up exactly: no other case, no spaces', () => {
    for (const slug of ['Beagle', 'BEAGLE', ' beagle', 'beagle ', 'beagle/']) expect(getBreedBySlug(slug), slug).toBeUndefined();
    for (const slug of ['Austin-TX', 'AUSTIN-TX', 'austin-TX', ' austin-tx']) expect(getCityBySlug(slug), slug).toBeUndefined();
  });

  it('rebuilds listing pages hourly, the two index pages daily, and leaves room for a slow provider', async () => {
    for (const file of ['@/app/adopt/[breed]/page', '@/app/adopt/near/[city]/page']) {
      const page = await import(/* @vite-ignore */ file);
      expect(page.revalidate, file).toBe(3600);
      expect(page.maxDuration, file).toBe(30);
      expect(page.generateStaticParams(), file).toEqual([]);
    }
    expect((await import('@/app/adopt/[breed]/[city]/page')).revalidate).toBe(3600);
    expect((await import('@/app/adopt/page')).revalidate).toBe(86400);
    expect((await import('@/app/adopt/near/page')).revalidate).toBe(86400);
  });
});

describe('what search engines are told', () => {
  const NOT_PRODUCTION: Array<string | undefined> = ['preview', 'development', undefined, 'staging'];
  const setEnv = (value: string | undefined) => {
    if (value === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = value;
  };

  it('in production: a page with its listings says nothing, a page without them says noindex, follow', () => {
    expect(adoptRobots('listed')).toBeUndefined();
    expect(adoptRobots('empty')).toEqual({ index: false, follow: true });
    expect(adoptRobots('failed')).toEqual({ index: false, follow: true });
  });

  it.each(NOT_PRODUCTION)('outside production (%s): every page says noindex, nofollow, whatever its listings', (value) => {
    setEnv(value);
    for (const state of ['listed', 'empty', 'failed'] as const) {
      expect(adoptRobots(state), state).toEqual({ index: false, follow: false });
      expect(adoptPageMetadata({ title: 't', description: 'd', path: '/adopt', state }).robots, state).toEqual({ index: false, follow: false });
    }
  });

  it('leaves the robots key out, not undefined, when there is nothing to say', () => {
    const metadata = adoptPageMetadata({ title: 't', description: 'd', path: '/adopt/beagle' });
    expect('robots' in metadata).toBe(false);
    expect(metadata.alternates?.canonical).toBe('https://www.dogyenta.com/adopt/beagle');
  });

  it('names no canonical address on a page that failed', () => {
    const failed = adoptPageMetadata({ title: 't', description: 'd', path: '/adopt/beagle', state: 'failed' });
    expect(failed.alternates).toBeUndefined();
    expect(JSON.stringify(failed)).not.toContain('canonical');
    expect(adoptPageMetadata({ title: 't', description: 'd', path: '/adopt/near/austin-tx', state: 'empty' }).alternates?.canonical).toBe('https://www.dogyenta.com/adopt/near/austin-tx');
  });

  const breedMeta = async (slug: string) => (await import('@/app/adopt/[breed]/page')).generateMetadata({ params: Promise.resolve({ breed: slug }) });
  const cityMeta = async (slug: string) => (await import('@/app/adopt/near/[city]/page')).generateMetadata({ params: Promise.resolve({ city: slug }) });

  it('a breed page in production', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    searchDogs.mockResolvedValue({ items: [dog({ breeds: ['Whippet'] })], total: 1 });
    const ok = await breedMeta('whippet');
    expect('robots' in ok).toBe(false);
    expect(ok.alternates?.canonical).toBe('https://www.dogyenta.com/adopt/whippet');
    expect(ok.title).toBe('Whippets for Adoption');

    searchDogs.mockResolvedValue({ items: [], total: 0 });
    expect('robots' in (await breedMeta('vizsla'))).toBe(false);

    searchDogs.mockRejectedValue(new Error('down'));
    const failed = await breedMeta('boxer');
    expect(failed.robots).toEqual({ index: false, follow: true });
    expect(failed.alternates).toBeUndefined();

    searchDogs.mockResolvedValue({ items: [dog({ breeds: ['Border Collie'] })], total: 1 });
    const unnarrowed = await breedMeta('collie');
    expect(unnarrowed.robots).toEqual({ index: false, follow: true });
    expect(unnarrowed.alternates).toBeUndefined();
  });

  it('a city page in production', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    searchDogs.mockResolvedValue({ items: [dog()], total: 1 });
    const ok = await cityMeta('boise-id');
    expect('robots' in ok).toBe(false);
    expect(ok.alternates?.canonical).toBe('https://www.dogyenta.com/adopt/near/boise-id');

    searchDogs.mockResolvedValue({ items: [], total: 0 });
    expect((await cityMeta('miami-fl')).robots).toEqual({ index: false, follow: true });

    searchDogs.mockRejectedValue(new Error('down'));
    const failed = await cityMeta('tampa-fl');
    expect(failed.robots).toEqual({ index: false, follow: true });
    expect(failed.alternates).toBeUndefined();
  });

  it.each(NOT_PRODUCTION)('a breed page and a city page outside production (%s): noindex, nofollow in every case', async (value) => {
    setEnv(value);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    searchDogs.mockResolvedValue({ items: [dog()], total: 1 });
    expect((await breedMeta('beagle')).robots).toEqual({ index: false, follow: false });
    expect((await cityMeta('boise-id')).robots).toEqual({ index: false, follow: false });
    searchDogs.mockResolvedValue({ items: [], total: 0 });
    expect((await breedMeta('vizsla')).robots).toEqual({ index: false, follow: false });
    expect((await cityMeta('miami-fl')).robots).toEqual({ index: false, follow: false });
    searchDogs.mockRejectedValue(new Error('down'));
    expect((await breedMeta('boxer')).robots).toEqual({ index: false, follow: false });
    expect((await cityMeta('tampa-fl')).robots).toEqual({ index: false, follow: false });
  });

  it('every page under /adopt builds its metadata the same way, and none sets robots by hand', () => {
    for (const file of ['app/adopt/page.tsx', 'app/adopt/near/page.tsx', 'app/adopt/[breed]/page.tsx', 'app/adopt/near/[city]/page.tsx', 'app/adopt/[breed]/[city]/page.tsx']) {
      const text = readFileSync(path.join(process.cwd(), file), 'utf8');
      expect(text, file).toContain('adoptPageMetadata({');
      expect(text, file).not.toMatch(/robots:\s*(undefined|[a-zA-Z!(].*\?)/);
      expect(text, file).not.toContain('getSiteUrl');
    }
  });

  it('keeps every description to 160 characters, ending on a whole sentence or an ellipsis', async () => {
    searchDogs.mockResolvedValue({ items: [dog()], total: 1 });
    const descriptions: string[] = [];
    for (const breed of BREEDS) descriptions.push(String((await breedMeta(breed.slug)).description));
    for (const city of CITIES) descriptions.push(String((await cityMeta(city.slug)).description));
    descriptions.push(String((await import('@/app/adopt/page')).metadata.description), String((await import('@/app/adopt/near/page')).metadata.description));
    expect(descriptions).toHaveLength(146);
    for (const d of descriptions) {
      expect(d.length, d).toBeLessThanOrEqual(160);
      expect(d.length, d).toBeGreaterThan(50);
      expect(d, d).toMatch(/[.…]$/);
    }
    const stLouis = CITIES.find((c) => c.city.startsWith('St.'));
    if (stLouis) expect(String((await cityMeta(stLouis.slug)).description)).toContain(`${stLouis.city}, ${stLouis.stateName}.`);
  });

  it('shortens by whole sentences, then by whole words', () => {
    expect(capDescription('Short one.')).toBe('Short one.');
    expect(capDescription('First sentence here. Second sentence here.', 25)).toBe('First sentence here.');
    expect(capDescription('Dogs near St. Louis, Missouri. More words follow here.', 32)).toBe('Dogs near St. Louis, Missouri.');
    expect(capDescription('one two three four five six seven', 14)).toBe('one two three…');
    expect(capDescription('x'.repeat(10) + ' ' + 'y'.repeat(300)).length).toBeLessThanOrEqual(160);
  });

  it('titles a breed page for the whole country', () => {
    for (const { file, text } of sourceText('app/adopt')) expect(text, file).not.toContain('Adoption Near You');
    expect(readFileSync(path.join(process.cwd(), 'app/adopt/[breed]/page.tsx'), 'utf8')).toContain('<h1 className="headline">{breed.plural} for Adoption</h1>');
  });
});

describe('addresses that are not a listed page', () => {
  it.each([
    '/adopt', '/adopt/', '/adopt/near', '/adopt/beagle', '/adopt/near/austin-tx', '/adopt/opengraph-image',
    '/adopt/beagle/opengraph-image', '/adopt/beagle/opengraph-image-1a2b3c', '/adopt/near/austin-tx/opengraph-image',
    '/', '/find', '/pricing', '/adoption', '/results',
  ])('serves %s', (pathname) => {
    expect(isServedAdoptPath(pathname)).toBe(true);
  });

  it.each([
    '/adopt/not-a-breed', '/adopt/Beagle', '/adopt/BEAGLE', '/adopt/beagle2', '/adopt/near/nowhere-zz', '/adopt/near/Austin-TX',
    '/adopt/beagle/austin-tx', '/adopt/beagle/austin-tx/opengraph-image', '/adopt/beagle/nowhere', '/adopt/near/austin-tx/extra',
    '/adopt/beagle/austin-tx/extra', '/adopt/not-a-breed/opengraph-image', '/adopt/near/nowhere-zz/opengraph-image',
    '/adopt/near/beagle', '/adopt/austin-tx', '/adopt/opengraph-image/opengraph-image', '/adopt/%00', '/adopt/a/b/c/d',
  ])('does not serve %s', (pathname) => {
    expect(isServedAdoptPath(pathname)).toBe(false);
  });

  it('serves every listed breed and city, and their share images', () => {
    for (const b of BREEDS) expect(isServedAdoptPath(`/adopt/${b.slug}`) && isServedAdoptPath(`/adopt/${b.slug}/opengraph-image`), b.slug).toBe(true);
    for (const c of CITIES) expect(isServedAdoptPath(`/adopt/near/${c.slug}`) && isServedAdoptPath(`/adopt/near/${c.slug}/opengraph-image`), c.slug).toBe(true);
  });

  it('the middleware sends them to the not-found page before any route runs, and lets listed pages through', () => {
    const run = (pathname: string) => middleware(new NextRequest(`https://www.dogyenta.com${pathname}`));
    for (const pathname of ['/adopt/not-a-breed', '/adopt/Beagle', '/adopt/near/nowhere-zz', '/adopt/beagle/austin-tx', '/adopt/zzz/opengraph-image']) {
      const response = run(pathname);
      expect(response.headers.get('x-middleware-rewrite'), pathname).toBe(`https://www.dogyenta.com${ADOPT_NOT_FOUND_PATH}`);
      expect(response.headers.get('Content-Security-Policy'), pathname).toBeTruthy();
    }
    for (const pathname of ['/adopt', '/adopt/beagle', '/adopt/near/austin-tx', '/adopt/beagle/opengraph-image', '/find', '/']) {
      const response = run(pathname);
      expect(response.headers.get('x-middleware-rewrite'), pathname).toBeNull();
      expect(response.headers.get('x-middleware-next'), pathname).toBe('1');
    }
  });

  it('no route answers the not-found address', () => {
    expect(existsSync(path.join(process.cwd(), 'app', ADOPT_NOT_FOUND_PATH.slice(1)))).toBe(false);
  });

  it('the share-image routes answer 404 for an unlisted slug, and for every breed-in-a-city address', async () => {
    const breedImage = (await import('@/app/adopt/[breed]/opengraph-image')).default;
    const cityImage = (await import('@/app/adopt/near/[city]/opengraph-image')).default;
    const breedCityImage = (await import('@/app/adopt/[breed]/[city]/opengraph-image')).default;

    await expect(breedImage({ params: Promise.resolve({ breed: 'not-a-breed' }) })).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(breedImage({ params: Promise.resolve({ breed: 'Beagle' }) })).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(cityImage({ params: Promise.resolve({ city: 'nowhere-zz' }) })).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(breedCityImage({ params: Promise.resolve({ breed: 'beagle', city: 'austin-tx' }) })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(renderAdoptOgImage).not.toHaveBeenCalled();

    expect(await breedImage({ params: Promise.resolve({ breed: 'beagle' }) })).toBe('IMAGE');
    expect(await cityImage({ params: Promise.resolve({ city: 'austin-tx' }) })).toBe('IMAGE');
    expect(renderAdoptOgImage).toHaveBeenCalledTimes(2);
  });
});

describe('links between the pages', () => {
  it('links to no breed-in-a-city page from the pages that are open', () => {
    for (const file of ['app/adopt/page.tsx', 'app/adopt/near/page.tsx', 'app/adopt/[breed]/page.tsx', 'app/adopt/near/[city]/page.tsx']) {
      const text = readFileSync(path.join(process.cwd(), file), 'utf8');
      expect(text, file).not.toMatch(/\/adopt\/\$\{[^}]+\}\/\$\{/);
    }
  });
});

describe('carrying a city or breed into the search form', () => {
  it('builds the link', () => {
    expect(findHref()).toBe('/find');
    expect(findHref({ zip: '78701' })).toBe('/find?zip=78701');
    expect(findHref({ breed: 'Pit Bull' })).toBe('/find?breed=Pit+Bull');
    expect(findHref({ zip: '78701', breed: 'Beagle' })).toBe('/find?zip=78701&breed=Beagle');
  });

  it('every breed\'s keyword and every city\'s ZIP code survives the round trip', () => {
    for (const b of BREEDS) expect(readFindPrefill(findHref({ breed: b.keyword }).split('?')[1]), b.slug).toEqual({ breed: b.keyword });
    for (const c of CITIES) expect(readFindPrefill(findHref({ zip: c.zip }).split('?')[1]), c.slug).toEqual({ zip: c.zip });
  });

  it.each([
    ['zip=1234', {}],
    ['zip=123456', {}],
    ['zip=abcde', {}],
    ['breed=%3Cscript%3E', {}],
    ['breed=' + 'a'.repeat(81), {}],
    ['breed=Beagle,Pug', {}],
    ['breed=', {}],
    ['', {}],
    ['zip=78701&breed=Shar-Pei', { zip: '78701', breed: 'Shar-Pei' }],
  ])('reads "%s" as %j', (search, expected) => {
    expect(readFindPrefill(search)).toEqual(expected);
  });

  it('adds to the form without removing or repeating what is there', () => {
    const form = { zipCodes: ['10001'], includeBreeds: ['Pug'], touched: { breedsInclude: false, age: true }, energy: 'low' };
    const next = applyFindPrefill(form, { zip: '78701', breed: 'Beagle' });

    expect(next).toEqual({ zipCodes: ['10001', '78701'], includeBreeds: ['Pug', 'Beagle'], touched: { breedsInclude: true, age: true }, energy: 'low' });
    expect(applyFindPrefill(next, { zip: '78701', breed: 'Beagle' })).toBe(next);
    expect(applyFindPrefill(form, {})).toBe(form);
  });

  it('the search form reads the link without the hook that would empty its server HTML', () => {
    const find = readFileSync(path.join(process.cwd(), 'app/find/page.tsx'), 'utf8');
    expect(find).toContain('readFindPrefill(window.location.search)');
    expect(find).not.toMatch(/useSearchParams\(\)\s*;/);
  });
});
