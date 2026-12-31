/**
 * The one request an /adopt page makes to the listings provider, and the one the
 * interactive search makes: what is sent, what is never sent, and when it gives up.
 * The provider here is the real code; only the network is replaced.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RescueGroupsDogProvider } from '@/lib/dogProviders';

const PROVIDER = 'https://provider.test/v5';
const saved = { ...process.env };
let fetchMock: ReturnType<typeof vi.fn>;

const animal = (id: string, url: string) => ({
  id,
  type: 'animals',
  attributes: { name: `Dog ${id}`, breedPrimary: 'Beagle', url },
  relationships: { orgs: { data: [{ type: 'orgs', id: 'org-1' }] } },
});
const envelope = (animals: unknown[]) => ({ data: animals, included: [{ type: 'orgs', id: 'org-1', attributes: { name: 'Happy Tails Rescue' } }], meta: { pagination: { total: animals.length, count: animals.length, current_page: 1 } } });
const reply = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, statusText: 'x', json: async () => body, text: async () => JSON.stringify(body), headers: new Headers() }) as unknown as Response;

beforeEach(() => {
  process.env.RESCUEGROUPS_API_KEY = 'test-key';
  process.env.RESCUEGROUPS_BASE_URL = PROVIDER;
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  fetchMock = vi.fn(async (input: unknown) =>
    String(input).startsWith(PROVIDER)
      ? reply(envelope([animal('1', 'https://shelter-one.test/dog/1'), animal('2', 'https://shelter-two.test/dog/2')]))
      : reply({}, 200),
  );
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  process.env = { ...saved };
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const provider = () => new RescueGroupsDogProvider();
const adoptCall = { breedKeyword: 'Beagle', page: 1, limit: 50, allowCaching: true, skipLinkChecks: true, timeoutMs: 8000, strictResponse: true };
const hosts = () => fetchMock.mock.calls.map((call) => new URL(String(call[0])).host);

describe('the /adopt request', () => {
  it('is one request, to the provider, and none to shelters\' own sites', async () => {
    const page = await provider().searchDogs(adoptCall);
    expect(page.items).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(hosts()).toEqual(['provider.test']);
    expect(page.items.map((d) => d.url)).toEqual(['https://shelter-one.test/dog/1', 'https://shelter-two.test/dog/2']);
  });

  it('without skipLinkChecks the same search does contact the shelters\' sites (so the check above means something)', async () => {
    await provider().searchDogs({ ...adoptCall, skipLinkChecks: false });
    expect(hosts()).toContain('shelter-one.test');
    expect(hosts()).toContain('shelter-two.test');
  });

  it('asks the provider for the breed, newest first, 50 at most', async () => {
    await provider().searchDogs(adoptCall);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.data.filters).toContainEqual({ fieldName: 'animals.breedPrimary', operation: 'contains', criteria: 'Beagle' });
    expect(body.data.page).toEqual({ limit: 50, current: 1 });
    expect(body.data.sort).toEqual([{ fieldName: 'animals.publishedDate', direction: 'desc' }]);

    await provider().searchDogs({ ...adoptCall, limit: 500 });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body)).data.page.limit).toBe(50);
  });

  it('asks for the exact label when told to', async () => {
    await provider().searchDogs({ ...adoptCall, breedKeyword: 'Collie', breedExact: true });
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.data.filters).toContainEqual({ fieldName: 'animals.breedPrimary', operation: 'equals', criteria: 'Collie' });
    expect(JSON.stringify(body)).not.toContain('contains');
  });

  it('sends no breed filter when no breed is asked for, and a radius when a ZIP code is', async () => {
    await provider().searchDogs({ ...adoptCall, breedKeyword: undefined, zip: '78701', radius: 50, limit: 24 });
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(JSON.stringify(body)).not.toContain('breedPrimary');
    expect(body.data.filterRadius).toEqual({ miles: 50, postalcode: '78701' });
  });

  it('may be stored by the framework; the interactive search may not', async () => {
    await provider().searchDogs(adoptCall);
    expect('cache' in fetchMock.mock.calls[0][1]).toBe(false);

    fetchMock.mockClear();
    await provider().searchDogs({ zip: '78701', page: 1, limit: 20, skipLinkChecks: true });
    expect(fetchMock.mock.calls[0][1].cache).toBe('no-store');
  });

  it('gives up after its timeout when the provider does not answer', async () => {
    fetchMock.mockImplementation(
      (_input: unknown, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        }),
    );
    const started = Date.now();
    await expect(provider().searchDogs({ ...adoptCall, timeoutMs: 40 })).rejects.toMatchObject({ name: 'AbortError' });
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('gives up when the provider sends headers and then stalls on the body', async () => {
    fetchMock.mockImplementation(async (_input: unknown, init: RequestInit) => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: () =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        }),
    }));
    await expect(provider().searchDogs({ ...adoptCall, timeoutMs: 40 })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it.each([
    ['an empty object', {}],
    ['a list', []],
    ['text', 'OK'],
    ['null', null],
    ['an error object', { errors: [{ title: 'nope' }] }],
    ['data that is not a list', { data: 'none', meta: {} }],
  ])('fails, rather than answering "no dogs", when a 200 carries %s', async (_name, body) => {
    fetchMock.mockResolvedValue(reply(body));
    await expect(provider().searchDogs(adoptCall)).rejects.toThrow('unexpected response body');
  });

  it('accepts the provider\'s own ways of saying there are none', async () => {
    fetchMock.mockResolvedValue(reply({ data: [], meta: { pagination: { total: 0 } } }));
    expect((await provider().searchDogs(adoptCall)).items).toEqual([]);
    fetchMock.mockResolvedValue(reply({ meta: { pagination: { total: 0 } } }));
    expect((await provider().searchDogs(adoptCall)).items).toEqual([]);
  });

  it('fails on an error status', async () => {
    fetchMock.mockResolvedValue(reply({ errors: [] }, 503));
    await expect(provider().searchDogs(adoptCall)).rejects.toThrow('RescueGroups API error: 503');
  });
});
