import { hasCachedInside, isFileCached } from './cached';
import { type FirstDownload, hasOfflineInside, offlineState } from './offline';
import { type OfflineIndex, offlineKey } from './offlineIndex';
import type { IconName } from '@/shared/format';
import { hasSavedListing } from '@/store/data';
import type { Client, Drive, Entry } from '@/api/types';

/** Why a download isn't running. Without a connection it has the same icon as the other messages about that. */
export type Waiting = { icon: IconName; text: string };
const FOR_CONNECTION: Waiting = { icon: 'cloud-off-outline', text: 'Waiting for a connection' };
const TO_DOWNLOAD: Waiting = { icon: 'pause', text: 'Waiting to download' };

/** What a file or folder in a list shows about being kept on the phone. */
export type ItemStatus = {
  /** Completely on the phone: the badge. */
  isComplete: boolean;
  /** No connection, and nothing on the phone to open. */
  isUnavailable: boolean;
  /** No connection, and not kept, but it is cached, or has cached files inside (see cached.ts). */
  isCached: boolean;
  /** 0..1 while it was asked for and isn't complete yet. */
  progress?: number;
  /** What an unfinished download waits for, if it isn't running. */
  waiting?: Waiting;
};

export function itemStatus(
  offline: { index: OfflineIndex; downloads: Readonly<Record<string, FirstDownload>>; isDisconnected: boolean },
  client: Client,
  drive: Drive,
  entry: Entry,
): ItemStatus {
  const { index, downloads, isDisconnected } = offline;
  const { isKept, isKeptDirectly, isComplete } = offlineState(index, client, drive, entry);
  // Without a connection a folder opens if something in it is kept
  const canOpenFolder = () =>
    (isKept || hasOfflineInside(index, client, drive, entry.path)) && hasSavedListing(client, drive, entry.path);
  const isOnPhone = isDisconnected && (entry.isDir ? canOpenFolder() : isComplete);
  const isInCache = () => (entry.isDir ? hasCachedInside(client, drive, entry.path) : isFileCached(client, entry));
  const isCached = isDisconnected && !isOnPhone && isInCache();
  const status = { isComplete, isCached, isUnavailable: isDisconnected && !isOnPhone && !isCached };
  if (!isKeptDirectly || isComplete) return status;

  const download = downloads[offlineKey(client.server, drive.id, entry)];
  const progress = download?.progress ?? 0;
  if (isDisconnected) return { ...status, progress, waiting: FOR_CONNECTION };
  if (!download?.isRunning) return { ...status, progress, waiting: TO_DOWNLOAD };
  return { ...status, progress };
}
