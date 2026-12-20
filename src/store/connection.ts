/**
 * One connection state for the whole app: the first load that fails for lack of a connection
 * (or hangs, see READ_TIMEOUT in opencloud.ts) puts every screen offline at once, not only the
 * one that waited. Android's own network state can't tell: with a VPN like Tailscale it stays
 * "connected" without mobile data.
 *
 * While offline, `probe` loads one thing on screen every `every` ms and when the app comes back
 * to the front, without waiting for loads that are stuck on the dead connection. The first
 * answer puts the app back online, and `refresh` reloads the rest.
 */
export type Connection = {
  readonly offline: boolean;
  /** A load starts: pass the number to `failed` or `answered`. */
  begin(): number;
  /** Load `n` failed for lack of a connection. Old news if a later load got an answer. */
  failed(n: number): void;
  /** Load `n` got an answer from the server; `key` needn't be loaded again. */
  answered(n: number, key?: string): void;
  /** The app came back to the front. */
  resumed(): void;
  subscribe(listener: () => void): () => void;
};

export function createConnection(probe: () => void, refresh: (except?: string) => void, every = 5_000): Connection {
  let offline = false;
  let started = 0;
  let lastAnswered = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const listeners = new Set<() => void>();

  const set = (value: boolean) => {
    offline = value;
    clearInterval(timer);
    timer = value ? setInterval(probe, every) : undefined;
    listeners.forEach((fn) => fn());
  };

  return {
    get offline() {
      return offline;
    },
    begin() {
      return ++started;
    },
    failed(n) {
      if (!offline && n > lastAnswered) set(true);
    },
    answered(n, key) {
      lastAnswered = Math.max(lastAnswered, n);
      if (!offline) return;
      set(false);
      // The other screens were showing saved data, or are stuck on the dead connection
      refresh(key);
    },
    resumed() {
      if (offline) probe();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
