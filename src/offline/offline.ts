import { Directory, File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { isDisconnected, saveListing } from '@/store/data';
import { isNetworkError } from '@/shared/network';
import { withoutTrailingSlash } from '@/shared/paths';
import {
  applyChanges,
  EMPTY_INDEX,
  foldersHolding,
  offlineChanges,
  type OfflineIndex,
  offlineKey,
  parseIndex,
  releaseCopies,
  copyFolderName,
} from './offlineIndex';
import type { Client, Drive, Entry, Progress } from '@/api/types';

/**
 * Files and folders kept on the phone with "Keep on this phone". Unlike the download cache, which
 * Android may clear any time, copies live in app storage until the user turns offline off.
 * One-way only: removing a copy never touches the server.
 */

const root = new Directory(Paths.document, 'offline');
const indexFile = new File(root, 'index.json');

let index: OfflineIndex = load();
const listeners = new Set<() => void>();

function load(): OfflineIndex {
  try {
    return indexFile.exists ? parseIndex(indexFile.textSync()) : EMPTY_INDEX;
  } catch {
    return EMPTY_INDEX; // A broken index loses the badges, not the server files
  }
}

function save(next: OfflineIndex) {
  index = next;
  listeners.forEach((l) => l());
  try {
    root.create({ intermediates: true, idempotent: true });
    indexFile.writeSync(JSON.stringify(index));
  } catch {}
}

function safe(s: string): string {
  return s.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'x';
}

/** The folder holding one file's copy; each version goes in its own subfolder. */
const folderFor = (key: string) => new Directory(root, copyFolderName(key));

// Folders in storage that no kept file owns (left behind by an older version, or a crash): deleted at start
try {
  const owned = new Set(Object.keys(index.copies).map(copyFolderName));
  if (root.exists)
    for (const item of root.list())
      if (item instanceof Directory && !owned.has(withoutTrailingSlash(item.name))) item.delete();
} catch {}

/** Whether a copy's file is in storage. The demo never writes real files, so there it always counts as there. */
const isStored = (client: Client, uri: string) => client.isDemo || new File(uri).exists;

function deleteCopy(key: string) {
  try {
    const folder = folderFor(key);
    if (folder.exists) folder.delete();
  } catch {}
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Everything kept offline, re-rendering when it changes. */
export function useOffline(): OfflineIndex {
  return useSyncExternalStore(subscribe, () => index);
}

let folderProgress: Readonly<Record<string, number>> = {};

/** Sets how far a folder's first download is, 0..1, or null once it ended. At most a redraw per percent. */
function showFolderProgress(key: string, value: number | null) {
  const { [key]: shown = null, ...others } = folderProgress;
  if (value === shown || (value !== null && shown !== null && Math.abs(value - shown) < 0.01)) return;
  folderProgress = value === null ? others : { ...others, [key]: value };
  listeners.forEach((l) => l());
}

/** How far the first download of each offline folder is, by offlineKey, also when it resumed by itself. */
export const getFolderProgress = () => folderProgress;

export function useFolderProgress() {
  return useSyncExternalStore(subscribe, getFolderProgress);
}

export type OfflineState = {
  /** The item is on the phone: a file with a copy, or a folder made offline (or inside one). */
  isKept: boolean;
  /** The user turned offline on for this item itself, so it can be turned off here. */
  isKeptDirectly: boolean;
  /** Set when an offline folder above it keeps it: that folder's name. */
  keptByFolder?: string;
  /** Everything is on the phone: the badge shows. A folder is on (switched on) before its files have arrived. */
  isComplete: boolean;
};

export function offlineState(index: OfflineIndex, client: Client, drive: Drive, entry: Entry): OfflineState {
  const key = offlineKey(client.server, drive.id, entry);
  const holders = foldersHolding(index, client.server, drive.id, entry.path).filter((k) => k !== key);
  const keptByFolder = holders.length ? index.folders[holders[0]].name : undefined;
  if (entry.isDir) {
    const own = index.folders[key];
    const synced = [own, ...holders.map((k) => index.folders[k])].some((f) => f?.syncedAt);
    return {
      isKept: !!own || !!keptByFolder,
      isKeptDirectly: !!own,
      keptByFolder,
      isComplete: (!!own || !!keptByFolder) && synced,
    };
  }
  const copy = index.copies[key];
  return { isKept: !!copy, isKeptDirectly: !!copy?.own, keptByFolder, isComplete: !!copy };
}

/** Whether anything in this folder, at any depth, is kept on the phone. */
export function hasOfflineInside(index: OfflineIndex, client: Client, drive: Drive, path: string): boolean {
  const prefix = path === '/' ? '/' : path + '/';
  return Object.values(index.copies).some(
    (c) => c.server === client.server && c.driveId === drive.id && c.path.startsWith(prefix),
  );
}

/** The local copy's URI if it is this version of the file and still there. */
export function offlineCopyUri(client: Client, drive: Drive, entry: Entry): string | null {
  const copy = index.copies[offlineKey(client.server, drive.id, entry)];
  return copy && copy.etag === entry.etag && new File(copy.uri).exists ? copy.uri : null;
}

const inFlight = new Map<string, Promise<void>>();

/**
 * Makes sure there is a copy of this version of the file, kept for `own` and/or `folder`.
 * Downloads only when needed; replaces an older copy only once the new one is complete.
 */
function keepFile(
  client: Client,
  drive: Drive,
  entry: Entry,
  own: boolean,
  folder: string | null,
  onProgress?: Progress,
): Promise<void> {
  const key = offlineKey(client.server, drive.id, entry);
  const owners = () => {
    const copy = index.copies[key];
    const folders = new Set(copy?.folders);
    if (folder && index.folders[folder]) folders.add(folder); // not if it was turned off meanwhile
    return { own: own || !!copy?.own, folders: [...folders] };
  };
  const existing = index.copies[key];
  if (existing && existing.etag === entry.etag && isStored(client, existing.uri)) {
    const next = { ...existing, path: entry.path, name: entry.name, ...owners() };
    // Re-syncing a big folder touches every copy in it; only write the index when something changed
    if (JSON.stringify(next) !== JSON.stringify(existing)) save({ ...index, copies: { ...index.copies, [key]: next } });
    onProgress?.(1);
    return Promise.resolve();
  }
  const running = inFlight.get(key);
  if (running) return running.then(() => keepFile(client, drive, entry, own, folder));

  const task = (async () => {
    const dir = folderFor(key);
    const version = new Directory(dir, safe(entry.etag));
    version.create({ intermediates: true, idempotent: true });
    const uri = await client.downloadTo(drive, entry, version.uri, onProgress);
    const keptBy = owners();
    if (!keptBy.own && !keptBy.folders.length) return deleteCopy(key); // turned off while it downloaded
    for (const old of dir.list()) if (old.uri !== version.uri) old.delete();
    save({
      ...index,
      copies: {
        ...index.copies,
        [key]: {
          server: client.server,
          driveId: drive.id,
          fileId: entry.fileId,
          path: entry.path,
          name: entry.name,
          mime: entry.mime,
          etag: entry.etag,
          size: entry.size,
          uri,
          savedAt: Date.now(),
          ...keptBy,
        },
      },
    });
  })().finally(() => inFlight.delete(key));
  inFlight.set(key, task);
  return task;
}

/** Keeps a file or folder on this phone: downloads it (a folder with everything in it). */
export async function keepOffline(client: Client, drive: Drive, entry: Entry, onProgress?: Progress): Promise<void> {
  if (!entry.isDir) return keepFile(client, drive, entry, true, null, onProgress);
  const key = offlineKey(client.server, drive.id, entry);
  save({
    ...index,
    folders: {
      ...index.folders,
      [key]: {
        server: client.server,
        drive,
        fileId: entry.fileId,
        path: entry.path,
        name: entry.name,
        size: entry.size,
        etags: {},
      },
    },
  });
  try {
    await syncFolder(client, key, onProgress);
  } catch (e) {
    // It stays turned on: the next listing that loads (or this, if the connection is back already) goes on
    syncedFor = null;
    if (!isDisconnected()) void syncAllOffline(client);
    throw e;
  }
}

/** Turns offline off for an item: deletes the copies only it kept. The server stays as it is. */
export function dropOffline(client: Client, drive: Drive, entry: Entry) {
  const key = offlineKey(client.server, drive.id, entry);
  let result;
  if (entry.isDir) {
    const { [key]: _, ...folders } = index.folders;
    const held = Object.keys(index.copies).filter((k) => index.copies[k].folders.includes(key));
    result = releaseCopies({ ...index, folders }, key, held);
  } else result = releaseCopies(index, null, [key]);
  for (const copy of result.orphans) deleteCopy(offlineKey(copy.server, copy.driveId, copy));
  save(result.index);
}

/** One run of syncFolder. */
type FolderSync = {
  client: Client;
  drive: Drive;
  folderKey: string;
  /** Etags of the subfolders, as of the last sync and as found by this one. */
  previousEtags: Record<string, string>;
  etags: Record<string, string>;
  /** Copies this folder still needs; the others it held are let go of at the end. */
  seenKeys: Set<string>;
  doneBytes: number;
  reportProgress: () => void;
};

/**
 * Brings an offline folder up to date: downloads new and changed files, drops copies of files that
 * are gone. Subfolders whose etag hasn't changed since the last sync aren't looked into again.
 * Until everything in it was on the phone once, it shows its progress.
 */
async function syncFolder(client: Client, folderKey: string, onProgress?: Progress): Promise<void> {
  const folder = index.folders[folderKey];
  if (!folder) return;
  const sync: FolderSync = {
    client,
    drive: folder.drive,
    folderKey,
    previousEtags: folder.etags,
    etags: {},
    seenKeys: new Set(),
    doneBytes: 0,
    reportProgress: () => {
      const progress = folder.size ? Math.min(1, sync.doneBytes / folder.size) : 0;
      onProgress?.(progress);
      if (!folder.syncedAt) showFolderProgress(folderKey, progress);
    },
  };
  try {
    await syncTree(sync, folder.path);
  } finally {
    showFolderProgress(folderKey, null);
  }

  const current = index.folders[folderKey];
  if (!current) return; // turned off meanwhile
  const stale = Object.keys(index.copies).filter(
    (key) => index.copies[key].folders.includes(folderKey) && !sync.seenKeys.has(key),
  );
  const folders = { ...index.folders, [folderKey]: { ...current, etags: sync.etags, syncedAt: Date.now() } };
  const result = releaseCopies({ ...index, folders }, folderKey, stale);
  for (const copy of result.orphans) deleteCopy(offlineKey(copy.server, copy.driveId, copy));
  save(result.index);
}

/** Syncs one folder in the offline folder, and the changed ones in it. */
async function syncTree(sync: FolderSync, path: string): Promise<void> {
  const entries = await sync.client.list(sync.drive, path);
  saveListing(sync.client, sync.drive, path, entries); // so the folder can be browsed offline
  for (const entry of entries) {
    if (!index.folders[sync.folderKey]) return; // turned off meanwhile
    if (!entry.isDir) {
      await syncFile(sync, entry);
      continue;
    }
    sync.etags[entry.path] = entry.etag;
    if (sync.previousEtags[entry.path] === entry.etag) keepAsIs(sync, entry);
    else await syncTree(sync, entry.path);
  }
}

async function syncFile(sync: FolderSync, entry: Entry): Promise<void> {
  sync.seenKeys.add(offlineKey(sync.client.server, sync.drive.id, entry));
  const before = sync.doneBytes;
  await keepFile(sync.client, sync.drive, entry, false, sync.folderKey, (progress) => {
    sync.doneBytes = before + progress * entry.size;
    sync.reportProgress();
  });
  sync.doneBytes = before + entry.size;
}

/** A subfolder that hasn't changed since the last sync: everything kept under it stays as it is. */
function keepAsIs(sync: FolderSync, subfolder: Entry) {
  const isUnder = (path: string) => path.startsWith(subfolder.path + '/');
  for (const [key, copy] of Object.entries(index.copies)) {
    if (copy.folders.includes(sync.folderKey) && isUnder(copy.path)) sync.seenKeys.add(key);
  }
  for (const [path, etag] of Object.entries(sync.previousEtags)) {
    if (isUnder(path)) sync.etags[path] = etag;
  }
  sync.doneBytes += subfolder.size;
  sync.reportProgress();
}

/**
 * Brings what a fresh listing of `path` shows up to date: new versions, and new files in offline
 * folders, are downloaded in the background; renames and moves are noted; files gone from the
 * folder lose their copy. Download failures are left for the next listing to retry.
 */
export function syncOffline(client: Client, drive: Drive, path: string, entries: Entry[]) {
  const changes = offlineChanges(index, client.server, drive.id, path, entries);
  if (changes.moved.length || changes.gone.length || changes.movedFolders.length) {
    changes.gone.forEach(deleteCopy);
    save(applyChanges(index, changes));
  }
  const holdingFolders = foldersHolding(index, client.server, drive.id, path);
  const toDownload = new Set([...changes.toDownload, ...entries.filter((e) => isCopyMissing(client, drive, e))]);
  for (const entry of toDownload) {
    const own = !!index.copies[offlineKey(client.server, drive.id, entry)]?.own;
    for (const folder of holdingFolders.length ? holdingFolders : [null])
      keepFile(client, drive, entry, own, folder).catch((e) => {
        if (isNetworkError(e)) syncedFor = null; // so the next listing tries again
      });
  }
}

/** Whether this version of a file should be on the phone, but its copy is gone from storage. */
function isCopyMissing(client: Client, drive: Drive, entry: Entry): boolean {
  if (entry.isDir) return false;
  const copy = index.copies[offlineKey(client.server, drive.id, entry)];
  return !!copy && copy.etag === entry.etag && !isStored(client, copy.uri);
}

let syncedFor: Client | null = null;
let syncing = false;

/**
 * Once per sign-in: brings every offline folder up to date, and checks that files kept on their own
 * are still there by listing the folders they're in. Runs in the background. If anything failed (no
 * connection, say), it runs again the next time it's called: on the next listing that loads.
 */
export async function syncAllOffline(client: Client) {
  if (syncedFor === client || syncing) return;
  syncing = true;
  let failed = false;
  try {
    for (const [key, folder] of Object.entries(index.folders)) {
      if (folder.server === client.server)
        await syncFolder(client, key).catch(() => {
          failed = true;
        });
    }
    await checkOwnCopies(client).catch(() => {
      failed = true;
    });
    if (!failed) syncedFor = client;
  } finally {
    syncing = false;
  }
}

async function checkOwnCopies(client: Client) {
  const own = Object.values(index.copies).filter((c) => c.server === client.server && c.own && !c.folders.length);
  if (!own.length) return;
  const drives = await client.drives();
  const parents = new Map<string, { driveId: string; path: string }>();
  for (const c of own) {
    const path = c.path.slice(0, c.path.lastIndexOf('/')) || '/';
    parents.set(`${c.driveId}|${path}`, { driveId: c.driveId, path });
  }
  for (const { driveId, path } of parents.values()) {
    const drive = drives.find((d) => d.id === driveId);
    if (!drive) continue;
    syncOffline(client, drive, path, await client.list(drive, path));
  }
}

/** Deletes every copy kept offline, on signing out: the next account on this phone must not see them. */
export function clearOffline() {
  try {
    if (root.exists) root.delete();
  } catch {}
  index = EMPTY_INDEX;
  folderProgress = {};
  syncedFor = null;
  listeners.forEach((l) => l());
}
