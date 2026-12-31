import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { readIncludeBreedsParam } from '@/lib/breed-params';

const read = (query: string) => readIncludeBreedsParam(new URLSearchParams(query));

describe('readIncludeBreedsParam', () => {
  it('reads includeBreeds, as sent by the interactive search', () => {
    expect(read('zip=11211&includeBreeds=poodle,labrador')).toEqual(['poodle', 'labrador']);
  });

  it('reads breed, as sent by the alert email cron and test email', () => {
    expect(read('zip=11211&breed=poodle,labrador')).toEqual(['poodle', 'labrador']);
  });

  it('merges both names without duplicates', () => {
    expect(read('includeBreeds=Poodle&breed=poodle,beagle')).toEqual(['Poodle', 'beagle']);
  });

  it('ignores empty values', () => {
    expect(read('zip=11211')).toEqual([]);
    expect(read('breed=&includeBreeds=,%20,')).toEqual([]);
  });

  it('trims whitespace', () => {
    expect(read('breed=%20lab%20mix%20,%20doodle')).toEqual(['lab mix', 'doodle']);
  });
});

describe('/api/dogs callers and the route agree on the breed parameter', () => {
  const source = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');

  it('the route reads the parameter through readIncludeBreedsParam', () => {
    const route = source('app/api/dogs/route.ts');
    expect(route).toContain('readIncludeBreedsParam(searchParams)');
    expect(route).not.toMatch(/searchParams\.get\('(breed|includeBreeds)'\)/);
  });

  it('every name a caller sends is one the route accepts', () => {
    const accepted = ['includeBreeds', 'breed'];
    const sent = [
      ...source('app/api/cron/email-alerts/route.ts').matchAll(/queryParams\.append\('(breed|includeBreeds)'/g),
      ...source('lib/email/service.ts').matchAll(/searchParams\.append\('(breed|includeBreeds)'/g),
      ...source('lib/api.ts').matchAll(/setCSV\('(breed|includeBreeds)'/g),
    ].map((m) => m[1]);
    expect(sent.length).toBeGreaterThanOrEqual(3);
    for (const name of sent) expect(accepted).toContain(name);
  });
});
