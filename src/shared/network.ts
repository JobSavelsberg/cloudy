/**
 * Runs `work` for at most `ms`: after that its signal aborts and the result is a TypeError, the
 * same kind of error fetch gives for a lost connection, so callers treat both alike.
 */
export async function withTimeout<T>(work: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new TypeError('Network request timed out'));
    }, ms);
  });
  try {
    return await Promise.race([work(controller.signal), expired]);
  } finally {
    clearTimeout(timer);
  }
}

/** Whether a failed request failed for lack of a connection, rather than an answer from the server. */
export function isNetworkError(e: unknown): boolean {
  return (
    e instanceof TypeError ||
    (e instanceof Error &&
      /network request failed|unable to resolve host|failed to connect|connection (abort|reset)|timed? ?out/i.test(
        e.message,
      ))
  );
}
