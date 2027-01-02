import { isNetworkError } from '@/shared/network';

export type DriveType = 'personal' | 'project' | 'virtual' | 'mountpoint' | (string & {});

export interface Drive {
  id: string;
  name: string;
  type: DriveType;
  /** WebDAV root of the drive, without trailing slash. */
  webDavUrl: string;
  description?: string;
  quota?: { used: number; total?: number };
  /** WebDAV URL of the space image, if the space has one. */
  imageUrl?: string;
}

export interface Entry {
  name: string;
  /** Path relative to the drive root. Always starts with "/". The root itself is "/". */
  path: string;
  isDir: boolean;
  size: number;
  modified: Date | null;
  mime: string;
  etag: string;
  fileId: string;
  /** ownCloud-style permission letters, e.g. "RDNVCK". Empty if unknown. */
  permissions: string;
}

export interface User {
  displayName: string;
  email?: string;
}

export interface ImageSource {
  uri: string;
  headers?: Record<string, string>;
  cacheKey?: string;
}

export interface LocalFile {
  uri: string;
  name: string;
  mime: string;
  size?: number;
}

export type Progress = (fraction: number) => void;

export type UploadOptions = {
  /** The etag of the version on the server to replace. Without it the file has to be new. */
  replace?: string;
  signal?: AbortSignal;
  /**
   * Where a big file's upload in parts is kept, to go on with it later: `url` from an earlier try,
   * and `save` for a new one (or null when it is of no more use).
   */
  session?: { url: string | null; save: (url: string | null) => void };
};

export interface SearchResult extends Entry {
  /** The drive this result belongs to — matches Drive.id. */
  driveId: string;
  /** Snippet of matching text from the file's content, with matches in <mark> tags. */
  highlights?: string;
}

/** Something deleted from a drive, waiting in its trash bin. */
export interface TrashItem {
  /** Server-side id of the item within the trash bin. */
  key: string;
  name: string;
  /** Where it was before it was deleted, relative to the drive root. */
  originalPath: string;
  isDir: boolean;
  size: number;
  deleted: Date | null;
}

/** Everything the UI needs from a server. Implemented by OpenCloudClient and DemoClient. */
export interface Client {
  readonly server: string;
  readonly isDemo: boolean;
  /** Resolves if the server answers at all, soon. */
  ping(): Promise<void>;
  me(): Promise<User>;
  drives(): Promise<Drive[]>;
  list(drive: Drive, path: string): Promise<Entry[]>;
  /** Pass drive+path to scope to a folder; omit both for global search. */
  search(query: string, drive?: Drive, path?: string): Promise<SearchResult[]>;
  /** The whole picture, fitted inside size×size (lists crop it to a square themselves). */
  thumbnail(drive: Drive, entry: Entry, size: number): ImageSource | null;
  driveImage(drive: Drive, size: number): ImageSource | null;
  /** Where a video or audio file plays from while it loads, with a valid token (a new one if `renew`). */
  mediaSource(drive: Drive, entry: Entry, renew: boolean): Promise<ImageSource | null>;
  /** The same image with a valid token. `rejected`: the server refused the token it had (401). */
  renewImage(source: ImageSource, rejected: boolean): Promise<ImageSource>;
  /** The URI of a copy in the app cache that `download` would reuse, or null. Android may clear it any time. */
  cachedCopy(entry: Entry): string | null;
  /** The files that have such a copy. Quick, also for many. */
  cachedAmong(files: readonly Entry[]): Entry[];
  /** Downloads a file into the app cache and returns its local URI. A signal stops a download. */
  download(drive: Drive, entry: Entry, onProgress?: Progress, signal?: AbortSignal): Promise<string>;
  /** Downloads a file into `dir` (a file:// directory that exists) under its own name, and returns its local URI. */
  downloadTo(drive: Drive, entry: Entry, dir: string, onProgress?: Progress, signal?: AbortSignal): Promise<string>;
  /**
   * Uploads a file into `dir`. Never overwrites: fails (412) if the name is taken, or, with
   * `replace`, if the server has another version by now. Servers up to at least OpenCloud 9.1 don't check
   * the first itself, so it is checked just before the file is complete.
   */
  upload(drive: Drive, dir: string, file: LocalFile, onProgress?: Progress, options?: UploadOptions): Promise<void>;
  /** Keeps a file that was just uploaded into `dir`, so `download` needn't fetch it. Never fails. */
  keepUploaded(drive: Drive, dir: string, file: LocalFile): Promise<void>;
  mkdir(drive: Drive, path: string): Promise<void>;
  rename(drive: Drive, entry: Entry, newName: string): Promise<void>;
  /** Copies an entry to `destPath` (including its name) on `destDrive`. Fails if that path exists. */
  copy(drive: Drive, entry: Entry, destDrive: Drive, destPath: string): Promise<void>;
  /** Moves an entry to `destPath` (including its name) on `destDrive`. Fails if that path exists. */
  move(drive: Drive, entry: Entry, destDrive: Drive, destPath: string): Promise<void>;
  /** Moves an entry to the drive's trash bin. */
  remove(drive: Drive, entry: Entry): Promise<void>;
  /** The drive's trash bin, newest first. */
  trash(drive: Drive): Promise<TrashItem[]>;
  /** Puts a trashed item back at `destPath` (including its name). Fails if that path exists. */
  restore(drive: Drive, item: TrashItem, destPath: string): Promise<void>;
  /** Deletes a trashed item for good, or empties the whole trash bin if `item` is null. */
  purge(drive: Drive, item: TrashItem | null): Promise<void>;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** What a proxy answers when the server behind it doesn't, e.g. while it restarts. */
const SERVER_AWAY = new Set([502, 503, 504]);
export const isServerAway = (status: number) => SERVER_AWAY.has(status);

/** Whether it failed for lack of a connection or a server, so the same thing can work later. */
export const canWorkLater = (e: unknown) => isNetworkError(e) || (e instanceof HttpError && isServerAway(e.status));
