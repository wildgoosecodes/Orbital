import { ModelError } from './types.ts';

const RETRYABLE_STATUS = new Set([429, 503]);

/** POST JSON with up to two backoff retries on rate-limit/overload responses. */
export async function postJsonWithRetry(
  providerName: string,
  url: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<Record<string, unknown>> {
  let lastError = new ModelError(`${providerName} request failed`, 500);
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    if (res.ok) return res.json();

    lastError = new ModelError(`${providerName} API error ${res.status}: ${await res.text()}`, res.status);
    if (!RETRYABLE_STATUS.has(res.status)) throw lastError;
  }
  throw lastError;
}
