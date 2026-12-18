import { useCallback, useEffect, useEffectEvent, useSyncExternalStore } from 'react';

import type { Client, Drive } from './types';

/**
 * Tiny stale-while-revalidate store for drives and folder listings: going back to a
 * folder shows it instantly while it refreshes in the background.
 */

type Snapshot = {
  data?: unknown;
  error: string | null;
  busy: boolean;
  pulled: boolean;
};

const EMPTY: Snapshot = { error: null, busy: false, pulled: false };
const snapshots = new Map<string, Snapshot>();
const subscribers = new Map<string, Set<() => void>>();
const loaders = new Map<string, () => Promise<unknown>>();
const sequence = new Map<string, number>();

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
    (data) => sequence.get(key) === id && patch(key, { data, error: null, busy: false, pulled: false }),
    (e) => sequence.get(key) === id && patch(key, { error: errorMessage(e), busy: false, pulled: false }),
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
};

function useLoadable<T>(key: string | null, load: () => Promise<T>): Loadable<T> {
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
  };
}

export function useDrives(client: Client) {
  return useLoadable(drivesKey(client), () => client.drives());
}

export function useListing(client: Client, drive: Drive | undefined, path: string) {
  return useLoadable(drive ? listKey(client, drive.id, path) : null, () => client.list(drive!, path));
}

export function useTrash(client: Client, drive: Drive) {
  return useLoadable(trashKey(client, drive.id), () => client.trash(drive));
}
