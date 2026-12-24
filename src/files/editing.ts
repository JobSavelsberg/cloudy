import { Directory, File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import { useEffect } from 'react';
import { Alert, AppState, ToastAndroid } from 'react-native';

import { copyFolderName } from '@/offline/offlineIndex';
import { errorMessage, notifyChanged } from '@/store/data';
import { isNetworkError } from '@/shared/network';
import { parentPath, withoutTrailingSlash } from '@/shared/paths';
import { type OpenedFile, openedFileKey, type FileStat, sendEdit, stillWatched, wasEdited } from './edits';
import type { Client, Drive, Entry } from '@/api/types';

/**
 * Opening a file in another app with the right to change it, and sending what that app saved back
 * to the server (#56). The other app gets its own copy in app storage (not the download cache,
 * which Android may clear, nor the copy kept offline), so an edit that can't be sent yet waits.
 */

const root = new Directory(Paths.document, 'edits');
const indexFile = new File(root, 'index.json');

let opened: OpenedFile[] = load();

function load(): OpenedFile[] {
  try {
    const list = indexFile.exists ? (JSON.parse(indexFile.textSync()) as OpenedFile[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function save(next: OpenedFile[]) {
  opened = next;
  try {
    root.create({ intermediates: true, idempotent: true });
    indexFile.writeSync(JSON.stringify(opened));
  } catch {}
}

function statOf(uri: string): FileStat {
  try {
    const info = new File(uri).info();
    return { exists: info.exists, size: info.size ?? undefined, modified: info.modificationTime ?? undefined };
  } catch {
    return { exists: false };
  }
}

/** Undefined if it can't be read: the copy then counts as edited, so an edit is never lost. */
const hashOf = (uri: string) => new File(uri).digest('SHA-256').catch(() => undefined);

/** The copy of `record` now, with its hash if it looks changed. */
async function currentStat(record: OpenedFile): Promise<FileStat> {
  const now = statOf(record.uri);
  return wasEdited(record, now) ? { ...now, hash: await hashOf(record.uri) } : now;
}

/** The folder of a copy: one per opening, since a record's path changes when an edit becomes a conflict copy. */
const folderOf = (uri: string) => new File(uri).parentDirectory;

// At start: stop watching old files, and delete copies no record points to
try {
  save(stillWatched(opened, Date.now(), (o) => wasEdited(o, statOf(o.uri))));
  const owned = new Set(opened.map((o) => withoutTrailingSlash(folderOf(o.uri).uri)));
  if (root.exists)
    for (const item of root.list())
      if (item instanceof Directory && !owned.has(withoutTrailingSlash(item.uri))) item.delete();
} catch {}

/** Images, video and music open read-only as before: copying a long video for each look is too slow. */
export const isEditable = (mime: string) => !/^(image|video|audio)\//.test(mime);

/**
 * Opens `source` (a local copy of `entry`) in another app that may change it. Returns false if no
 * app can, so the caller falls back to the share sheet.
 */
export async function openForEditing(
  client: Client,
  drive: Drive,
  entry: Entry,
  source: () => Promise<string>,
): Promise<boolean> {
  const key = openedFileKey({ server: client.server, drive, path: entry.path });
  const before = opened.find((o) => openedFileKey(o) === key);
  const copyNow = before && (await currentStat(before));
  let record: OpenedFile;
  // Reuse the copy the other app had: it is this version, or it holds an edit not sent yet
  if (before && copyNow?.exists && (before.etag === entry.etag || wasEdited(before, copyNow))) {
    record = { ...before, openedAt: Date.now() };
  } else {
    const uri = await source();
    if (before) deleteCopy(before.uri);
    const folder = new Directory(root, copyFolderName(`${key}|${Date.now()}`));
    folder.create({ intermediates: true, idempotent: true });
    const copy = new File(folder, entry.name);
    await new File(uri).copy(copy); // Before measuring it below: that is what an edit is compared with
    const now = statOf(copy.uri);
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
      hash: await hashOf(copy.uri),
      openedAt: Date.now(),
    };
  }
  save([...opened.filter((o) => openedFileKey(o) !== key), record]);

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
  void sendEdits(client);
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
    const now = await currentStat(record);
    if (!wasEdited(record, now)) continue;
    try {
      await sendOne(client, record, now);
    } catch (e) {
      if (isNetworkError(e)) return; // Next time the app comes to the front
      forget(record);
      Alert.alert(
        `Couldn't save ${record.name} to the server`,
        `${errorMessage(e)}\n\nYour changed copy can still be shared to another app.`,
        [
          { text: 'Close', style: 'cancel' },
          {
            text: 'Share it',
            onPress: () =>
              Sharing.shareAsync(record.uri, { mimeType: record.mime, dialogTitle: record.name }).catch(() => {}),
          },
        ],
      );
    }
  }
}

async function sendOne(client: Client, record: OpenedFile, now: FileStat) {
  const { next, savedAs: name } = await sendEdit(client, record, now);
  notifyChanged(client, record.drive, parentPath(record.path));
  forget(record);
  if (next) save([...opened, next]);

  if (name === record.name) ToastAndroid.show(`${record.name} saved to the server`, ToastAndroid.SHORT);
  else
    Alert.alert(
      'Saved as a copy',
      `${record.name} was changed on the server meanwhile, so your edit was saved as ${name} next to it.`,
    );
}

function deleteCopy(uri: string) {
  try {
    folderOf(uri).delete();
  } catch {}
}

function forget(record: OpenedFile) {
  const key = openedFileKey(record);
  save(opened.filter((o) => openedFileKey(o) !== key));
}

/** Sends edits whenever Cloudy comes back to the front, and once when signed in. */
export function useSendEdits(client: Client | null) {
  useEffect(() => {
    if (!client) return;
    void sendEdits(client);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void sendEdits(client);
    });
    return () => sub.remove();
  }, [client]);
}
