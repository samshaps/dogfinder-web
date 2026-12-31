import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateTop3Reasoning } from '../lib/explanation';

const mockFetch = vi.fn();
global.fetch = mockFetch as any;

describe('E2E citation and verification', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    // Ensure debug logs can be enabled without failing
    (process as any).env.DEBUG_REASONING = '1';
  });

  const dog = {
    id: 'd1', name: 'Cleo', breeds: ['Poodle'], age: 'young', size: 'medium', energy: 'medium',
    temperament: ['kid-friendly'], location: { zip: '10001' }
  } as any;

  const analysis = {
    dogId: 'd1', score: 95, matchedPrefs: ['medium energy', 'quiet'], unmetPrefs: [], reasons: {}
  } as any;

  const effectivePrefs = {
    zipCodes: ['10001'], radiusMi: 50,
    breeds: { include: [], exclude: [], expandedInclude: [], expandedExclude: [], notes: [], origin: 'user' },
    age: { value: [], origin: 'default' },
    size: { value: [], origin: 'default' },
    energy: { value: 'medium', origin: 'user' },
    temperament: { value: ['quiet'], origin: 'user' },
    flags: { quietPreferred: true }
  } as any;

  // This test used to be named 'patches a "moderate energy" sentence to cite
  // "medium energy"'. It never exercised that: the fetch it mocks is not called,
  // no AI provider is configured in tests, and it passed only because the old
  // built line happened to contain the words "medium energy". It now states what
  // it actually covers.
  it('uses the built line, naming the kinds of preference matched, when no AI provider is available', async () => {
    const res = await generateTop3Reasoning(dog, analysis, effectivePrefs);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(res.primary).toBe('Cleo matches your energy and temperament preferences.');
  });

});


