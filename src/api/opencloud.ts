import { Directory, File, FileMode, Paths } from 'expo-file-system';

import { encodePath, joinPath, parentPath, withoutTrailingSlash } from '@/shared/paths';
import {
  type Client,
  type Drive,
  type Entry,
  HttpError,
  type ImageSource,
  isServerAway,
  type LocalFile,
  type Progress,
  type SearchResult,
  type TrashItem,
  type UploadOptions,
  type User,
} from './types';
import { sha1 } from '../../modules/file-access';
import { fetchFromServer, isNetworkError, NetworkError, requestError, withTimeout } from '@/shared/network';
import {
  creationHeaders,
  firstPartSize,
  nextPartSize,
  sendPart,
  settledBytes,
  UploadDamagedError,
  UploadGoneError,
} from './tus';
import {
  PROPFIND_BODY,
  parseListing,
  parseSearchResults,
  parseTrash,
  searchRequestBody,
  sortEntries,
  TRASH_PROPFIND_BODY,
} from './webdav';

export interface TokenSource {
  /** Returns a valid access token, refreshing it first if needed (or if `force`). */
  getToken(force?: boolean): Promise<string>;
  /** The last known access token, for places that need it synchronously (image headers). */
  currentToken(): string | null;
}

type GraphDrive = {
  id: string;
  name: string;
  driveType: string;
  description?: string;
  root?: { webDavUrl?: string; deleted?: { state?: string } };
  quota?: { used?: number; total?: number };
  special?: { specialFolder?: { name?: string }; webDavUrl?: string }[];
};

/** Spaces with a fixed name; the others go by their own. */
const DRIVE_NAMES: Partial<Record<string, string>> = { personal: 'Personal', virtual: 'Shared with me' };

/** Lets the server generate a preview for these types. */
function hasPreview(mime: string): boolean {
  return mime.startsWith('image/') || mime === 'application/pdf';
}

/**
 * How long a request that only reads may take before it counts as no connection. Without a limit
 * a dead connection can hang for ever: with a VPN like Tailscale still up and no mobile data,
 * Android keeps the network and requests just wait. Changes (copy, move, delete) have no limit:
 * the server may really take a while for a big folder.
 */
const READ_TIMEOUT_MS = 12_000;

/** For a sign of life: a server that is up answers this one quickly, also when it is busy. */
const PING_TIMEOUT_MS = 5_000;

/** Bigger files are uploaded in parts, of at most `MAX_PART_SIZE` bytes. */
export const UPLOAD_IN_PARTS_FROM = 4 * 1024 * 1024;
const MAX_PART_SIZE = 8 * 1024 * 1024;

/** Kept instead of an address for a file that is sent in one go: only that it was sent. */
const SENT_WHOLE = 'whole';

/** The connection can also go while the answer comes in. */
const bodyOf = (res: Response) =>
  res.text().catch((e) => {
    throw requestError(e);
  });

/** What a download or upload by expo-file-system failed with: its errors only have a text. */
function transferError(e: unknown): unknown {
  const status = /\bHTTP (\d{3})\b/.exec(String(e))?.[1];
  return status ? new HttpError(Number(status), `HTTP ${status}`) : requestError(e);
}

/** How far the clocks of the phone and the server may be apart. */
const CLOCK_DIFFERENCE_MS = 10_000;

/** An uploaded file is only kept if it takes less than this of the free space. */
const MAX_SHARE_OF_FREE_SPACE = 0.1;

const childrenOf = (dir: Directory) => (dir.exists ? dir.list().filter((item) => item instanceof Directory) : []);

function cacheSafe(s: string): string {
  return s.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'x';
}

/** Downloaded and uploaded files: a folder per file, with a folder per version in it. */
const cacheRoot = new Directory(Paths.cache, 'files');
const cacheFolder = (entry: Entry) => cacheSafe(entry.fileId || entry.path);

export class OpenCloudClient implements Client {
  readonly isDemo = false;
  readonly server: string;
  private tokens: TokenSource;

  // Fields written out, not as constructor parameters: Node's tests only strip types
  constructor(server: string, tokens: TokenSource) {
    this.server = server;
    this.tokens = tokens;
  }

