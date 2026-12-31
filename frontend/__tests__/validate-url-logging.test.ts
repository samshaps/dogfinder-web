/**
 * A failed listing-link check is logged as host and status only, so the
 * failures can be counted without the log holding any link in full.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validateUrl } from '@/lib/utils/validate-url';

const LINK = 'https://shelter.example.org:8443/adopt/dog-123?ref=abc&visitor=someone';

describe('validateUrl logging', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  const logged = () => warn.mock.calls.map((call) => call.join(' '));

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('logs nothing when the link answers', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 200 }));

    expect(await validateUrl(LINK)).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([404, 405, 403, 500])('logs host and status for a %i, and still reports the link as failed', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status }));

    expect(await validateUrl(LINK)).toBe(false);
    expect(logged()).toEqual([`[listing-link] check failed {"host":"shelter.example.org:8443","status":${status}}`]);
  });

  it('logs a timeout and a network failure by name', async () => {
    const timeout = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(timeout).mockRejectedValueOnce(new TypeError(`fetch failed for ${LINK}`)));

    expect(await validateUrl(LINK)).toBe(false);
    expect(await validateUrl(LINK)).toBe(false);
    expect(logged()).toEqual([
      '[listing-link] check failed {"host":"shelter.example.org:8443","status":"timeout"}',
      '[listing-link] check failed {"host":"shelter.example.org:8443","status":"network_error"}',
    ]);
  });

  it('never logs the path, the query or the error text', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ status: 404 }).mockRejectedValueOnce(new Error(`cannot reach ${LINK}`)));

    await validateUrl(LINK);
    await validateUrl(LINK);
    await validateUrl('not a link');

    const all = logged().join('\n');
    for (const secret of ['adopt', 'dog-123', 'ref=', 'visitor', 'someone', 'not a link', 'https://']) expect(all).not.toContain(secret);
    expect(logged()[2]).toBe('[listing-link] check failed {"host":"unparseable","status":"network_error"}');
  });
});
