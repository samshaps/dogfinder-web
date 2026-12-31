/**
 * The /adopt pages: the breed and city lists, the wording rules, what is in the
 * sitemap, how the listings are fetched, and that breed-in-a-city pages are held back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import path from 'path';

const searchDogs = vi.fn();
vi.mock('@/lib/dogProviders', () => ({ getActiveDogProvider: () => ({ searchDogs }) }));
// The real cache needs a running Next.js server; here every call goes through.
vi.mock('next/cache', () => ({ unstable_cache: (fn: (...args: unknown[]) => unknown) => fn }));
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
import { breadcrumbJsonLd, collectionPageJsonLd, faqJsonLd } from '@/lib/seo/structured-data';
import {
  BREED_FACTS_NOTE,
  breedFaqs,
  breedTemperamentChips,
  breedTileCaption,
  breedWeightAndLifespan,
  cityFaqs,
} from '@/lib/seo/adopt-content';
import { getAdoptListings } from '@/lib/seo/listings';
import { ADOPT_LISTINGS_REVALIDATE_SECONDS, BREED_CITY_PAGES_OPEN, findHref } from '@/lib/seo/site';
import { applyFindPrefill, readFindPrefill } from '@/lib/find-prefill';
import sitemap from '@/app/sitemap';
import robots from '@/app/robots';

const saved = { ...process.env };
beforeEach(() => {
  process.env.VERCEL_ENV = 'production';
  delete process.env.NEXT_PUBLIC_BASE_URL;
  searchDogs.mockReset();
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
    expect(readFileSync(path.join(process.cwd(), 'components/adopt/AdoptDogGrid.tsx'), 'utf8')).toContain('RescueGroups.org');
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

    const collection = collectionPageJsonLd({ name: 'x', description: 'y', path: '/adopt/beagle', dogs: [dog()] as never });
    expect(collection.url).toBe('https://www.dogyenta.com/adopt/beagle');
    expect(collection.mainEntity.numberOfItems).toBe(1);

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
  it('asks the provider once, directly, with no link checks, for at most 24 dogs', async () => {
    searchDogs.mockResolvedValue({ items: [dog()], total: 1 });
    const result = await getAdoptListings(getBreedBySlug('beagle')!, undefined);

    expect(result).toMatchObject({ ok: true, total: 1 });
    expect(searchDogs).toHaveBeenCalledTimes(1);
    expect(searchDogs).toHaveBeenCalledWith(expect.objectContaining({ breedKeyword: 'Beagle', limit: 24, page: 1, skipLinkChecks: true, allowCaching: true }));
  });

  it('searches 50 miles around a city\'s ZIP code', async () => {
    searchDogs.mockResolvedValue({ items: [], total: 0 });
    await getAdoptListings(undefined, getCityBySlug('denver-co')!);
    expect(searchDogs).toHaveBeenCalledWith(expect.objectContaining({ zip: '80202', radius: 50 }));
  });

  it('shows only dogs whose labels really match the breed', async () => {
    searchDogs.mockResolvedValue({ items: [dog({ id: 'a', breeds: ['Collie'] }), dog({ id: 'b', breeds: ['Border Collie'] })], total: 2 });
    const result = await getAdoptListings(getBreedBySlug('collie')!, getCityBySlug('austin-tx')!);
    expect(result.dogs.map((d) => d.id)).toEqual(['a']);
  });

  it('reports a provider failure as not ok, and logs no more than the error\'s name', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    searchDogs.mockRejectedValue(new Error('upstream said: key abc123 rejected'));
    const result = await getAdoptListings(getBreedBySlug('pug')!, undefined);

    expect(result).toEqual({ ok: false, dogs: [], total: 0 });
    expect(JSON.stringify(log.mock.calls)).not.toContain('abc123');
  });

  it('keeps successful listings for a day', () => {
    expect(ADOPT_LISTINGS_REVALIDATE_SECONDS).toBe(86400);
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
    ['a city', '@/app/adopt/near/[city]/page', { city: 'nowhere-zz' }],
  ])('answers 404 for %s that is not on the list, with no provider call', async (_name, file, params) => {
    const page = await import(/* @vite-ignore */ file);
    await expect(page.default({ params: Promise.resolve(params) })).rejects.toThrow('NEXT_NOT_FOUND');
    expect(await page.generateMetadata({ params: Promise.resolve(params) })).toEqual({});
    expect(searchDogs).not.toHaveBeenCalled();
  });

  it('marks a breed page noindex when its listings could not be loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const page = await import('@/app/adopt/[breed]/page');
    searchDogs.mockRejectedValue(new Error('down'));
    expect((await page.generateMetadata({ params: Promise.resolve({ breed: 'boxer' }) })).robots).toEqual({ index: false, follow: true });

    searchDogs.mockResolvedValue({ items: [], total: 0 });
    const ok = await page.generateMetadata({ params: Promise.resolve({ breed: 'whippet' }) });
    expect(ok.robots).toBeUndefined();
    expect(ok.alternates?.canonical).toBe('https://www.dogyenta.com/adopt/whippet');
  });

  it('marks a city page noindex when listings failed or there are none', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const page = await import('@/app/adopt/near/[city]/page');
    searchDogs.mockRejectedValue(new Error('down'));
    expect((await page.generateMetadata({ params: Promise.resolve({ city: 'tampa-fl' }) })).robots).toEqual({ index: false, follow: true });
    searchDogs.mockResolvedValue({ items: [], total: 0 });
    expect((await page.generateMetadata({ params: Promise.resolve({ city: 'miami-fl' }) })).robots).toEqual({ index: false, follow: true });
    searchDogs.mockResolvedValue({ items: [dog()], total: 1 });
    expect((await page.generateMetadata({ params: Promise.resolve({ city: 'boise-id' }) })).robots).toBeUndefined();
  });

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
