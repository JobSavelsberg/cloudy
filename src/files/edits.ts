/**
 * Files opened in another app, so edits made there can go back to the server (#56). Pure: what
 * counts as an edit, and the name for an edit that clashes with a newer version on the server.
 */
import { joinPath, parentPath, uniqueName } from '@/shared/paths';
import { type Client, type Drive, HttpError } from '@/api/types';

/** A file handed to another app, as it was when handed over. */
export type OpenedFile = {
  server: string;
  drive: Drive;
  /** Path on the server, e.g. /Test/Notes.docx */
  path: string;
  name: string;
  mime: string;
  /** The server version the copy was made from (without quotes). */
  etag: string;
  /** The copy on the phone that the other app was given. */
  uri: string;
  size: number;
  modified: number;
  /** Hash of its content; missing on records from before v0.7. */
  hash?: string;
  openedAt: number;
};

/** The copy on the phone now. Its hash is only worked out when the rest looks changed. */
export type FileStat = { exists: boolean; size?: number; modified?: number; hash?: string };

export const openedFileKey = (o: Pick<OpenedFile, 'server' | 'drive' | 'path'>) =>
  `${o.server}|${o.drive.id}|${o.path}`;

/**
 * Whether the other app changed the copy since it was handed over. Some apps save a file they only
 * showed, which gives it a new modification time: with a hash, only new content counts (#97).
 * Without one it might be an edit, so it counts as one.
 */
export function wasEdited(opened: OpenedFile, now: FileStat): boolean {
  if (!now.exists) return false;
  if (now.size !== opened.size) return true;
  if (now.modified === undefined || now.modified === opened.modified) return false;
  return !now.hash || now.hash !== opened.hash;
}

/** "Notes.docx" → "Notes (conflict).docx": where an edit goes when the server has a newer version. */
export function conflictName(name: string): string {
  const dot = name.lastIndexOf('.');
  // No extension, or a name that starts with a dot (".bashrc")
  if (dot <= 0) return `${name} (conflict)`;
  return `${name.slice(0, dot)} (conflict)${name.slice(dot)}`;
}

/**
 * Files opened more than a week ago aren't watched any more: the other app is long done. Unless
 * the copy holds an edit that couldn't be sent yet (offline all week): that one is kept.
 */
export const WATCH_DURATION_MS = 7 * 24 * 60 * 60_000;

export function stillWatched(list: OpenedFile[], now: number, unsent: (o: OpenedFile) => boolean): OpenedFile[] {
  return list.filter((o) => now - o.openedAt < WATCH_DURATION_MS || unsent(o));
}

/**
 * What happened to a sent edit. `next` is the record to keep watching (the version just sent),
 * or null if the server didn't list it afterwards; `savedAs` differs from the name on a conflict.
 */
export type SentEdit = { next: OpenedFile | null; savedAs: string };

/**
 * Sends one edited copy: replaces the version it was opened from, or, when the server has another
 * version by now (or none), uploads it next to it as "name (conflict).ext". Never overwrites.
 */
export async function sendEdit(client: Client, record: OpenedFile, now: FileStat): Promise<SentEdit> {
  const dir = parentPath(record.path);
  const local = { uri: record.uri, name: record.name, mime: record.mime, size: now.size };
  let name = record.name;
  try {
    await client.upload(record.drive, dir, local, undefined, { replace: record.etag });
  } catch (e) {
    if (!(e instanceof HttpError && e.status === 412)) throw e;
    const taken = (await client.list(record.drive, dir)).map((entry) => entry.name);
    name = uniqueName(conflictName(record.name), taken);
    await client.upload(record.drive, dir, { ...local, name });
  }
  // Further edits in the same copy replace the version just sent
  const sent = (await client.list(record.drive, dir).catch(() => [])).find((entry) => entry.name === name);
  const next = sent
    ? {
        ...record,
        path: joinPath(dir, name),
        name,
        etag: sent.etag,
        size: now.size ?? 0,
        modified: now.modified ?? 0,
        hash: now.hash,
      }
    : null;
  return { next, savedAs: name };
}
