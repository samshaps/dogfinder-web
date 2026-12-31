/**
 * When no reason can be written for a top match at all (the AI step and the
 * built fallback both fail), the line shown must not claim a judgement nobody
 * made.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ generateTop3Reasoning: vi.fn() }));
vi.mock('@/lib/explanation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/explanation')>()),
  generateTop3Reasoning: mocks.generateTop3Reasoning,
}));

import { processDogMatching } from '@/lib/matching-flow';

const dogs: any[] = [
  { id: '1', name: 'Buddy', breeds: ['Goldendoodle'], age: 'adult', size: 'medium', energy: 'medium', temperament: ['quiet'], location: { zip: '10001', distanceMi: 10 } },
  { id: '2', name: 'Max', breeds: ['Husky'], age: 'young', size: 'large', energy: 'high', temperament: ['active'], location: { zip: '10002', distanceMi: 20 } },
];
const prefs: any = { zipCodes: ['10001'], radiusMi: 50, age: ['adult'], size: ['medium'] };

describe('last-resort reason for a top match', () => {
  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mocks.generateTop3Reasoning.mockReset().mockRejectedValue(new Error('no reason could be written'));
  });
  afterEach(() => vi.restoreAllMocks());

  it('says the dog is one of the top matches, and nothing more', async () => {
    const results: any = await processDogMatching(prefs, dogs, { useAi: false });

    expect(results.topMatches.length).toBeGreaterThan(0);
    const names = new Map(dogs.map((dog) => [dog.id, dog.name]));
    for (const match of results.topMatches) {
      expect(match.reasons.primary150).toBe(`${names.get(match.dogId)} is one of your top matches.`);
      expect(match.reasons.primary150).not.toMatch(/great match|based on your preferences|try again/i);
    }
  });
});
