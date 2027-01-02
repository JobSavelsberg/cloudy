import { checkConnection, isDisconnected, noteConnection, onConnectionChange } from './data';
import type { Client, Progress } from '@/api/types';

/** Without new bytes for this long, ask the server for a sign of life. */
const STALL_MS = 3_000;

/**
 * Runs a download or upload as part of the app's connection state. On a dead connection it just
 * hangs, and Android can't tell (see connection.ts), so silence makes it check: a slow server
 * answers that and it goes on; without an answer the whole app is disconnected, and
 * every transfer stops at once with a network error. Bytes that go through prove the connection is
 * there: a check that got no answer meanwhile only means it is busy.
 */
export async function transfer<T>(
  client: Client,
  onProgress: Progress | undefined,
  start: (onProgress: Progress, signal: AbortSignal) => Promise<T>,
  stallMs = STALL_MS,
): Promise<T> {
  const controller = new AbortController();
  let stallTimer: ReturnType<typeof setTimeout> | undefined;
  const watch = () => {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => void checkConnection(client).then(() => isDone || watch()), stallMs);
  };
  let stopListening = () => {};
  let isDone = false;
  let lastBytes = 0;
  const lost = new Promise<never>((_, reject) => {
    stopListening = onConnectionChange(() => {
      if (!isDisconnected()) return;
      // Another request failed, but this one is doing fine: that is the better proof
      if (Date.now() - lastBytes < stallMs) return noteConnection();
      reject(new TypeError('Network request failed: connection lost')); // first, or it ends as an AbortError
      controller.abort();
    });
  });
  const report: Progress = (value) => {
    if (isDone) return;
    lastBytes = Date.now();
    noteConnection();
    watch();
    onProgress?.(value);
  };

  watch();
  try {
    return await Promise.race([start(report, controller.signal), lost]);
  } finally {
    isDone = true;
    stopListening();
    clearTimeout(stallTimer);
  }
}
