/**
 * robots.txt, the sitemap and the site address: what production serves, and
 * that nothing outside production can be indexed.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import robots, { DISALLOWED_PATHS } from '@/app/robots';
import sitemap from '@/app/sitemap';
import { absoluteUrl, DEFAULT_SITE_URL, getSiteUrl, isIndexable, PUBLIC_PAGES, publicPageMetadata } from '@/lib/seo/site';

const saved = { ...process.env };
const setEnv = (vercelEnv: string | undefined, baseUrl?: string) => {
  if (vercelEnv === undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV = vercelEnv;
  if (baseUrl === undefined) delete process.env.NEXT_PUBLIC_BASE_URL; else process.env.NEXT_PUBLIC_BASE_URL = baseUrl;
};
beforeEach(() => setEnv('production'));
afterEach(() => { process.env = { ...saved }; });

const NOT_PRODUCTION: Array<[string, string | undefined]> = [['a preview or staging', 'preview'], ['a development', 'development'], ['a local run with no', undefined], ['an unknown', 'Production ']];

describe('the site address', () => {
  it('defaults to the www host', () => {
    expect(DEFAULT_SITE_URL).toBe('https://www.dogyenta.com');
    expect(getSiteUrl()).toBe('https://www.dogyenta.com');
  });

  it('can be overridden by the base-URL variable, without a trailing slash or path', () => {
    setEnv('production', 'https://example.org/');
    expect(getSiteUrl()).toBe('https://example.org');
    setEnv('production', 'https://example.org/some/path?x=1');
    expect(getSiteUrl()).toBe('https://example.org');
  });

  it.each(['', '   ', 'not a url', 'http://localhost:3000', 'http://127.0.0.1:3000', 'ftp://example.org', 'javascript:alert(1)'])('ignores an unusable override: "%s"', (value) => {
    setEnv('production', value);
    expect(getSiteUrl()).toBe(DEFAULT_SITE_URL);
  });

  it('is indexable in production only', () => {
    expect(isIndexable()).toBe(true);
    for (const [, value] of NOT_PRODUCTION) {
      setEnv(value);
      expect(isIndexable()).toBe(false);
    }
  });
});

describe('robots.txt', () => {
  it('in production allows the public pages, keeps the API and account pages out, and points at the sitemap', () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules : [result.rules];

    expect(rules).toEqual([{ userAgent: '*', allow: '/', disallow: DISALLOWED_PATHS }]);
    expect(DISALLOWED_PATHS).toEqual(expect.arrayContaining(['/api/', '/auth/', '/profile', '/results', '/unsubscribe']));
    for (const { path: publicPath } of Object.values(PUBLIC_PAGES)) {
      expect(DISALLOWED_PATHS.some((blocked) => publicPath !== '/' && publicPath.startsWith(blocked.replace(/\/$/, '')))).toBe(false);
    }
    expect(result.sitemap).toBe('https://www.dogyenta.com/sitemap.xml');
  });

  it('uses the overridden address for the sitemap line', () => {
    setEnv('production', 'https://example.org');
    expect(robots().sitemap).toBe('https://example.org/sitemap.xml');
  });

  it.each(NOT_PRODUCTION)('on %s deployment disallows everything and names no sitemap', (_name, value) => {
    setEnv(value);
    const result = robots();

    expect(result.rules).toEqual([{ userAgent: '*', disallow: '/' }]);
    expect(result.sitemap).toBeUndefined();
  });
});

describe('sitemap', () => {
  it('in production starts with the four public pages, on the site address', () => {
    expect(sitemap().map((entry) => entry.url).slice(0, 4)).toEqual([
      'https://www.dogyenta.com/',
      'https://www.dogyenta.com/find',
      'https://www.dogyenta.com/about',
      'https://www.dogyenta.com/pricing',
    ]);
  });

  it('gives no dates or other invented detail', () => {
    for (const entry of sitemap()) expect(Object.keys(entry)).toEqual(['url']);
  });

  it('lists only pages that exist, and none that robots.txt disallows', () => {
    for (const { path: publicPath } of Object.values(PUBLIC_PAGES)) {
      const file = path.join(process.cwd(), 'app', publicPath === '/' ? '' : publicPath, 'page.tsx');
      expect(existsSync(file), file).toBe(true);
    }
    expect(sitemap().some((entry) => /\/(api|auth|profile|results|unsubscribe)/.test(new URL(entry.url).pathname))).toBe(false);
  });

  it('follows the overridden address', () => {
    setEnv('production', 'https://example.org');
    expect(sitemap()[0].url).toBe('https://example.org/');
  });

  it.each(NOT_PRODUCTION)('on %s deployment is empty', (_name, value) => {
    setEnv(value);
    expect(sitemap()).toEqual([]);
  });
});

describe('page titles, descriptions and canonical addresses', () => {
  it.each(Object.keys(PUBLIC_PAGES) as Array<keyof typeof PUBLIC_PAGES>)('%s has its own title, description and canonical address', (page) => {
    const metadata = publicPageMetadata(page);

    expect(String(metadata.title).trim().length).toBeGreaterThanOrEqual(5);
    expect(String(metadata.description).length).toBeGreaterThan(40);
    expect(String(metadata.description).length).toBeLessThanOrEqual(160);
    expect(metadata.alternates?.canonical).toBe(absoluteUrl(PUBLIC_PAGES[page].path));
    expect(String(metadata.alternates?.canonical)).toMatch(/^https:\/\/www\.dogyenta\.com\//);
  });

  it('gives no two pages the same title or description', () => {
    const pages = Object.values(PUBLIC_PAGES);
    expect(new Set(pages.map((p) => p.title)).size).toBe(pages.length);
    expect(new Set(pages.map((p) => p.description)).size).toBe(pages.length);
  });

  it.each(['find', 'about', 'pricing'])('the %s page takes its metadata from the shared list', (page) => {
    const layout = readFileSync(path.join(process.cwd(), 'app', page, 'layout.tsx'), 'utf8');
    expect(layout).toContain(`publicPageMetadata('${page}')`);
  });

  it('the home page and the root layout use the shared address, with no hard-coded host', () => {
    const home = readFileSync(path.join(process.cwd(), 'app', 'page.tsx'), 'utf8');
    const layout = readFileSync(path.join(process.cwd(), 'app', 'layout.tsx'), 'utf8');

    expect(home).toContain("publicPageMetadata('home')");
    expect(home).not.toMatch(/https?:\/\/(www\.)?dogyenta\.com/);
    expect(layout).toContain('metadataBase: new URL(getSiteUrl())');
    expect(layout).toMatch(/isIndexable\(\) \? \{\} : \{ robots: \{ index: false, follow: false \} \}/);
  });

  it('the pricing page no longer uses the hook that keeps it out of the server HTML', () => {
    const pricing = readFileSync(path.join(process.cwd(), 'app', 'pricing', 'page.tsx'), 'utf8');
    expect(pricing).not.toMatch(/useSearchParams\(\)\s*;/);
    expect(pricing).not.toContain('<Suspense');
  });
});
