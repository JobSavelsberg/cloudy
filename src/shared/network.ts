/** The server didn't answer. A TypeError, as the fetch standard has it. */
export class NetworkError extends TypeError {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'NetworkError';
  }
}

/** Not about the connection, though the request never got an answer: trying again won't help. */
const NOT_THE_CONNECTION =
  /certificate|ssl|trust anchor|certpath|handshake|ENOSPC|space left|EACCES|ENOENT|no such file|does not exist/i;

/**
 * What went wrong with a request that got no answer from the server. Expo throws plain errors with
 * whatever text Android has ("stream was reset", "connection closed", …), so everything that isn't
 * known to be something else is the connection.
 */
export function requestError(e: unknown): unknown {
  return e instanceof Error && NOT_THE_CONNECTION.test(e.message) ? e : new NetworkError(e);
}

/** Like fetch, for all requests to the server: without an answer it fails with a NetworkError. */
export async function fetchFromServer(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (e) {
    throw requestError(e);
  }
}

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
