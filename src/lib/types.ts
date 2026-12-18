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

export interface SearchResult extends Entry {
  /** The drive this result belongs to — matches Drive.id. */
  driveId: string;
}

/** Everything the UI needs from a server. Implemented by OpenCloudClient and DemoClient. */
export interface Client {
  readonly server: string;
  readonly isDemo: boolean;
  me(): Promise<User>;
  drives(): Promise<Drive[]>;
  list(drive: Drive, path: string): Promise<Entry[]>;
  /** Pass drive+path to scope to a folder; omit both for global search. */
  search(query: string, drive?: Drive, path?: string): Promise<SearchResult[]>;
  thumbnail(drive: Drive, entry: Entry, size: number): ImageSource | null;
  spaceImage(drive: Drive, size: number): ImageSource | null;
  /** Downloads a file into the app cache and returns its local URI. */
  download(drive: Drive, entry: Entry, onProgress?: Progress): Promise<string>;
  upload(drive: Drive, dir: string, file: LocalFile, onProgress?: Progress): Promise<void>;
  mkdir(drive: Drive, path: string): Promise<void>;
  rename(drive: Drive, entry: Entry, newName: string): Promise<void>;
  /** Copies an entry to `destPath` (including its name) on `destDrive`. Fails if that path exists. */
  copy(drive: Drive, entry: Entry, destDrive: Drive, destPath: string): Promise<void>;
  /** Moves an entry to `destPath` (including its name) on `destDrive`. Fails if that path exists. */
  move(drive: Drive, entry: Entry, destDrive: Drive, destPath: string): Promise<void>;
  remove(drive: Drive, entry: Entry): Promise<void>;
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
