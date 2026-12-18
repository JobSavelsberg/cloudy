import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Alert } from 'react-native';

import { DemoNoop } from './demo';
import type { Client, Drive, Entry, LocalFile, Progress } from './types';

function reportError(title: string, e: unknown) {
  if (e instanceof DemoNoop) return;
  Alert.alert(title, e instanceof Error ? e.message : String(e));
}

/** Downloads a file (or reuses the cached copy) and hands it to Android's "Open with". */
export async function openEntry(client: Client, drive: Drive, entry: Entry, onProgress?: Progress) {
  try {
    const uri = await client.download(drive, entry, onProgress);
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
    const uri = await client.download(drive, entry, onProgress);
    await Sharing.shareAsync(uri, { mimeType: entry.mime, dialogTitle: entry.name });
  } catch (e) {
    reportError(`Couldn't share ${entry.name}`, e);
  }
}

/** Opens the system file picker. Returns an empty list if the user cancels. */
export async function pickFiles(): Promise<LocalFile[]> {
  const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: false });
  if (res.canceled) return [];
  return res.assets.map((a) => ({
    uri: a.uri,
    name: a.name,
    mime: a.mimeType ?? 'application/octet-stream',
    size: a.size,
  }));
}
