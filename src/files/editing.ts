import { Directory, File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import { useEffect } from 'react';
import { Alert, AppState, ToastAndroid } from 'react-native';

import { storageName } from '@/offline/offlineIndex';
import { errorMessage, notifyChanged } from '@/store/data';
import { isNetworkError } from '@/shared/network';
import { joinPath, parentPath, uniqueName } from '@/shared/paths';
import { conflictName, type Opened, openedKey, type Seen, stillWatched, wasEdited } from './edits';
import { type Client, type Drive, type Entry, HttpError } from '@/api/types';

/**
 * Opening a file in another app with the right to change it, and sending what that app saved back
 * to the server (#56). The other app gets its own copy in app storage (not the download cache,
 * which Android may clear, nor the copy kept offline), so an edit that can't be sent yet waits.
 */

const root = new Directory(Paths.document, 'edits');
const indexFile = new File(root, 'index.json');

let opened: Opened[] = load();

function load(): Opened[] {
  try {
    const list = indexFile.exists ? (JSON.parse(indexFile.textSync()) as Opened[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function save(next: Opened[]) {
  opened = next;
  try {
    root.create({ intermediates: true, idempotent: true });
    indexFile.write(JSON.stringify(opened));
  } catch {}
}

function seen(uri: string): Seen {
  try {
    const info = new File(uri).info();
    return { exists: info.exists, size: info.size ?? undefined, modified: info.modificationTime ?? undefined };
  } catch {
    return { exists: false };
  }
}

/** The folder of a copy: one per opening, since a record's path changes when an edit becomes a conflict copy. */
const folderOf = (uri: string) => new File(uri).parentDirectory;

// At start: stop watching old files, and delete copies no record points to
try {
  save(stillWatched(opened, Date.now(), (o) => wasEdited(o, seen(o.uri))));
  const owned = new Set(opened.map((o) => folderOf(o.uri).uri.replace(/\/+$/, '')));
  if (root.exists) for (const item of root.list()) if (item instanceof Directory && !owned.has(item.uri.replace(/\/+$/, ''))) item.delete();
} catch {}

/** Images, video and music open read-only as before: copying a long video for each look is too slow. */
export const editable = (mime: string) => !/^(image|video|audio)\//.test(mime);

/**
 * Opens `source` (a local copy of `entry`) in another app that may change it. Returns false if no
 * app can, so the caller falls back to the share sheet.
 */
export async function openForEditing(client: Client, drive: Drive, entry: Entry, source: () => Promise<string>): Promise<boolean> {
  const key = openedKey({ server: client.server, drive, path: entry.path });
  const before = opened.find((o) => openedKey(o) === key);
  let record: Opened;
  // Reuse the copy the other app had: it is this version, or it holds an edit not sent yet
  if (before && (before.etag === entry.etag || wasEdited(before, seen(before.uri))) && seen(before.uri).exists) {
    record = { ...before, openedAt: Date.now() };
  } else {
    const uri = await source();
    if (before) deleteCopy(before.uri);
    const folder = new Directory(root, storageName(`${key}|${Date.now()}`));
    folder.create({ intermediates: true, idempotent: true });
    const copy = new File(folder, entry.name);
    new File(uri).copy(copy);
    const now = seen(copy.uri);
    record = {
      server: client.server,
      drive,
      path: entry.path,
      name: entry.name,
      mime: entry.mime,
      etag: entry.etag,
      uri: copy.uri,
      size: now.size ?? 0,
      modified: now.modified ?? 0,
      openedAt: Date.now(),
    };
  }
  save([...opened.filter((o) => openedKey(o) !== key), record]);

  try {
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
      data: new File(record.uri).contentUri,
      type: entry.mime || '*/*',
      // FLAG_GRANT_READ_URI_PERMISSION | FLAG_GRANT_WRITE_URI_PERMISSION
      flags: 0x1 | 0x2,
    });
  } catch {
    return false; // No app for this type
  }
  // Resolves when the user comes back to Cloudy
  sendEdits(client);
  return true;
}

let sending: Promise<void> | null = null;

/** Sends every edit made in other apps on this server. Quietly waits for the next try when offline. */
export function sendEdits(client: Client): Promise<void> {
  if (client.isDemo) return Promise.resolve();
  sending ??= sendAll(client).finally(() => (sending = null));
  return sending;
}

async function sendAll(client: Client) {
  for (const record of opened.filter((o) => o.server === client.server)) {
    const now = seen(record.uri);
    if (!wasEdited(record, now)) continue;
    try {
      await sendOne(client, record, now);
    } catch (e) {
      if (isNetworkError(e)) return; // Next time the app comes to the front
      forget(record);
      Alert.alert(`Couldn't save ${record.name} to the server`, `${errorMessage(e)}\n\nYour changed copy can still be shared to another app.`, [
        { text: 'Close', style: 'cancel' },
        { text: 'Share it', onPress: () => Sharing.shareAsync(record.uri, { mimeType: record.mime, dialogTitle: record.name }).catch(() => {}) },
      ]);
    }
  }
}

async function sendOne(client: Client, record: Opened, now: Seen) {
  const dir = parentPath(record.path);
  const local = { uri: record.uri, name: record.name, mime: record.mime, size: now.size };
  let name = record.name;
  try {
    await client.upload(record.drive, dir, local, undefined, { replace: record.etag });
  } catch (e) {
    if (!(e instanceof HttpError && e.status === 412)) throw e;
    // Changed (or removed) on the server since it was opened: keep both, never overwrite
    const taken = (await client.list(record.drive, dir)).map((entry) => entry.name);
    name = uniqueName(conflictName(record.name), taken);
    await client.upload(record.drive, dir, { ...local, name });
  }
  notifyChanged(client, record.drive, dir);

  // Further edits in the same copy replace the version just sent
  const sent = (await client.list(record.drive, dir).catch(() => [])).find((entry) => entry.name === name);
  const path = joinPath(dir, name);
  forget(record);
  if (sent) save([...opened, { ...record, path, name, etag: sent.etag, size: now.size ?? 0, modified: now.modified ?? 0 }]);

  if (name === record.name) ToastAndroid.show(`${record.name} saved to the server`, ToastAndroid.SHORT);
  else Alert.alert('Saved as a copy', `${record.name} was changed on the server meanwhile, so your edit was saved as ${name} next to it.`);
}

function deleteCopy(uri: string) {
  try {
    folderOf(uri).delete();
  } catch {}
}

function forget(record: Opened) {
  const key = openedKey(record);
  save(opened.filter((o) => openedKey(o) !== key));
}

/** Sends edits whenever Cloudy comes back to the front, and once when signed in. */
export function useSendEdits(client: Client | null) {
  useEffect(() => {
    if (!client) return;
    sendEdits(client);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') sendEdits(client);
    });
    return () => sub.remove();
  }, [client]);
}
