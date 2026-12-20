import { useCallback, useEffect, useEffectEvent, useSyncExternalStore } from 'react';

import { hasData, loadData, saveData } from './saved';
import { isNetworkError } from './savedFormat';
import type { Client, Drive, Entry } from './types';

/**
 * Tiny stale-while-revalidate store for drives and folder listings: going back to a
 * folder shows it instantly while it refreshes in the background. Drives and listings are also
 * saved on the phone: they show at once after a restart, and without a connection.
 */

type Snapshot = {
  data?: unknown;
  error: string | null;
  busy: boolean;
  pulled: boolean;
  /** The last load failed for lack of a connection; `data` is what was saved before. */
  offline: boolean;
};

const EMPTY: Snapshot = { error: null, busy: false, pulled: false, offline: false };
const snapshots = new Map<string, Snapshot>();
const subscribers = new Map<string, Set<() => void>>();
const loaders = new Map<string, () => Promise<unknown>>();
const sequence = new Map<string, number>();
/** Keys whose data is saved on the phone. */
const persistent = new Set<string>();

function patch(key: string, p: Partial<Snapshot>) {
  snapshots.set(key, { ...(snapshots.get(key) ?? EMPTY), ...p });
  subscribers.get(key)?.forEach((fn) => fn());
}

function fetchKey(key: string, pulled: boolean) {
  const load = loaders.get(key);
  if (!load) return;
  const id = (sequence.get(key) ?? 0) + 1;
  sequence.set(key, id);
  patch(key, { busy: true, pulled });
  load().then(
    (data) => {
      if (sequence.get(key) !== id) return;
      if (persistent.has(key)) saveData(key, data);
      patch(key, { data, error: null, busy: false, pulled: false, offline: false });
    },
    (e) => {
      if (sequence.get(key) !== id) return;
      // Offline with something to show: keep showing it, and say so
      if (isNetworkError(e) && snapshots.get(key)?.data !== undefined) patch(key, { busy: false, pulled: false, offline: true });
      else patch(key, { error: isNetworkError(e) ? `You're offline, and this wasn't saved on the phone` : errorMessage(e), busy: false, pulled: false, offline: isNetworkError(e) });
    },
  );
}

const drivesKey = (client: Client) => `drives|${client.server}`;
const trashKey = (client: Client, driveId: string) => `trash|${client.server}|${driveId}`;
const listKey = (client: Client, driveId: string, path: string) => `list|${client.server}|${driveId}|${path}`;

/** Reload a folder on any screen that shows it (after upload, rename, delete, ...). */
export function notifyChanged(client: Client, drive: Drive, path: string) {
  const key = listKey(client, drive.id, path);
  if (subscribers.get(key)?.size) fetchKey(key, false);
  else snapshots.delete(key);
}

/** Reloads everything on screen, e.g. when the connection comes back. */
export function reloadAll() {
  for (const [key, set] of subscribers) if (set.size) fetchKey(key, false);
}

/** Saves a listing fetched outside a screen (syncing an offline folder), so it can be browsed offline. */
export function rememberListing(client: Client, drive: Drive, path: string, entries: Entry[]) {
  const key = listKey(client, drive.id, path);
  saveData(key, entries);
  if (snapshots.has(key)) patch(key, { data: entries });
}

/** Whether this folder can be shown without a connection. */
export function hasSavedListing(client: Client, drive: Drive, path: string): boolean {
  const key = listKey(client, drive.id, path);
  return snapshots.get(key)?.data !== undefined || hasData(key);
}

export function cachedDrives(client: Client): Drive[] | undefined {
  return snapshots.get(drivesKey(client))?.data as Drive[] | undefined;
}

export function clearCaches() {
  snapshots.clear();
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export type Loadable<T> = {
  data: T | undefined;
  error: string | null;
  /** True while there is nothing to show yet (first load). */
  loading: boolean;
  /** True while a pull-to-refresh is running. */
  refreshing: boolean;
  refresh: () => void;
  /** Reloads without the pull-to-refresh spinner. */
  reload: () => void;
  /** No connection: `data` is what was saved on the phone. */
  offline: boolean;
};

function useLoadable<T>(key: string | null, load: () => Promise<T>, persist = false): Loadable<T> {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!key) return () => {};
      let set = subscribers.get(key);
      if (!set) subscribers.set(key, (set = new Set()));
      set.add(onChange);
      return () => {
        set.delete(onChange);
      };
    },
    [key],
  );
  const snap = useSyncExternalStore(subscribe, () => (key ? (snapshots.get(key) ?? EMPTY) : EMPTY));

  const start = useEffectEvent((k: string) => {
    loaders.set(k, load);
    if (persist) {
      persistent.add(k);
      // First visit since the app started: show what was saved while the server answers
      if (snapshots.get(k)?.data === undefined) {
        const saved = loadData<T>(k);
        if (saved !== undefined) patch(k, { data: saved });
      }
    }
    fetchKey(k, false);
  });
  useEffect(() => {
    if (key) start(key);
  }, [key]);

  const refresh = useCallback(() => {
    if (key) fetchKey(key, true);
  }, [key]);
  const reload = useCallback(() => {
    if (key) fetchKey(key, false);
  }, [key]);

  return {
    data: snap.data as T | undefined,
    error: snap.error,
    loading: snap.data === undefined && !snap.error,
    refreshing: snap.pulled,
    refresh,
    reload,
    offline: snap.offline,
  };
}

export function useDrives(client: Client) {
  return useLoadable(drivesKey(client), () => client.drives(), true);
}

export function useListing(client: Client, drive: Drive | undefined, path: string) {
  return useLoadable(drive ? listKey(client, drive.id, path) : null, () => client.list(drive!, path), true);
}

export function useTrash(client: Client, drive: Drive) {
  return useLoadable(trashKey(client, drive.id), () => client.trash(drive));
}
