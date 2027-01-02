import { onConnectionChange, savedListing } from '@/store/data';
import type { Client, Drive, Entry } from '@/api/types';

/**
 * What can be opened without a connection though it isn't kept: files with a copy in the cache, from
 * opening or uploading them. Android may clear those at any time. Photos don't count: the viewer
 * shows them from the server.
 */
const mayBeCached = (entry: Entry) => !entry.isDir && !entry.mime.startsWith('image/');

export const isFileCached = (client: Client, entry: Entry) => mayBeCached(entry) && !!client.cachedCopy(entry);

/** Folders looked into since the connection went: nothing new is cached without one, and looking takes a while. */
const looked = new Map<string, boolean>();
onConnectionChange(() => looked.clear());

/** Whether a folder has cached files at any depth, going by the listings saved on the phone. */
export function hasCachedInside(client: Client, drive: Drive, path: string): boolean {
  const key = `${client.server}|${drive.id}|${path}`;
  const known = looked.get(key);
  if (known !== undefined) return known;
  const entries = savedListing(client, drive, path) ?? [];
  const isFound =
    client.cachedAmong(entries.filter(mayBeCached)).length > 0 ||
    entries.some((entry) => entry.isDir && hasCachedInside(client, drive, entry.path));
  looked.set(key, isFound);
  return isFound;
}
