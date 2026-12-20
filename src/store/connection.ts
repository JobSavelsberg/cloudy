/**
 * One connection state for the whole app: the first load that fails for lack of a connection
 * (or hangs, see READ_TIMEOUT in opencloud.ts) puts every screen offline at once, not only the
 * one that waited. Android's own network state can't tell: with a VPN like Tailscale it stays
 * "connected" without mobile data.
 *
 * While offline, `probe` loads one thing on screen every `every` ms, without waiting for loads
 * that are stuck on the dead connection. The first answer puts the app back online, and data.ts
 * reloads the rest.
 */
export type Connection = {
  readonly offline: boolean;
  /** A load starts: pass the number to `failed` or `answered`. */
  begin(): number;
  /** Load `n` failed for lack of a connection. Old news if a later load got an answer. */
  failed(n: number): void;
  /** Load `n` got an answer from the server. */
  answered(n: number): void;
  subscribe(listener: () => void): () => void;
};

export function createConnection(probe: () => void, every = 5_000): Connection {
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
    answered(n) {
      lastAnswered = Math.max(lastAnswered, n);
      if (offline) set(false);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
