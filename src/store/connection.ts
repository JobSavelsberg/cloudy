/**
 * One connection state for the whole app: the first load that fails for lack of a connection
 * (or hangs, see READ_TIMEOUT_MS in opencloud.ts) marks every screen as disconnected at once, not only the
 * one that waited. Android's own network state can't tell: with a VPN like Tailscale it stays
 * "connected" without mobile data.
 *
 * While disconnected, `probe` loads one thing on screen every `probeIntervalMs`, without waiting for loads
 * that are stuck on the dead connection. The first answer puts the app back online, and data.ts
 * reloads the rest.
 */
export type Connection = {
  readonly disconnected: boolean;
  /** A load starts: pass the number to `failed` or `answered`. */
  begin(): number;
  /** Load `n` failed for lack of a connection. Old news if a later load got an answer. */
  failed(n: number): void;
  /** Load `n` got an answer from the server. */
  answered(n: number): void;
  subscribe(listener: () => void): () => void;
};

export function createConnection(probe: () => void, probeIntervalMs = 5_000): Connection {
  let disconnected = false;
  let started = 0;
  let lastAnswered = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const listeners = new Set<() => void>();

  const setDisconnected = (value: boolean) => {
    disconnected = value;
    clearInterval(timer);
    timer = value ? setInterval(probe, probeIntervalMs) : undefined;
    listeners.forEach((fn) => fn());
  };

  return {
    get disconnected() {
      return disconnected;
    },
    begin() {
      return ++started;
    },
    failed(n) {
      if (!disconnected && n > lastAnswered) setDisconnected(true);
    },
    answered(n) {
      lastAnswered = Math.max(lastAnswered, n);
      if (disconnected) setDisconnected(false);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
