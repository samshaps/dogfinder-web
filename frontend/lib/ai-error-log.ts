/**
 * Logging a failure of the AI client without logging the error itself.
 *
 * The client's error objects carry the whole response: headers (a set-cookie
 * value among them), request ids and the request that was sent. None of that
 * belongs in a log. Only three short fields are kept: the error's name, the
 * HTTP status and the provider's error code.
 *
 * A failure usually repeats for every dog in a request (no credit, rate limit),
 * so failures are counted and reported in one line instead of one line each.
 */

export interface AiErrorSummary {
  name: string;
  status?: number;
  code?: string;
}

/** A short word made only of characters that cannot carry a message or an address. */
function shortWord(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const word = value.trim();
  return /^[A-Za-z0-9_.-]{1,60}$/.test(word) ? word : undefined;
}

/** The name, status and code of an error. Nothing else on it is read. */
export function describeAiError(error: unknown): AiErrorSummary {
  if (typeof error !== 'object' || error === null) return { name: 'UnknownError' };
  const e = error as Record<string, unknown>;
  const summary: AiErrorSummary = { name: shortWord(e.name) ?? 'Error' };
  if (typeof e.status === 'number' && Number.isInteger(e.status) && e.status >= 100 && e.status <= 599) summary.status = e.status;
  const code = shortWord(e.code);
  if (code) summary.code = code;
  return summary;
}

/** Counts AI failures so that a run or a request reports them in one line. */
export class AiFailureTally {
  private kinds = new Map<string, { error: AiErrorSummary; count: number }>();

  record(error: unknown): void {
    const summary = describeAiError(error);
    const key = `${summary.name}|${summary.status ?? ''}|${summary.code ?? ''}`;
    const entry = this.kinds.get(key);
    if (entry) entry.count++;
    else this.kinds.set(key, { error: summary, count: 1 });
  }

  get count(): number {
    let total = 0;
    for (const entry of this.kinds.values()) total += entry.count;
    return total;
  }

  /** One warning for everything recorded, or nothing when nothing failed. Then starts again from zero. */
  report(where: string): void {
    if (this.kinds.size === 0) return;
    const failures = [...this.kinds.values()].map(({ error, count }) => ({ ...error, count }));
    this.kinds.clear();
    console.warn(`[ai] ${where}: AI step failed, fallback used`, JSON.stringify({ failed: failures.reduce((n, f) => n + f.count, 0), failures }));
  }
}
