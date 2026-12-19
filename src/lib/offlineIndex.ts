import type { Entry } from './types';

/** A file kept on the phone with "Keep on this phone", as saved in the index. */
export type OfflineRecord = {
  server: string;
  driveId: string;
  fileId: string;
  /** Where the file was on the server when last seen; follows renames and moves seen in a listing. */
  path: string;
  name: string;
  mime: string;
  /** The version on the phone. A different etag on the server means the copy is out of date. */
  etag: string;
  size: number;
  /** The local copy, a file:// URI in app storage. */
  uri: string;
  savedAt: number;
};

export type OfflineIndex = Record<string, OfflineRecord>;

/** One key per file and account; by file id, so a renamed or moved file keeps its copy. */
export function offlineKey(server: string, driveId: string, entry: Pick<Entry, 'fileId' | 'path'>): string {
  return `${server}|${driveId}|${entry.fileId || entry.path}`;
}

/** What a folder listing says about the offline copies of the files in it. */
export function offlineChanges(index: OfflineIndex, server: string, driveId: string, entries: Entry[]) {
  const stale: Entry[] = [];
  const moved: { key: string; entry: Entry }[] = [];
  for (const entry of entries) {
    if (entry.isDir) continue;
    const key = offlineKey(server, driveId, entry);
    const record = index[key];
    if (!record) continue;
    if (record.etag !== entry.etag) stale.push(entry);
    else if (record.path !== entry.path || record.name !== entry.name) moved.push({ key, entry });
  }
  return { stale, moved };
}
