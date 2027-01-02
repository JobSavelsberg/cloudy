import { useSyncExternalStore } from 'react';

import { UploadQueue, type UploadItem } from './uploadQueue';
import { uploadStore } from './uploadStore';
import type { Client, Drive, LocalFile } from '@/api/types';

/**
 * The uploads of the signed-in client. Not part of a screen or of React: swiping Cloudy away takes
 * the screens with it, while the uploads go on (see uploadBackground.ts).
 */
let queue: UploadQueue | null = null;
let queueClient: Client | null = null;
let items: UploadItem[] = [];
const listeners = new Set<() => void>();

function setItems(next: UploadItem[]) {
  items = next;
  listeners.forEach((l) => l());
}

/** Whose uploads to do: they go on where they were. Null after signing out. */
export function setUploadClient(client: Client | null) {
  if (client === queueClient) return;
  queue?.stop();
  queueClient = client;
  queue = client && new UploadQueue(client, uploadStore, setItems);
  // Not emptied in between: that would look like everything was done
  if (queue) queue.start();
  else setItems([]);
}

export const getUploads = () => items;

export function onUploadsChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useUploads = () => useSyncExternalStore(onUploadsChange, getUploads);

/** Queues files for upload into `dir`. Names that already exist get a " (1)" suffix. */
export const upload = (drive: Drive, dir: string, files: LocalFile[]) => void queue?.enqueue(drive, dir, files);

/** Tries the failed ones again. */
export const retryUploads = () => void queue?.retry();

/** Removes finished and failed items from the list. */
export const clearFinishedUploads = () => queue?.clear();

/** Gives up everything that isn't uploaded yet. */
export const cancelUploads = () => queue?.cancel();
