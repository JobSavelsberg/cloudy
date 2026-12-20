/**
 * One connection state for the whole app: the first load that fails for lack of a connection
 * (or hangs, see READ_TIMEOUT in opencloud.ts) puts every screen offline at once, not only the
 * one that waited. While offline, `retry` runs every `every` ms and when the app comes back to
 * the front; the first answer puts the app back online and retries the rest. Android's own
 * network state can't tell: with a VPN like Tailscale it stays "connected" without mobile data.
 */
export type Connection = {
  readonly offline: boolean;
  /** A load failed for lack of a connection. */
  failed(): void;
  /** A load got an answer from the server; `key` needn't be loaded again. */
  answered(key?: string): void;
  /** The app came back to the front. */
  resumed(): void;
  subscribe(listener: () => void): () => void;
};

export function createConnection(retry: (except?: string) => void, every = 15_000): Connection {
  let offline = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const listeners = new Set<() => void>();

  const set = (value: boolean) => {
    offline = value;
    clearInterval(timer);
    timer = value ? setInterval(() => retry(), every) : undefined;
    listeners.forEach((fn) => fn());
  };

  return {
    get offline() {
      return offline;
    },
    failed() {
      if (!offline) set(true);
    },
    answered(key) {
      if (!offline) return;
      set(false);
      // The other screens were showing saved data: refresh them
      retry(key);
    },
    resumed() {
      if (offline) retry();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
