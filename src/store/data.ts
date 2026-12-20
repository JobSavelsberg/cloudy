import { focusManager, QueryClient, QueryClientProvider, type QueryFilters, useQuery } from '@tanstack/react-query';
import { createElement, type ReactNode, useCallback, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { createConnection } from './connection';
import { hasData, loadData, saveData } from './saved';
import { isNetworkError } from '@/shared/network';
import type { Client, Drive, Entry } from '@/api/types';

/**
 * Spaces, folder listings and trash bins from the server, cached with TanStack Query: going back
 * to a folder shows it at once while it refreshes. Spaces and listings are also saved on the
 * phone, one small file each (store/saved.ts): they show at once after a restart, and without a
 * connection.
 */

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Our own connection state decides what is offline (see connection.ts): fetch regardless,
      // and don't retry a failed load, so going offline shows at once.
      networkMode: 'always',
      retry: false,
      // Shown again within a few seconds (back and forth between folders): no reload
      staleTime: 5_000,
      gcTime: 30 * 60_000,
    },
  },
});

/**
 * Loads again, first dropping loads that may be stuck on a dead connection: refetch on its own
 * only drops them for queries that already have data, and never on reconnect.
 */
async function restart(filters: QueryFilters) {
  await queryClient.cancelQueries(filters);
  await queryClient.refetchQueries(filters);
}

/** Loads the last thing put on screen again, to find out whether the server answers. */
function probe() {
  const last = queryClient.getQueryCache().findAll({ type: 'active' }).at(-1);
  if (last) restart({ queryKey: last.queryKey, exact: true });
}

const connection = createConnection(probe);

// Back online: reload what is on screen, apart from what just answered. (Not TanStack's
// onlineManager: it reloads nothing with networkMode 'always', and waits behind stuck loads.)
connection.subscribe(() => {
  if (!connection.offline) restart({ type: 'active', stale: true });
});
// Back to the app: reload what is on screen (and so find out whether the server answers)
focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener('change', (state) => handleFocus(state === 'active'));
  return () => sub.remove();
});

export function DataProvider({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client: queryClient }, children);
}

/** No connection to the server: screens show what was saved on the phone. */
export function useNoConnection(): boolean {
  return useSyncExternalStore(connection.subscribe, () => connection.offline);
}

type Key = readonly string[];
const drivesKey = (client: Client): Key => ['drives', client.server];
const trashKey = (client: Client, driveId: string): Key => ['trash', client.server, driveId];
const listKey = (client: Client, driveId: string, path: string): Key => ['list', client.server, driveId, path];
/** The name a key is saved under on the phone (the same as before TanStack Query). */
const savedKey = (key: Key) => key.join('|');

/** Runs a load, telling the connection state how it went. */
async function tracked<T>(load: () => Promise<T>): Promise<T> {
  const n = connection.begin();
  try {
    const data = await load();
    connection.answered(n);
    return data;
  } catch (e) {
    if (isNetworkError(e)) connection.failed(n);
    throw e;
  }
}

/** Reload a folder on any screen that shows it (after upload, rename, delete, ...). */
export function notifyChanged(client: Client, drive: Drive, path: string) {
  queryClient.invalidateQueries({ queryKey: listKey(client, drive.id, path), exact: true });
}

/** Reloads everything on screen. */
export function reloadAll() {
  queryClient.refetchQueries({ type: 'active' });
}

/** Saves a listing fetched outside a screen (syncing an offline folder), so it can be browsed offline. */
export function rememberListing(client: Client, drive: Drive, path: string, entries: Entry[]) {
  const key = listKey(client, drive.id, path);
  saveData(savedKey(key), entries);
  if (queryClient.getQueryData(key) !== undefined) queryClient.setQueryData(key, entries);
}

/** Whether this folder can be shown without a connection. */
export function hasSavedListing(client: Client, drive: Drive, path: string): boolean {
  const key = listKey(client, drive.id, path);
  return queryClient.getQueryData(key) !== undefined || hasData(savedKey(key));
}

export function cachedDrives(client: Client): Drive[] | undefined {
  return queryClient.getQueryData(drivesKey(client));
}

export function clearCaches() {
  queryClient.clear();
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

function useLoadable<T>(key: Key | null, load: () => Promise<T>, persist = false): Loadable<T> {
  const query = useQuery({
    queryKey: key ?? ['none'],
    enabled: key !== null,
    queryFn: async () => {
      const data = await tracked(load);
      if (persist && key) saveData(savedKey(key), data);
      return data;
    },
    // First visit since the app started: show what was saved while the server answers
    initialData: persist && key ? () => loadData<T>(savedKey(key)) : undefined,
    initialDataUpdatedAt: 0,
  });
  const { refetch } = query;
  const [pulled, setPulled] = useState(false);

  const refresh = useCallback(() => {
    setPulled(true);
    refetch().finally(() => setPulled(false));
  }, [refetch]);
  const reload = useCallback(() => {
    refetch();
  }, [refetch]);

  const network = query.error !== null && isNetworkError(query.error);
  return {
    data: query.data,
    // Offline with something to show: keep showing it (the banner says why)
    error:
      query.error === null || (network && query.data !== undefined)
        ? null
        : network
          ? `You're offline, and this wasn't saved on the phone`
          : errorMessage(query.error),
    loading: query.data === undefined && query.error === null,
    refreshing: pulled,
    refresh,
    reload,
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
