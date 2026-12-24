import type { Drive, Entry } from '@/api/types';

/** A file on the phone, kept for the file itself and/or folders it is in. */
export type OfflineCopy = {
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
  /** Kept because "Keep on this phone" was turned on for the file itself. */
  own: boolean;
  /** Keys of the offline folders it is in. Once neither this nor `own` holds, the copy goes. */
  folders: string[];
};

/** A folder kept on this phone: everything in it, subfolders too, is kept on the phone. */
export type OfflineFolder = {
  server: string;
  drive: Drive;
  fileId: string;
  path: string;
  name: string;
  /** When it was turned on: tells a folder turned off and on again from the one before. */
  addedAt?: number;
  /** Bytes in it when it was turned on, to show how far the first download is. */
  size?: number;
  /** Etags of the folder and the subfolders in it as last synced; an unchanged one needs no new look. */
  etags: Record<string, string>;
  /** When everything in it was last on the phone; unset until the first download has finished. */
  syncedAt?: number;
};

/** A file the user asked to keep that isn't on the phone yet. Becomes a copy once it is. */
export type PendingFile = { server: string; driveId: string; fileId: string; path: string; name: string };

/** What the user wants on the phone (folders, pending, copies with `own`) and what is there (copies). */
export type OfflineIndex = {
  copies: Record<string, OfflineCopy>;
  folders: Record<string, OfflineFolder>;
  pending: Record<string, PendingFile>;
};

export const EMPTY_INDEX: OfflineIndex = { copies: {}, folders: {}, pending: {} };

/** One key per file or folder and account; by id, so a renamed or moved item keeps its copy. */
export function offlineKey(server: string, driveId: string, entry: Pick<Entry, 'fileId' | 'path'>): string {
  return `${server}|${driveId}|${entry.fileId || entry.path}`;
}

/** Reads a saved index, including the first format, which held only files made offline one by one. */
export function parseIndex(text: string): OfflineIndex {
  const saved = JSON.parse(text) as Partial<OfflineIndex> | Record<string, Omit<OfflineCopy, 'own' | 'folders'>>;
  if ('copies' in saved && 'folders' in saved) return { ...EMPTY_INDEX, ...saved } as OfflineIndex; // pending is newer
  const copies: Record<string, OfflineCopy> = {};
  for (const [key, record] of Object.entries(saved as Record<string, Omit<OfflineCopy, 'own' | 'folders'>>))
    copies[key] = { ...record, own: true, folders: [] };
  return { ...EMPTY_INDEX, copies };
}

/**
 * The folder name in app storage for one kept file: a hash of its key (FNV-1a, two 32-bit halves).
 * Keys hold the server address and long ids, so a shortened key would be the same for every file in a space.
 */
export function copyFolderName(key: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x811c9dc5) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

const within = (path: string, folder: string) => folder === '/' || path === folder || path.startsWith(folder + '/');

/** Keys of the offline folders that hold `path` (or are it), on this drive. */
export function foldersHolding(index: OfflineIndex, server: string, driveId: string, path: string): string[] {
  return Object.entries(index.folders)
    .filter(([, f]) => f.server === server && f.drive.id === driveId && within(path, f.path))
    .map(([key]) => key);
}

/** What a fresh listing of `folderPath` says about the offline copies in it. */
export function offlineChanges(
  index: OfflineIndex,
  server: string,
  driveId: string,
  folderPath: string,
  entries: Entry[],
) {
  /** New versions of copies, and files in an offline folder that it doesn't keep yet. */
  const toDownload: Entry[] = [];
  /** Copies whose file was renamed or moved here. */
  const moved: { key: string; entry: Entry }[] = [];
  /** Offline folders that were renamed or moved here. */
  const movedFolders: { key: string; entry: Entry }[] = [];
  const holdingFolders = foldersHolding(index, server, driveId, folderPath);
  const seenKeys = new Set<string>();
  for (const entry of entries) {
    const key = offlineKey(server, driveId, entry);
    seenKeys.add(key);
    if (entry.isDir) {
      const folder = index.folders[key];
      if (folder && (folder.path !== entry.path || folder.name !== entry.name)) movedFolders.push({ key, entry });
      continue;
    }
    const copy = index.copies[key];
    if (!copy) {
      if (holdingFolders.length || index.pending[key]) toDownload.push(entry);
    } else if (copy.etag !== entry.etag || holdingFolders.some((f) => !copy.folders.includes(f)))
      toDownload.push(entry);
    else if (copy.path !== entry.path || copy.name !== entry.name) moved.push({ key, entry });
  }
  /** Copies (and pending files) that were in this folder and no longer are: deleted on the server, or moved somewhere this listing can't see. */
  const gone = [...Object.entries(index.copies), ...Object.entries(index.pending)]
    .filter(
      ([key, c]) =>
        c.server === server && c.driveId === driveId && parentOf(c.path) === folderPath && !seenKeys.has(key),
    )
    .map(([key]) => key);
  return { toDownload, moved, movedFolders, gone };
}

/** The index after the renames, moves and removals in `changes`. */
export function applyChanges(
  index: OfflineIndex,
  { moved, movedFolders, gone }: Pick<ReturnType<typeof offlineChanges>, 'moved' | 'movedFolders' | 'gone'>,
): OfflineIndex {
  const next: OfflineIndex = {
    copies: { ...index.copies },
    folders: { ...index.folders },
    pending: { ...index.pending },
  };
  for (const { key, entry } of moved) next.copies[key] = { ...next.copies[key], path: entry.path, name: entry.name };
  for (const { key, entry } of movedFolders) {
    const folder = next.folders[key];
    // Everything inside moved along; the next sync looks at all of it again
    next.folders[key] = { ...folder, path: entry.path, name: entry.name, etags: {} };
    next.copies = moveCopies(next.copies, folder, entry.path);
  }
  for (const key of gone) {
    delete next.copies[key];
    delete next.pending[key];
  }
  return next;
}

/** The copies, with those inside `folder` moved along to its new path. */
function moveCopies(copies: OfflineIndex['copies'], folder: OfflineFolder, newPath: string): OfflineIndex['copies'] {
  const isInside = (copy: OfflineCopy) =>
    copy.server === folder.server && copy.driveId === folder.drive.id && copy.path.startsWith(folder.path + '/');
  return Object.fromEntries(
    Object.entries(copies).map(([key, copy]) => [
      key,
      isInside(copy) ? { ...copy, path: newPath + copy.path.slice(folder.path.length) } : copy,
    ]),
  );
}

function parentOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/')) || '/';
}

/** The index with `folderKey` let go of the given copies; copies nobody keeps any more are listed in `orphans`. */
export function releaseCopies(
  index: OfflineIndex,
  folderKey: string | null,
  keys: string[],
): { index: OfflineIndex; orphans: OfflineCopy[] } {
  const copies = { ...index.copies };
  const orphans: OfflineCopy[] = [];
  for (const key of keys) {
    const copy = copies[key];
    if (!copy) continue;
    const next = folderKey
      ? { ...copy, folders: copy.folders.filter((f) => f !== folderKey) }
      : { ...copy, own: false };
    if (!next.own && !next.folders.length) {
      delete copies[key];
      orphans.push(copy);
    } else copies[key] = next;
  }
  return { index: { ...index, copies }, orphans };
}
