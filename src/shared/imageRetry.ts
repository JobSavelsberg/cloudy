/** When to load an image again after it failed. */

const RETRY_DELAYS_MS = [1_000, 3_000, 10_000, 30_000];

/** 4xx answers that can go away: expired token, timeout, file still being processed, server busy. */
const TEMPORARY = new Set([401, 408, 425, 429]);

/** The HTTP status in an expo-image error ("… status code: 429"), or null if the server didn't answer. */
export function imageErrorStatus(message: string): number | null {
  const match = /status code: (\d{3})/i.exec(message);
  return match ? Number(match[1]) : null;
}

/** How long to wait before trying again, or null to give up. `attempt` counts the retries so far. */
export function retryDelayMs(status: number | null, attempt: number): number | null {
  if (status !== null && status >= 400 && status < 500 && !TEMPORARY.has(status)) return null;
  // An expired token only needs a new one, not a wait
  if (status === 401 && attempt === 0) return 0;
  return RETRY_DELAYS_MS[attempt] ?? null;
}
