import { Directory, File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { saveListing } from '@/store/data';
import { download } from '@/store/download';
import { parentPath, withoutTrailingSlash } from '@/shared/paths';
import {
  applyChanges,
  EMPTY_INDEX,
  foldersHolding,
  offlineChanges,
  type OfflineCopy,
  type OfflineFolder,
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
 *
 * What the user wants is saved first, then the copies follow: whatever interrupts a download, the
 * next sync goes on with it. When to sync is up to offlineSync.ts.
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

/** The first download of an item: how far it is, 0..1, and whether it is running or waiting to go on. */
export type FirstDownload = { progress: number; isRunning: boolean };

let firstDownloads: Readonly<Record<string, FirstDownload>> = {};

/** Notes how a first download is doing, or null once it is done. At most a redraw per percent. */
function showDownload(key: string, change: Partial<FirstDownload> | null) {
  const { [key]: shown, ...others } = firstDownloads;
  if (!change) {
    if (!shown) return;
    firstDownloads = others;
  } else {
    const next = { ...(shown ?? { progress: 0, isRunning: true }), ...change };
    const isSame = shown?.isRunning === next.isRunning && Math.abs(shown.progress - next.progress) < 0.01;
    if (isSame) return;
    firstDownloads = { ...others, [key]: next };
  }
  listeners.forEach((l) => l());
}

/** The first downloads that aren't done yet, by offlineKey. */
export const getFirstDownloads = () => firstDownloads;

export function useFirstDownloads() {
  return useSyncExternalStore(subscribe, getFirstDownloads);
}

/** Whether an item was asked for, but isn't completely on the phone yet. */
export function isUnfinished(key: string): boolean {
  const folder = index.folders[key];
  return !!index.pending[key] || (!!folder && !folder.syncedAt);
}

export type OfflineState = {
  /** The item is kept: a file with a copy or one still to come, or a folder made offline (or inside one). */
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
  const pending = !!index.pending[key];
  return { isKept: !!copy || pending, isKeptDirectly: !!copy?.own || pending, keptByFolder, isComplete: !!copy };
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
 * Makes sure there is a copy of this version of the file, for whoever wants it: the user, and/or
 * `folder`. Downloads only when needed; replaces an older copy only once the new one is complete.
 */
function keepFile(
  client: Client,
  drive: Drive,
  entry: Entry,
  folder: string | null,
  onProgress?: Progress,
): Promise<void> {
  const key = offlineKey(client.server, drive.id, entry);
  const owners = () => {
    const copy = index.copies[key];
    const folders = new Set(copy?.folders);
    if (folder && index.folders[folder]) folders.add(folder); // not if it was turned off meanwhile
    return { own: !!index.pending[key] || !!copy?.own, folders: [...folders] };
  };
  const existing = index.copies[key];
  if (existing && existing.etag === entry.etag && isStored(client, existing.uri)) {
    saveCopy(key, { ...existing, path: entry.path, name: entry.name, ...owners() });
    onProgress?.(1);
    return Promise.resolve();
  }
  const running = inFlight.get(key);
  if (running) return running.then(() => keepFile(client, drive, entry, folder, onProgress));

  if (index.pending[key]) showDownload(key, { isRunning: true });
  const task = (async () => {
    const dir = folderFor(key);
    const version = new Directory(dir, safe(entry.etag));
    version.create({ intermediates: true, idempotent: true });
    const showProgress = (value: number) => {
      if (index.pending[key]) showDownload(key, { progress: value });
      onProgress?.(value);
    };
    const uri = await download(client, showProgress, (report, signal) =>
      client.downloadTo(drive, entry, version.uri, report, signal),
    );
    const keptBy = owners();
    if (!keptBy.own && !keptBy.folders.length) return deleteCopy(key); // turned off while it downloaded
    for (const old of dir.list()) if (old.uri !== version.uri) old.delete();
    const { fileId, path, name, mime, etag, size } = entry;
    const about = { server: client.server, driveId: drive.id, fileId, path, name, mime, etag, size };
    saveCopy(key, { ...about, uri, savedAt: Date.now(), ...keptBy });
  })().finally(() => {
    inFlight.delete(key);
    if (index.pending[key]) showDownload(key, { isRunning: false });
  });
  inFlight.set(key, task);
  return task;
}

/** Notes that a copy is on the phone, which settles a pending request for it. */
function saveCopy(key: string, copy: OfflineCopy) {
  showDownload(key, null);
  const { [key]: wasPending, ...pending } = index.pending;
  // Re-syncing a big folder touches every copy in it; only write the index when something changed
  if (!wasPending && JSON.stringify(copy) === JSON.stringify(index.copies[key])) return;
  save({ ...index, pending, copies: { ...index.copies, [key]: copy } });
}

/**
 * Keeps a file or folder on this phone: notes that it is wanted, then downloads it (a folder with
 * everything in it). If that fails it stays wanted, and the next syncAll goes on with it.
 */
export async function keepOffline(client: Client, drive: Drive, entry: Entry): Promise<void> {
  const key = offlineKey(client.server, drive.id, entry);
  const { fileId, path, name, size } = entry;
  const item = { server: client.server, fileId, path, name };
  if (entry.isDir) {
    const folder = { ...item, drive, size, addedAt: Date.now(), etags: {} };
    save({ ...index, folders: { ...index.folders, [key]: folder } });
    return syncFolder(client, key);
  }
  save({ ...index, pending: { ...index.pending, [key]: { ...item, driveId: drive.id } } });
  return keepFile(client, drive, entry, null);
}

/** Turns offline off for an item: deletes the copies only it kept. The server stays as it is. */
export function dropOffline(client: Client, drive: Drive, entry: Entry) {
  const key = offlineKey(client.server, drive.id, entry);
  const { [key]: folder, ...folders } = index.folders;
  const { [key]: _, ...pending } = index.pending;
  const held = Object.keys(index.copies).filter((k) => index.copies[k].folders.includes(key));
  const result = folder
    ? releaseCopies({ ...index, folders, pending }, key, held)
    : releaseCopies({ ...index, pending }, null, [key]);
  for (const copy of result.orphans) deleteCopy(offlineKey(copy.server, copy.driveId, copy));
  showDownload(key, null);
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
  /** False once the folder was turned off, even if it was turned on again since: that is another run. */
  isWanted: () => boolean;
};

/** Runs of syncFolder under way: asked for the same folder again, they are shared. */
const folderSyncs = new Map<string, Promise<void>>();

/**
 * Brings an offline folder up to date: downloads new and changed files, drops copies of files that
 * are gone. Subfolders whose etag hasn't changed since the last sync aren't looked into again.
 * Until everything in it was on the phone once, it shows its progress.
 */
function syncFolder(client: Client, folderKey: string): Promise<void> {
  const folder = index.folders[folderKey];
  if (!folder) return Promise.resolve();
  const runKey = `${folderKey}|${folder.addedAt}`;
  const running = folderSyncs.get(runKey);
  if (running) return running;
  const run = runFolderSync(client, folderKey, folder).finally(() => folderSyncs.delete(runKey));
  folderSyncs.set(runKey, run);
  return run;
}

async function runFolderSync(client: Client, folderKey: string, folder: OfflineFolder): Promise<void> {
  const sync: FolderSync = {
    client,
    drive: folder.drive,
    folderKey,
    previousEtags: folder.etags,
    etags: {},
    seenKeys: new Set(),
    doneBytes: 0,
    reportProgress: () => {
      if (folder.syncedAt || !sync.isWanted()) return;
      showDownload(folderKey, { progress: folder.size ? Math.min(1, sync.doneBytes / folder.size) : 0 });
    },
    isWanted: () => !!index.folders[folderKey] && index.folders[folderKey].addedAt === folder.addedAt,
  };
  if (!folder.syncedAt) showDownload(folderKey, { isRunning: true });
  try {
    await syncTree(sync, folder.path);
  } catch (e) {
    if (!folder.syncedAt && sync.isWanted()) showDownload(folderKey, { isRunning: false });
    throw e;
  }
  if (!sync.isWanted()) return;

  const current = index.folders[folderKey];
  const stale = Object.keys(index.copies).filter(
    (key) => index.copies[key].folders.includes(folderKey) && !sync.seenKeys.has(key),
  );
  const folders = { ...index.folders, [folderKey]: { ...current, etags: sync.etags, syncedAt: Date.now() } };
  const result = releaseCopies({ ...index, folders }, folderKey, stale);
  for (const copy of result.orphans) deleteCopy(offlineKey(copy.server, copy.driveId, copy));
  showDownload(folderKey, null);
  save(result.index);
}

/** Syncs one folder in the offline folder, and the changed ones in it. */
async function syncTree(sync: FolderSync, path: string): Promise<void> {
  const entries = await sync.client.list(sync.drive, path);
  saveListing(sync.client, sync.drive, path, entries); // so the folder can be browsed offline
  for (const entry of entries) {
    if (!sync.isWanted()) return;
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
  await keepFile(sync.client, sync.drive, entry, sync.folderKey, (progress) => {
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

/** Something that couldn't be brought up to date. Without a key it isn't about one kept item. */
export type SyncFailure = { error: unknown; key?: string; name?: string };

/**
 * Brings what a fresh listing of `path` shows up to date: renames and moves are noted, files gone
 * from the folder lose their copy, and new versions, new files in offline folders and files still
 * wanted are downloaded. Resolves once those are done, with what failed.
 */
export async function syncListing(
  client: Client,
  drive: Drive,
  path: string,
  entries: Entry[],
): Promise<SyncFailure[]> {
  const changes = offlineChanges(index, client.server, drive.id, path, entries);
  if (changes.moved.length || changes.gone.length || changes.movedFolders.length) {
    changes.gone.forEach(deleteCopy);
    save(applyChanges(index, changes));
  }
  const holdingFolders = foldersHolding(index, client.server, drive.id, path);
  const toDownload = new Set([...changes.toDownload, ...entries.filter((e) => isCopyMissing(client, drive, e))]);
  const failures: SyncFailure[] = [];
  const downloads = [...toDownload].flatMap((entry) =>
    (holdingFolders.length ? holdingFolders : [null]).map((folder) =>
      keepFile(client, drive, entry, folder).catch((error) => {
        failures.push({ error, key: offlineKey(client.server, drive.id, entry), name: entry.name });
      }),
    ),
  );
  await Promise.all(downloads);
  return failures;
}

/** Whether this version of a file should be on the phone, but its copy is gone from storage. */
function isCopyMissing(client: Client, drive: Drive, entry: Entry): boolean {
  if (entry.isDir) return false;
  const copy = index.copies[offlineKey(client.server, drive.id, entry)];
  return !!copy && copy.etag === entry.etag && !isStored(client, copy.uri);
}

/** Brings everything kept on this server up to date, one item after the other. Resolves with what failed. */
export async function syncAll(client: Client): Promise<SyncFailure[]> {
  const failures: SyncFailure[] = [];
  for (const [key, folder] of Object.entries(index.folders)) {
    if (folder.server !== client.server) continue;
    await syncFolder(client, key).catch((error) => failures.push({ error, key, name: folder.name }));
  }
  try {
    failures.push(...(await syncSingleFiles(client)));
  } catch (error) {
    failures.push({ error });
  }
  return failures;
}

/** Files kept or wanted on their own: checked by listing the folders they're in. */
async function syncSingleFiles(client: Client): Promise<SyncFailure[]> {
  const files = [
    ...Object.values(index.copies).filter((c) => c.own && !c.folders.length),
    ...Object.values(index.pending),
  ].filter((file) => file.server === client.server);
  if (!files.length) return [];
  const drives = await client.drives();
  const parents = new Map(
    files.map(({ driveId, path }) => [`${driveId}|${parentPath(path)}`, { driveId, path: parentPath(path) }]),
  );
  const failures: SyncFailure[] = [];
  for (const { driveId, path } of parents.values()) {
    const drive = drives.find((d) => d.id === driveId);
    if (drive) failures.push(...(await syncListing(client, drive, path, await client.list(drive, path))));
  }
  return failures;
}

/** Deletes every copy kept offline, on signing out: the next account on this phone must not see them. */
export function clearOffline() {
  try {
    if (root.exists) root.delete();
  } catch {}
  index = EMPTY_INDEX;
  firstDownloads = {};
  listeners.forEach((l) => l());
}