  private async request(url: string, init: RequestInit = {}, retried = false): Promise<Response> {
    const token = await this.tokens.getToken(retried);
    const res = await fetchFromServer(url, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
    });
    if (res.status === 401 && !retried) return this.request(url, init, true);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      const msg = /<s:message>([^<]*)</.exec(text)?.[1] ?? (text.slice(0, 200) || res.statusText);
      throw new HttpError(res.status, msg || `HTTP ${res.status}`);
    }
    return res;
  }

  /**
   * A request that only reads, and its body, within `timeout` ms; after that it fails like a lost
   * connection (a TypeError), so saved listings show with the "Offline" banner. Covers a token
   * refresh on the way too, which can hang the same way.
   */
  private async readText(url: string, init: RequestInit = {}, timeout = READ_TIMEOUT_MS): Promise<string> {
    return withTimeout((signal) => this.request(url, { ...init, signal }).then((res) => bodyOf(res)), timeout);
  }

  private davUrl(drive: Drive, path: string): string {
    return drive.webDavUrl + encodePath(path);
  }

  private authHeader(): Record<string, string> {
    const t = this.tokens.currentToken();
    return t ? { Authorization: `Bearer ${t}` } : {};
  }

  async ping(): Promise<void> {
    // Any answer of its own will do, also an error: it only has to be there. Needs no token, so nothing else can hang
    const { status } = await withTimeout(
      (signal) => fetchFromServer(`${this.server}/status.php`, { method: 'HEAD', signal }),
      PING_TIMEOUT_MS,
    );
    if (isServerAway(status)) throw new NetworkError(`HTTP ${status}`);
  }

  async me(): Promise<User> {
    const json = JSON.parse(await this.readText(`${this.server}/graph/v1.0/me`));
    return { displayName: json.displayName ?? json.onPremisesSamAccountName ?? 'You', email: json.mail };
  }

  async drives(): Promise<Drive[]> {
    let text: string;
    try {
      text = await this.readText(`${this.server}/graph/v1.0/me/drives`);
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) {
        text = await this.readText(`${this.server}/graph/v1beta1/me/drives`);
      } else throw e;
    }
    const json = JSON.parse(text) as { value?: GraphDrive[] };
    return (json.value ?? [])
      .filter((d) => d.root?.webDavUrl && d.root.deleted?.state !== 'trashed' && d.driveType !== 'mountpoint')
      .map<Drive>((d) => ({
        id: d.id,
        name: DRIVE_NAMES[d.driveType] ?? d.name,
        type: d.driveType,
        webDavUrl: withoutTrailingSlash(d.root!.webDavUrl!),
        description: d.description,
        quota: d.quota?.used != null ? { used: d.quota.used, total: d.quota.total || undefined } : undefined,
        imageUrl: d.special?.find((s) => s.specialFolder?.name === 'image')?.webDavUrl,
      }));
  }

  async list(drive: Drive, path: string): Promise<Entry[]> {
    const xml = await this.readText(this.davUrl(drive, path), {
      method: 'PROPFIND',
      headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
      body: PROPFIND_BODY,
    });
    return sortEntries(parseListing(xml, drive.webDavUrl, path));
  }

  thumbnail(drive: Drive, entry: Entry, size: number): ImageSource | null {
    if (entry.isDir || !hasPreview(entry.mime)) return null;
    // processor=fit: without it OpenCloud crops to fill the box
    const q = `preview=1&x=${size}&y=${size}&a=1&scalingup=0&processor=fit&c=${encodeURIComponent(entry.etag)}`;
    return {
      uri: `${this.davUrl(drive, entry.path)}?${q}`,
      headers: this.authHeader(),
      cacheKey: `thumb-${entry.fileId || entry.path}-${entry.etag}-${size}`,
    };
  }

  driveImage(drive: Drive, size: number): ImageSource | null {
    if (!drive.imageUrl) return null;
    return {
      uri: `${drive.imageUrl}?preview=1&x=${size}&y=${size}&a=1`,
      headers: this.authHeader(),
      cacheKey: `space-${drive.id}-${drive.imageUrl}-${size}`,
    };
  }

  async mediaSource(drive: Drive, entry: Entry, renew: boolean): Promise<ImageSource> {
    const token = await this.tokens.getToken(renew);
    return { uri: this.davUrl(drive, entry.path), headers: { Authorization: `Bearer ${token}` } };
  }

  async renewImage(source: ImageSource, rejected: boolean): Promise<ImageSource> {
    const used = source.headers?.Authorization;
    let token = await this.tokens.getToken();
    // Only force a new token if the refused one is still the latest: many images can fail at once
    if (rejected && used === `Bearer ${token}`) token = await this.tokens.getToken(true);
    return { ...source, headers: { ...source.headers, Authorization: `Bearer ${token}` } };
  }

  /** Where a download of this version of the file goes; the etag in the path drops stale copies. */
  private cached(entry: Entry): { dir: Directory; file: File; complete: boolean } {
    const dir = new Directory(cacheRoot, cacheFolder(entry), cacheSafe(entry.etag));
    const file = new File(dir, entry.name);
    return { dir, file, complete: file.exists && (entry.size === 0 || file.size === entry.size) };
  }

  /**
   * A copy under another etag that is still good: downloaded after the file was last modified. The
   * etag can change without the content, e.g. shortly after an upload.
   */
  private earlierCopy(entry: Entry, current: Directory): File | null {
    if (!entry.modified) return null;
    for (const version of childrenOf(current.parentDirectory)) {
      const file = new File(version, entry.name);
      if (!file.exists || file.size !== entry.size) continue;
      const downloadedAt = file.info().modificationTime ?? 0;
      if (downloadedAt > entry.modified.getTime() + CLOCK_DIFFERENCE_MS) return file;
    }
    return null;
  }

  cachedCopy(entry: Entry): string | null {
    const { dir, file, complete } = this.cached(entry);
    return complete ? file.uri : (this.earlierCopy(entry, dir)?.uri ?? null);
  }

  cachedAmong(files: readonly Entry[]): Entry[] {
    const folders = new Set(childrenOf(cacheRoot).map((dir) => withoutTrailingSlash(dir.name)));
    return files.filter((file) => folders.has(cacheFolder(file)) && this.cachedCopy(file));
  }

  private deleteCopies(dir: Directory) {
    try {
      for (const version of childrenOf(dir)) version.delete();
    } catch {}
  }

  async download(drive: Drive, entry: Entry, onProgress?: Progress, signal?: AbortSignal): Promise<string> {
    const copy = this.cachedCopy(entry);
    if (copy) return copy;
    const { dir, file: target } = this.cached(entry);
    this.deleteCopies(dir.parentDirectory); // older versions: of no more use

    dir.create({ intermediates: true, idempotent: true });
    return this.fetchInto(drive, entry, target, onProgress, signal);
  }

  async downloadTo(
    drive: Drive,
    entry: Entry,
    dir: string,
    onProgress?: Progress,
    signal?: AbortSignal,
  ): Promise<string> {
    return this.fetchInto(drive, entry, new File(dir, entry.name), onProgress, signal);
  }

  private async fetchInto(
    drive: Drive,
    entry: Entry,
    target: File,
    onProgress?: Progress,
    signal?: AbortSignal,
  ): Promise<string> {
    const token = await this.tokens.getToken();
    const task = File.createDownloadTask(this.davUrl(drive, entry.path), target, {
      // Its own connection each time: downloads don't get the pings from plugins/withLiveConnections, and
      // would go on over a dead one. (OkHttp reads this header itself; HTTP/2 doesn't send it.)
      headers: { Authorization: `Bearer ${token}`, Connection: 'close' },
      signal,
      onProgress: ({ bytesWritten, totalBytes }) => {
        const total = totalBytes > 0 ? totalBytes : entry.size;
        if (total > 0) onProgress?.(Math.min(1, bytesWritten / total));
      },
    });
    const file = await task.downloadAsync().catch((e) => {
      throw transferError(e);
    });
    if (!file) throw new Error('Download was interrupted');
    return file.uri;
  }

  private capabilities: Promise<number | null> | undefined;

  /** How many bytes the server takes at a time, or null if the server doesn't take uploads in parts. */
  private maxPartSize(): Promise<number | null> {
    this.capabilities ??= this.readText(`${this.server}/ocs/v1.php/cloud/capabilities?format=json`)
      .then((text) => {
        const tus = JSON.parse(text)?.ocs?.data?.capabilities?.files?.tus_support;
        if (!tus?.extension?.split(',').includes('creation')) return null;
        return Math.min(MAX_PART_SIZE, tus.max_chunk_size || MAX_PART_SIZE);
      })
      .catch((e) => {
        this.capabilities = undefined; // ask again next time
        if (isNetworkError(e)) throw e;
        return null;
      });
    return this.capabilities;
  }

  /** What is at `path` now, or null. */
  private async stat(drive: Drive, path: string): Promise<Entry | { size: number } | null> {
    try {
      const xml = await this.readText(this.davUrl(drive, path), {
        method: 'PROPFIND',
        headers: { Depth: '0', 'Content-Type': 'application/xml; charset=utf-8' },
        body: PROPFIND_BODY,
      });
      return parseListing(xml, drive.webDavUrl, parentPath(path))[0] ?? { size: -1 };
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) return null;
      throw e;
    }
  }

  private async assertFree(drive: Drive, path: string): Promise<void> {
    if (await this.stat(drive, path)) throw new HttpError(412, 'A file with this name already exists');
  }

  /** Uploads a new file in parts (see tus.ts), going on with an earlier try if there is one. */
  private async uploadInParts(
    drive: Drive,
    dir: string,
    file: LocalFile & { size: number },
    maxPartSize: number,
    onProgress: Progress | undefined,
    { signal, session }: UploadOptions,
    isSecondTry = false,
  ): Promise<void> {
    const path = joinPath(dir, file.name);
    const earlier = await this.findUpload(session?.url, drive, path, file.size, signal);
    if (earlier !== 'complete') {
      const { url, sent } = earlier ?? { url: await this.createUpload(drive, dir, file, signal), sent: 0 };
      session?.save(url);
      try {
        await this.sendParts(url, file, sent, maxPartSize, {
          onProgress,
          signal,
          beforeLast: () => this.assertFree(drive, path),
        });
      } catch (e) {
        const isDamaged = e instanceof UploadDamagedError;
        // Of no more use: under another name, or from the start, it is another upload
        if (isDamaged || e instanceof UploadGoneError || (e instanceof HttpError && e.status === 412)) {
          session?.save(null);
        }
        if (!isDamaged) throw e;
        if (isSecondTry) throw new Error(`${file.name} arrived damaged on the server, twice. Try again later`);
        const again = { signal, session: session && { ...session, url: null } };
        return this.uploadInParts(drive, dir, file, maxPartSize, onProgress, again, true);
      }
    }
    session?.save(null);
    onProgress?.(1);
  }

  /** How far an earlier upload got; null if there is none to go on with. */
  private async findUpload(
    url: string | null | undefined,
    drive: Drive,
    path: string,
    size: number,
    signal?: AbortSignal,
  ): Promise<{ url: string; sent: number } | 'complete' | null> {
    if (!url || url === SENT_WHOLE) return null;
    try {
      return { url, sent: await settledBytes(url, signal) };
    } catch (e) {
      if (!(e instanceof UploadGoneError)) throw e;
      // It may be gone because it was complete, and only the answer got lost
      return (await this.stat(drive, path))?.size === size ? 'complete' : null;
    }
  }

  private async createUpload(
    drive: Drive,
    dir: string,
    file: LocalFile & { size: number },
    signal?: AbortSignal,
  ): Promise<string> {
    await this.assertFree(drive, joinPath(dir, file.name));
    const headers = creationHeaders({ ...file, sha1: await sha1(file.uri) });
    const res = await this.request(this.davUrl(drive, dir), { method: 'POST', headers, signal });
    return new URL(res.headers.get('Location') ?? '', this.server).href;
  }

  private async sendParts(
    url: string,
    file: LocalFile & { size: number },
    from: number,
    maxPartSize: number,
    options: { onProgress?: Progress; signal?: AbortSignal; beforeLast: () => Promise<void> },
  ): Promise<void> {
    const handle = new File(file.uri).open(FileMode.ReadOnly);
    let sent = from;
    let partSize = firstPartSize(maxPartSize);
    try {
      while (sent < file.size) {
        options.onProgress?.(sent / file.size);
        handle.offset = sent;
        const bytes = await handle.readBytes(partSize);
        if (!bytes.length) throw new Error(`${file.name} changed while it was uploaded`);
        const isLast = sent + bytes.length >= file.size;
        if (isLast) await options.beforeLast();
        const start = Date.now();
        try {
          sent = await sendPart(url, sent, bytes, options.signal);
        } catch (e) {
          // Its answer when the checksum is wrong; it has thrown the file away then
          if (isLast && e instanceof HttpError && e.status === 500) throw new UploadDamagedError(e.message);
          throw e;
        }
        partSize = nextPartSize(partSize, Date.now() - start, maxPartSize);
      }
    } finally {
      handle.close();
    }
  }

  async upload(
    drive: Drive,
    dir: string,
    local: LocalFile,
    onProgress?: Progress,
    options: UploadOptions = {},
  ): Promise<void> {
    if (options.replace) return this.sendWhole(drive, dir, local, onProgress, options);
    const size = local.size ?? new File(local.uri).size;
    const maxPartSize = size > UPLOAD_IN_PARTS_FROM ? await this.maxPartSize() : null;
    if (maxPartSize) return this.uploadInParts(drive, dir, { ...local, size }, maxPartSize, onProgress, options);

    const path = joinPath(dir, local.name);
    // An earlier try may have arrived, and only its answer got lost
    if (options.session?.url === SENT_WHOLE && (await this.stat(drive, path))?.size === size) return;
    await this.assertFree(drive, path);
    options.session?.save(SENT_WHOLE);
    await this.sendWhole(drive, dir, local, onProgress, options);
  }

  async keepUploaded(drive: Drive, dir: string, local: LocalFile): Promise<void> {
    if (local.mime.startsWith('image/')) return; // these open as a preview from the server
    try {
      const source = new File(local.uri);
      const entry = await this.stat(drive, joinPath(dir, local.name));
      if (!entry || !('etag' in entry) || entry.size !== source.size) return;
      if (entry.size > Paths.availableDiskSpace * MAX_SHARE_OF_FREE_SPACE) return;
      const { dir: target, file } = this.cached(entry);
      target.create({ intermediates: true, idempotent: true });
      await source.copy(file, { overwrite: true });
    } catch {} // then it is downloaded when it's opened
  }

  /** Uploads a file in one go. */
  private async sendWhole(
    drive: Drive,
    dir: string,
    local: LocalFile,
    onProgress: Progress | undefined,
    { replace, signal }: UploadOptions,
  ): Promise<void> {
    const send = (file: File) =>
      this.put(this.davUrl(drive, joinPath(dir, local.name)), file, {
        // Only create, never replace: a file made elsewhere meanwhile answers 412 instead. Or
        // replace only the version the edit started from: a newer one answers 412 instead.
        headers: {
          'Content-Type': local.mime || 'application/octet-stream',
          ...(replace ? { 'If-Match': `"${replace}"` } : { 'If-None-Match': '*' }),
        },
        signal,
        onProgress,
      });
    try {
      await send(new File(local.uri));
    } catch (e) {
      if (signal?.aborted || (e instanceof HttpError && e.status !== 401)) throw e;
      // content:// URIs from other apps can't always be streamed directly; copy to cache first.
      if (e instanceof HttpError) await this.tokens.getToken(true);
      const tmpDir = new Directory(Paths.cache, 'upload', String(Date.now()));
      tmpDir.create({ intermediates: true, idempotent: true });
      const tmp = new File(tmpDir, local.name);
      try {
        await new File(local.uri).copy(tmp);
        await send(tmp);
      } finally {
        try {
          tmpDir.delete();
        } catch {}
      }
    }
  }

  private async put(
    url: string,
    file: File,
    { headers, signal, onProgress }: { headers: Record<string, string>; signal?: AbortSignal; onProgress?: Progress },
  ): Promise<void> {
    const token = await this.tokens.getToken();
    const result = await file
      .upload(url, {
        httpMethod: 'PUT',
        headers: { ...headers, Authorization: `Bearer ${token}` },
        signal,
        onProgress: ({ bytesSent, totalBytes }) => {
          if (totalBytes > 0) onProgress?.(Math.min(1, bytesSent / totalBytes));
        },
      })
      .catch((e) => {
        throw transferError(e);
      });
    if (result.status === 401) throw new HttpError(401, 'Unauthorized');
    if (result.status >= 300) {
      const msg = /<s:message>([^<]*)</.exec(result.body)?.[1];
      throw new HttpError(result.status, msg || `Upload failed (HTTP ${result.status})`);
    }
  }

  async mkdir(drive: Drive, path: string): Promise<void> {
    await this.request(this.davUrl(drive, path), { method: 'MKCOL' });
  }

  async rename(drive: Drive, entry: Entry, newName: string): Promise<void> {
    const dest = this.davUrl(drive, joinPath(parentPath(entry.path), newName));
    await this.request(this.davUrl(drive, entry.path), {
      method: 'MOVE',
      headers: { Destination: dest, Overwrite: 'F' },
    });
  }

  async copy(drive: Drive, entry: Entry, destDrive: Drive, destPath: string): Promise<void> {
    await this.request(this.davUrl(drive, entry.path), {
      method: 'COPY',
      headers: { Destination: this.davUrl(destDrive, destPath), Overwrite: 'F' },
    });
  }

  async move(drive: Drive, entry: Entry, destDrive: Drive, destPath: string): Promise<void> {
    // Each space is its own storage and the server refuses MOVE between them, so copy and delete.
    if (drive.id !== destDrive.id) {
      await this.copy(drive, entry, destDrive, destPath);
      await this.remove(drive, entry);
      return;
    }
    await this.request(this.davUrl(drive, entry.path), {
      method: 'MOVE',
      headers: { Destination: this.davUrl(destDrive, destPath), Overwrite: 'F' },
    });
  }

  async remove(drive: Drive, entry: Entry): Promise<void> {
    await this.request(this.davUrl(drive, entry.path), { method: 'DELETE' });
  }

  /** The drive's trash bin: /dav/spaces/{id} becomes /dav/spaces/trash-bin/{id}. */
  private trashUrl(drive: Drive, key?: string): string {
    const root = drive.webDavUrl.replace(/\/([^/]+)$/, '/trash-bin/$1');
    return key ? root + encodePath('/' + key) : root;
  }

  async trash(drive: Drive): Promise<TrashItem[]> {
    const xml = await this.readText(this.trashUrl(drive), {
      method: 'PROPFIND',
      headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
      body: TRASH_PROPFIND_BODY,
    });
    return parseTrash(xml);
  }

  async restore(drive: Drive, item: TrashItem, destPath: string): Promise<void> {
    await this.request(this.trashUrl(drive, item.key), {
      method: 'MOVE',
      headers: { Destination: this.davUrl(drive, destPath), Overwrite: 'F' },
    });
  }

  async purge(drive: Drive, item: TrashItem | null): Promise<void> {
    await this.request(this.trashUrl(drive, item?.key), { method: 'DELETE' });
  }

  async search(query: string, drive?: Drive, path?: string): Promise<SearchResult[]> {
    // OpenCloud REPORT scopes by space (URL) but not by subfolder — filter that client-side.
    const url = drive ? drive.webDavUrl : `${this.server}/dav/spaces`;
    // Full-text search can take a while on the server: a longer limit than other reads
    const xml = await this.readText(
      url,
      {
        method: 'REPORT',
        headers: { 'Content-Type': 'application/xml; charset=utf-8' },
        body: searchRequestBody(query),
      },
      30_000,
    );
    let results = parseSearchResults(xml);
    if (path && path !== '/') {
      const prefix = path + '/';
      results = results.filter((r) => r.path === path || r.path.startsWith(prefix));
    }
    return results;
  }
}
