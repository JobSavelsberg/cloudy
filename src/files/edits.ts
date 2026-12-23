/**
 * Files opened in another app, so edits made there can go back to the server (#56). Pure: what
 * counts as an edit, and the name for an edit that clashes with a newer version on the server.
 */
import type { Drive } from '@/api/types';

/** A file handed to another app, as it was when handed over. */
export type Opened = {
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
  openedAt: number;
};

/** The copy on the phone now. */
export type Seen = { exists: boolean; size?: number; modified?: number };

export const openedKey = (o: Pick<Opened, 'server' | 'drive' | 'path'>) => `${o.server}|${o.drive.id}|${o.path}`;

/** Whether the other app changed the copy since it was handed over. */
export function wasEdited(opened: Opened, now: Seen): boolean {
  if (!now.exists) return false;
  return now.size !== opened.size || (now.modified !== undefined && now.modified !== opened.modified);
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
export const WATCH_FOR = 7 * 24 * 60 * 60_000;

export function stillWatched(list: Opened[], now: number, unsent: (o: Opened) => boolean): Opened[] {
  return list.filter((o) => now - o.openedAt < WATCH_FOR || unsent(o));
}
