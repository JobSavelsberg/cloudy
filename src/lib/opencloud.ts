import { Directory, File, Paths } from 'expo-file-system';

import { encodePath, joinPath, parentPath } from './paths';
import {
  type Client,
  type Drive,
  type Entry,
  HttpError,
  type ImageSource,
  type LocalFile,
  type Progress,
  type SearchResult,
  type TrashItem,
  type User,
} from './types';
import { PROPFIND_BODY, parseListing, parseSearchResults, parseTrash, searchBody, sortEntries, TRASH_PROPFIND_BODY } from './webdav';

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

/** Lets the server generate a preview for these types. */
function hasPreview(mime: string): boolean {
  return mime.startsWith('image/') || mime === 'application/pdf';
}

function cacheSafe(s: string): string {
  return s.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'x';
}

export class OpenCloudClient implements Client {
  readonly isDemo = false;

  constructor(
    readonly server: string,
    private tokens: TokenSource,
  ) {}

  private async request(url: string, init: RequestInit = {}, retried = false): Promise<Response> {
    const token = await this.tokens.getToken(retried);
    const res = await fetch(url, {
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

  private davUrl(drive: Drive, path: string): string {
    return drive.webDavUrl + encodePath(path);
  }

  private authHeader(): Record<string, string> {
    const t = this.tokens.currentToken();
    return t ? { Authorization: `Bearer ${t}` } : {};
  }

  async me(): Promise<User> {
    const res = await this.request(`${this.server}/graph/v1.0/me`);
    const json = await res.json();
    return { displayName: json.displayName ?? json.onPremisesSamAccountName ?? 'You', email: json.mail };
  }

  async drives(): Promise<Drive[]> {
    let res: Response;
    try {
      res = await this.request(`${this.server}/graph/v1.0/me/drives`);
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) {
        res = await this.request(`${this.server}/graph/v1beta1/me/drives`);
      } else throw e;
    }
    const json = (await res.json()) as { value?: GraphDrive[] };
    return (json.value ?? [])
      .filter((d) => d.root?.webDavUrl && d.root.deleted?.state !== 'trashed' && d.driveType !== 'mountpoint')
      .map<Drive>((d) => ({
        id: d.id,
        name: d.driveType === 'personal' ? 'Personal' : d.driveType === 'virtual' ? 'Shared with me' : d.name,
        type: d.driveType,
        webDavUrl: d.root!.webDavUrl!.replace(/\/+$/, ''),
        description: d.description,
        quota: d.quota?.used != null ? { used: d.quota.used, total: d.quota.total || undefined } : undefined,
        imageUrl: d.special?.find((s) => s.specialFolder?.name === 'image')?.webDavUrl,
      }));
  }

  async list(drive: Drive, path: string): Promise<Entry[]> {
    const res = await this.request(this.davUrl(drive, path), {
      method: 'PROPFIND',
      headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
      body: PROPFIND_BODY,
    });
    return sortEntries(parseListing(await res.text(), drive.webDavUrl, path));
  }

  thumbnail(drive: Drive, entry: Entry, size: number): ImageSource | null {
    if (entry.isDir || !hasPreview(entry.mime)) return null;
    const q = `preview=1&x=${size}&y=${size}&a=1&scalingup=0&c=${encodeURIComponent(entry.etag)}`;
    return {
      uri: `${this.davUrl(drive, entry.path)}?${q}`,
      headers: this.authHeader(),
      cacheKey: `thumb-${entry.fileId || entry.path}-${entry.etag}-${size}`,
    };
  }

  spaceImage(drive: Drive, size: number): ImageSource | null {
    if (!drive.imageUrl) return null;
    return {
      uri: `${drive.imageUrl}?preview=1&x=${size}&y=${size}&a=1`,
      headers: this.authHeader(),
      cacheKey: `space-${drive.id}-${drive.imageUrl}-${size}`,
    };
  }

  /** Where a download of this version of the file goes; the etag in the path drops stale copies. */
  private cached(entry: Entry): { dir: Directory; file: File; complete: boolean } {
    const dir = new Directory(Paths.cache, 'files', cacheSafe(entry.fileId || entry.path), cacheSafe(entry.etag));
    const file = new File(dir, entry.name);
    return { dir, file, complete: file.exists && (entry.size === 0 || file.size === entry.size) };
  }

  async download(drive: Drive, entry: Entry, onProgress?: Progress): Promise<string> {
    const { dir, file: target, complete } = this.cached(entry);
    if (complete) return target.uri;

    dir.create({ intermediates: true, idempotent: true });
    return this.fetchInto(drive, entry, target, onProgress);
  }

  async downloadTo(drive: Drive, entry: Entry, dir: string, onProgress?: Progress): Promise<string> {
    return this.fetchInto(drive, entry, new File(dir, entry.name), onProgress);
  }

  private async fetchInto(drive: Drive, entry: Entry, target: File, onProgress?: Progress): Promise<string> {
    const token = await this.tokens.getToken();
    const task = File.createDownloadTask(this.davUrl(drive, entry.path), target, {
      headers: { Authorization: `Bearer ${token}` },
      onProgress: ({ bytesWritten, totalBytes }) => {
        const total = totalBytes > 0 ? totalBytes : entry.size;
        if (total > 0) onProgress?.(Math.min(1, bytesWritten / total));
      },
    });
    const file = await task.downloadAsync();
    if (!file) throw new Error('Download was interrupted');
    return file.uri;
  }

  async upload(drive: Drive, dir: string, local: LocalFile, onProgress?: Progress): Promise<void> {
    const url = this.davUrl(drive, joinPath(dir, local.name));
    const doUpload = async (file: File) => {
      const token = await this.tokens.getToken();
      const result = await file.upload(url, {
        httpMethod: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': local.mime || 'application/octet-stream',
          // Only create, never replace: a file made elsewhere meanwhile answers 412 instead
          'If-None-Match': '*',
        },
        onProgress: ({ bytesSent, totalBytes }) => {
          if (totalBytes > 0) onProgress?.(Math.min(1, bytesSent / totalBytes));
        },
      });
      if (result.status === 401) throw new HttpError(401, 'Unauthorized');
      if (result.status >= 300) {
        const msg = /<s:message>([^<]*)</.exec(result.body)?.[1];
        throw new HttpError(result.status, msg || `Upload failed (HTTP ${result.status})`);
      }
    };

    try {
      await doUpload(new File(local.uri));
    } catch (e) {
      if (e instanceof HttpError && e.status !== 401) throw e;
      // content:// URIs from other apps can't always be streamed directly; copy to cache first.
      if (e instanceof HttpError && e.status === 401) await this.tokens.getToken(true);
      const tmpDir = new Directory(Paths.cache, 'upload', String(Date.now()));
      tmpDir.create({ intermediates: true, idempotent: true });
      const tmp = new File(tmpDir, local.name);
      try {
        await new File(local.uri).copy(tmp);
        await doUpload(tmp);
      } finally {
        try {
          tmpDir.delete();
        } catch {}
      }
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
    const res = await this.request(this.trashUrl(drive), {
      method: 'PROPFIND',
      headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
      body: TRASH_PROPFIND_BODY,
    });
    return parseTrash(await res.text());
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
    const res = await this.request(url, {
      method: 'REPORT',
      headers: { 'Content-Type': 'application/xml; charset=utf-8' },
      body: searchBody(query),
    });
    let results = parseSearchResults(await res.text());
    if (path && path !== '/') {
      const prefix = path + '/';
      results = results.filter((r) => r.path === path || r.path.startsWith(prefix));
    }
    return results;
  }
}
