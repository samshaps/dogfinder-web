/**
 * Validates a URL by making a lightweight HEAD request.
 * Returns true for 2xx/3xx responses, false for 4xx/5xx or timeouts.
 *
 * Used to detect dead adoption links from RescueGroups before serving results.
 */
export async function validateUrl(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      signal: AbortSignal.timeout(3000),
    });
    const ok = response.status >= 200 && response.status < 400;
    if (!ok) logFailedCheck(url, response.status);
    return ok;
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    logFailedCheck(url, timedOut ? 'timeout' : 'network_error');
    return false;
  }
}

/**
 * One line per failed check, so the failures can be counted by host and status
 * and compared with whether the links really are dead. Host and status only:
 * never the path or query of the link.
 */
function logFailedCheck(url: string, status: number | 'timeout' | 'network_error'): void {
  let host = 'unparseable';
  try {
    host = new URL(url).host;
  } catch {
    // keep 'unparseable'
  }
  console.warn('[listing-link] check failed', JSON.stringify({ host, status }));
}
