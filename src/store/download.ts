import { checkConnection, isDisconnected, onConnectionChange } from './data';
import type { Client, Progress } from '@/api/types';

/** Without new bytes for this long, ask the server for a sign of life. */
const STALL_MS = 3_000;

/**
 * Runs a download as part of the app's connection state. On a dead connection a download just
 * hangs, and Android can't tell (see connection.ts), so silence makes it check: a slow server
 * answers that and the download goes on; without an answer the whole app is disconnected, and
 * every download stops at once with a network error.
 */
export async function download<T>(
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
  const lost = new Promise<never>((_, reject) => {
    stopListening = onConnectionChange(() => {
      if (!isDisconnected()) return;
      reject(new TypeError('Network request failed: connection lost')); // first, or it ends as an AbortError
      controller.abort();
    });
  });
  const report: Progress = (value) => {
    if (isDone) return;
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
