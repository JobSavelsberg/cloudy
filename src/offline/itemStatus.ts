import { type FirstDownload, hasOfflineInside, offlineState } from './offline';
import { type OfflineIndex, offlineKey } from './offlineIndex';
import { hasSavedListing } from '@/store/data';
import type { Client, Drive, Entry } from '@/api/types';

/** What a file or folder in a list shows about being kept on the phone. */
export type ItemStatus = {
  /** Completely on the phone: the badge. */
  isComplete: boolean;
  /** No connection, and nothing on the phone to open. */
  isUnavailable: boolean;
  /** 0..1 while it was asked for and isn't complete yet. */
  progress?: number;
  /** What an unfinished download waits for, if it isn't running. */
  waiting?: string;
};

export function itemStatus(
  offline: { index: OfflineIndex; downloads: Readonly<Record<string, FirstDownload>>; isDisconnected: boolean },
  client: Client,
  drive: Drive,
  entry: Entry,
): ItemStatus {
  const { index, downloads, isDisconnected } = offline;
  const { isKept, isKeptDirectly, isComplete } = offlineState(index, client, drive, entry);
  // Without a connection a folder opens if something in it is kept; a file, if it is kept or was opened or
  // uploaded before. Not photos: the viewer shows them from the server
  const canOpenFolder = () =>
    (isKept || hasOfflineInside(index, client, drive, entry.path)) && hasSavedListing(client, drive, entry.path);
  const canOpenFile = () => isComplete || (!entry.mime.startsWith('image/') && !!client.cachedCopy(entry));
  const isOnPhone = () => (entry.isDir ? canOpenFolder() : canOpenFile());
  const status = { isComplete, isUnavailable: isDisconnected && !isOnPhone() };
  if (!isKeptDirectly || isComplete) return status;

  const download = downloads[offlineKey(client.server, drive.id, entry)];
  const progress = download?.progress ?? 0;
  if (isDisconnected) return { ...status, progress, waiting: 'Waiting for a connection' };
  if (!download?.isRunning) return { ...status, progress, waiting: 'Waiting to download' };
  return { ...status, progress };
}
