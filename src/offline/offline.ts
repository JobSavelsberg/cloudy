import { Directory, File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { saveListing } from '@/store/data';
import {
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

/** The folder holdingFolders one file's copy; each version goes in its own subfolder. */
const folderFor = (key: string) => new Directory(root, copyFolderName(key));

// Folders in storage that no kept file owns (left behind by an older version, or a crash): deleted at start
try {
  const owned = new Set(Object.keys(index.copies).map(copyFolderName));
  if (root.exists)
    for (const item of root.list())
      if (item instanceof Directory && !owned.has(item.name.replace(/\/+$/, ''))) item.delete();
} catch {}

/** Whether a copy's file is in storage. The demo never writes real files, so there it always counts as there. */
const isStored = (client: Client, uri: string) => client.isDemo || new File(uri).exists;

function deleteCopy(key: string) {
  try {
    const folder = folderFor(key);
    if (folder.exists) folder.delete();
  } catch {}
}

/** Everything kept offline, re-rendering when it changes. */
export function useOffline(): OfflineIndex {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => index,
  );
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
    return { own: own || !!copy?.own, folders: [...new Set([...(copy?.folders ?? []), ...(folder ? [folder] : [])])] };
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
          ...owners(),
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
      [key]: { server: client.server, drive, fileId: entry.fileId, path: entry.path, name: entry.name, etags: {} },
    },
  });
  await syncFolder(client, key, entry.size, onProgress);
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

/**
 * Brings an offline folder up to date: downloads new and changed files, drops copies of files that
 * are gone. Subfolders whose etag hasn't changed since the last sync aren't looked into again.
 * `total` (bytes, if known) turns per-file progress into progress for the whole folder.
 */
async function syncFolder(client: Client, folderKey: string, total = 0, onProgress?: Progress): Promise<void> {
  const folder = index.folders[folderKey];
  if (!folder) return;
  const { drive } = folder;
  const etags: Record<string, string> = {};
  const seenKeys = new Set<string>();
  let doneBytes = 0;
  const reportProgress = () => onProgress?.(total ? Math.min(1, doneBytes / total) : 0);

  const syncTree = async (path: string) => {
    const entries = await client.list(drive, path);
    saveListing(client, drive, path, entries); // so the folder can be browsed offline
    for (const entry of entries) {
      if (!index.folders[folderKey]) return; // turned off meanwhile
      if (entry.isDir) {
        etags[entry.path] = entry.etag;
        if (folder.etags[entry.path] === entry.etag) {
          // Unchanged since the last sync: everything kept under it stays as it is
          const under = (p: string) => p.startsWith(entry.path + '/');
          for (const [k, c] of Object.entries(index.copies))
            if (c.folders.includes(folderKey) && under(c.path)) seenKeys.add(k);
          for (const [p, e] of Object.entries(folder.etags)) if (under(p)) etags[p] = e;
          doneBytes += entry.size;
          reportProgress();
        } else await syncTree(entry.path);
      } else {
        seenKeys.add(offlineKey(client.server, drive.id, entry));
        const before = doneBytes;
        await keepFile(client, drive, entry, false, folderKey, (p) => {
          doneBytes = before + p * entry.size;
          reportProgress();
        });
        doneBytes = before + entry.size;
      }
    }
  };
  await syncTree(folder.path);

  const current = index.folders[folderKey];
  if (!current) return;
  const stale = Object.keys(index.copies).filter(
    (k) => index.copies[k].folders.includes(folderKey) && !seenKeys.has(k),
  );
  const result = releaseCopies(
    { ...index, folders: { ...index.folders, [folderKey]: { ...current, etags, syncedAt: Date.now() } } },
    folderKey,
    stale,
  );
  for (const copy of result.orphans) deleteCopy(offlineKey(copy.server, copy.driveId, copy));
  save(result.index);
}

/**
 * Brings what a fresh listing of `path` shows up to date: new versions, and new files in offline
 * folders, are downloaded in the background; renames and moves are noted; files gone from the
 * folder lose their copy. Download failures are left for the next listing to retry.
 */
export function syncOffline(client: Client, drive: Drive, path: string, entries: Entry[]) {
  const { toDownload, moved, gone, movedFolders } = offlineChanges(index, client.server, drive.id, path, entries);
  if (moved.length || gone.length || movedFolders.length) {
    const next: OfflineIndex = { copies: { ...index.copies }, folders: { ...index.folders } };
    for (const { key, entry } of moved) next.copies[key] = { ...next.copies[key], path: entry.path, name: entry.name };
    for (const { key, entry } of movedFolders) {
      const old = next.folders[key].path;
      // Everything inside moved along; the next sync looks at all of it again
      next.folders[key] = { ...next.folders[key], path: entry.path, name: entry.name, etags: {} };
      for (const [k, c] of Object.entries(next.copies)) {
        if (c.server === client.server && c.driveId === drive.id && c.path.startsWith(old + '/'))
          next.copies[k] = { ...c, path: entry.path + c.path.slice(old.length) };
      }
    }
    for (const key of gone) {
      delete next.copies[key];
      deleteCopy(key);
    }
    save(next);
  }
  // Same version, but the copy is gone from storage: fetch it again
  for (const entry of entries) {
    const copy = entry.isDir ? undefined : index.copies[offlineKey(client.server, drive.id, entry)];
    if (copy && copy.etag === entry.etag && !isStored(client, copy.uri) && !toDownload.includes(entry))
      toDownload.push(entry);
  }
  const holdingFolders = foldersHolding(index, client.server, drive.id, path);
  for (const entry of toDownload) {
    const own = !!index.copies[offlineKey(client.server, drive.id, entry)]?.own;
    for (const folder of holdingFolders.length ? holdingFolders : [null])
      keepFile(client, drive, entry, own, folder).catch(() => {});
  }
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
  syncedFor = null;
  listeners.forEach((l) => l());
}
