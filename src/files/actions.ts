import * as DocumentPicker from 'expo-document-picker';
import { Directory, File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Alert, ToastAndroid } from 'react-native';

import { DemoOpenSkipped } from '@/api/demo';
import { keepAccess } from '../../modules/file-access';
import { offlineCopyUri } from '@/offline/offline';
import { transfer } from '@/store/transfer';
import { isEditable, openForEditing } from './editing';
import { getPrefs, setPref } from './prefs';
import type { Client, Drive, Entry, LocalFile, Progress } from '@/api/types';

function reportError(title: string, e: unknown) {
  if (e instanceof DemoOpenSkipped) return;
  Alert.alert(title, e instanceof Error ? e.message : String(e));
}

/** The copy kept offline if it is up to date, else a download into the cache (reused while it lasts). */
function fetchFile(client: Client, drive: Drive, entry: Entry, onProgress?: Progress): Promise<string> {
  const local = offlineCopyUri(client, drive, entry);
  return local
    ? Promise.resolve(local)
    : transfer(client, onProgress, (report, signal) => client.download(drive, entry, report, signal));
}

/**
 * Downloads a file (or reuses a local copy) and hands it to Android's "Open with". Documents open
 * with the right to change them, and what the other app saves goes back to the server.
 */
export async function openEntry(client: Client, drive: Drive, entry: Entry, onProgress?: Progress) {
  try {
    if (
      !client.isDemo &&
      isEditable(entry.mime) &&
      (await openForEditing(client, drive, entry, () => fetchFile(client, drive, entry, onProgress)))
    )
      return;
    const uri = await fetchFile(client, drive, entry, onProgress);
    const file = new File(uri);
    if (await file.canPreview({ mimeType: entry.mime })) {
      await file.preview({ mimeType: entry.mime, title: entry.name });
    } else {
      await Sharing.shareAsync(uri, { mimeType: entry.mime, dialogTitle: entry.name });
    }
  } catch (e) {
    reportError(`Couldn't open ${entry.name}`, e);
  }
}

/** Downloads a file and opens the Android share sheet for it. */
export async function shareEntry(client: Client, drive: Drive, entry: Entry, onProgress?: Progress) {
  try {
    const uri = await fetchFile(client, drive, entry, onProgress);
    await Sharing.shareAsync(uri, { mimeType: entry.mime, dialogTitle: entry.name });
  } catch (e) {
    reportError(`Couldn't share ${entry.name}`, e);
  }
}

/** A picked folder's name for messages: "Download/Cloudy" from …/tree/primary%3ADownload%2FCloudy/. */
export function pickedFolderName(uri: string): string {
  const last = decodeURIComponent(uri.split('/').filter(Boolean).pop() ?? '');
  return last.split(':').pop() || 'the chosen folder';
}

/** Lets the user pick the folder "Download a copy" writes to. Returns false if cancelled. */
export async function chooseSaveFolder(): Promise<boolean> {
  try {
    const dir = await Directory.pickDirectoryAsync(getPrefs().saveFolder || undefined);
    setPref('saveFolder', dir.uri);
    return true;
  } catch {
    return false; // cancelled
  }
}

/**
 * Downloads a file and copies it into a folder on the phone, like Download. The first time,
 * Android's folder picker asks where; Android keeps access to that folder after that.
 * `quiet` skips the "Saved" toast, for saving several files with one message. Returns whether it saved.
 */
export async function saveEntry(
  client: Client,
  drive: Drive,
  entry: Entry,
  onProgress?: Progress,
  quiet = false,
): Promise<boolean> {
  try {
    const uri = await fetchFile(client, drive, entry, onProgress);
    if (!getPrefs().saveFolder && !(await chooseSaveFolder())) return false;
    const folder = new Directory(getPrefs().saveFolder);
    // createFile picks "name (1).ext" itself if the name is taken, so nothing is overwritten.
    // Streamed, not copy(): copy can't target a file in a picked (SAF) folder.
    const target = folder.createFile(entry.name, entry.mime || null);
    await new File(uri).readableStream().pipeTo(target.writableStream());
    if (!quiet) ToastAndroid.show(`Saved to ${pickedFolderName(folder.uri)}`, ToastAndroid.SHORT);
    return true;
  } catch (e) {
    reportError(`Couldn't save ${entry.name}`, e);
    return false;
  }
}

/** Opens the system file picker. Returns an empty list if the user cancels. */
export async function pickFiles(): Promise<LocalFile[]> {
  const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: false });
  if (res.canceled) return [];
  res.assets.forEach((a) => keepAccess(a.uri)); // so an upload can go on after a restart
  return res.assets.map((a) => ({
    uri: a.uri,
    name: a.name,
    mime: a.mimeType ?? 'application/octet-stream',
    size: a.size,
  }));
}
