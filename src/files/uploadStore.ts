import { Directory, File, Paths } from 'expo-file-system';

import { releaseAccess } from '../../modules/file-access';
import type { Drive, LocalFile } from '@/api/types';

/** An upload that isn't finished, as saved on the phone. */
export type SavedUpload = {
  id: string;
  server: string;
  drive: Drive;
  dir: string;
  file: LocalFile;
  /** Where a big file's upload in parts goes on; null if it hasn't started. */
  url: string | null;
};

/** Keeps the unfinished uploads. An interface, so the queue's tests can do without a phone. */
export type UploadStore = {
  load(server: string): SavedUpload[];
  save(server: string, uploads: SavedUpload[]): void;
  newId(): string;
  /** The file isn't needed any more. */
  release(upload: SavedUpload): void;
};

const saved = new File(Paths.document, 'uploads.json');

function read(): SavedUpload[] {
  try {
    const list = saved.exists ? (JSON.parse(saved.textSync()) as SavedUpload[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

let count = 0;

export const uploadStore: UploadStore = {
  load: (server) => read().filter((upload) => upload.server === server),
  save(server, uploads) {
    try {
      const others = read().filter((upload) => upload.server !== server);
      saved.writeSync(JSON.stringify([...others, ...uploads]));
    } catch {}
  },
  newId: () => `${Date.now()}-${count++}`,
  release({ file }) {
    if (file.uri.startsWith('content://')) releaseAccess(file.uri);
    // Shared into Cloudy: our own copy in the cache
    else if (file.uri.startsWith(new Directory(Paths.cache).uri)) {
      try {
        new File(file.uri).delete();
      } catch {}
    }
  },
};

/** On signing out: the next account on this phone must not send these. */
export function clearUploads() {
  try {
    read().forEach(uploadStore.release);
    if (saved.exists) saved.delete();
  } catch {}
}
