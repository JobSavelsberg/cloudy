import { Directory, File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';

import { offlineChanges, type OfflineIndex, offlineKey, type OfflineRecord, storageName } from './offlineIndex';
import type { Client, Drive, Entry, Progress } from './types';

/**
 * Files kept on the phone with "Keep on this phone". Unlike the download cache, which Android may
 * clear any time, copies live in app storage until the user turns offline off. One-way only:
 * removing a copy never touches the server.
 */

const root = new Directory(Paths.document, 'offline');
const indexFile = new File(root, 'index.json');

let index: OfflineIndex = load();
const listeners = new Set<() => void>();

function load(): OfflineIndex {
  try {
    return indexFile.exists ? (JSON.parse(indexFile.textSync()) as OfflineIndex) : {};
  } catch {
    return {}; // A broken index loses the badges, not the server files
  }
}

function save(next: OfflineIndex) {
  index = next;
  listeners.forEach((l) => l());
  try {
    root.create({ intermediates: true, idempotent: true });
    indexFile.write(JSON.stringify(index));
  } catch {}
}

function safe(s: string): string {
  return s.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'x';
}

/** The folder holding one file's copy; each version goes in its own subfolder. */
const folderFor = (key: string) => new Directory(root, storageName(key));

// Folders in storage that no kept file owns (left behind by an older version, or a crash): deleted at start
try {
  const owned = new Set(Object.keys(index).map(storageName));
  if (root.exists) for (const item of root.list()) if (item instanceof Directory && !owned.has(item.name.replace(/\/+$/, ''))) item.delete();
} catch {}

/** All offline records, re-rendering when one is added, updated or removed. */
export function useOffline(): OfflineIndex {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => index,
  );
}

export function offlineRecord(records: OfflineIndex, client: Client, drive: Drive, entry: Entry): OfflineRecord | undefined {
  return entry.isDir ? undefined : records[offlineKey(client.server, drive.id, entry)];
}

/** The local copy's URI if it is this version of the file and still there. */
export function offlineCopy(client: Client, drive: Drive, entry: Entry): string | null {
  const record = offlineRecord(index, client, drive, entry);
  return record && record.etag === entry.etag && new File(record.uri).exists ? record.uri : null;
}

const inFlight = new Set<string>();

/** Downloads the file into app storage and marks it kept on this phone. Replaces an older copy only once the new one is complete. */
export async function keepOffline(client: Client, drive: Drive, entry: Entry, onProgress?: Progress): Promise<void> {
  const key = offlineKey(client.server, drive.id, entry);
  if (inFlight.has(key)) return;
  inFlight.add(key);
  try {
    const folder = folderFor(key);
    const version = new Directory(folder, safe(entry.etag));
    version.create({ intermediates: true, idempotent: true });
    const uri = await client.downloadTo(drive, entry, version.uri, onProgress);
    for (const old of folder.list()) if (old.uri !== version.uri) old.delete();
    save({
      ...index,
      [key]: { server: client.server, driveId: drive.id, fileId: entry.fileId, path: entry.path, name: entry.name, mime: entry.mime, etag: entry.etag, size: entry.size, uri, savedAt: Date.now() },
    });
  } finally {
    inFlight.delete(key);
  }
}

/** Deletes the phone's copy. The file on the server stays as it is. */
export function dropOffline(client: Client, drive: Drive, entry: Entry) {
  const key = offlineKey(client.server, drive.id, entry);
  const { [key]: _, ...rest } = index;
  try {
    const folder = folderFor(key);
    if (folder.exists) folder.delete();
  } catch {}
  save(rest);
}

/**
 * Brings the copies of files in a fresh listing up to date: a new version is downloaded in the
 * background, a rename or move is noted. Failures are left for the next listing to retry.
 */
export function syncOffline(client: Client, drive: Drive, entries: Entry[]) {
  const { stale, moved } = offlineChanges(index, client.server, drive.id, entries);
  // Same version, but the copy is gone from storage: fetch it again (the demo never writes real files)
  if (!client.isDemo) for (const entry of entries) {
    const record = offlineRecord(index, client, drive, entry);
    if (record && record.etag === entry.etag && !new File(record.uri).exists && !stale.includes(entry)) stale.push(entry);
  }
  if (moved.length) {
    const next = { ...index };
    for (const { key, entry } of moved) next[key] = { ...next[key], path: entry.path, name: entry.name };
    save(next);
  }
  for (const entry of stale) keepOffline(client, drive, entry).catch(() => {});
}

/** Deletes every copy kept offline, on signing out: the next account on this phone must not see them. */
export function clearOffline() {
  try {
    if (root.exists) root.delete();
  } catch {}
  index = {};
  listeners.forEach((l) => l());
}
