import { useSyncExternalStore } from 'react';
import { Alert } from 'react-native';

import { DEMO_SERVER } from '@/shared/config';
import { baseName, joinPath, parentPath } from '@/shared/paths';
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
  type UploadOptions,
  type User,
} from './types';
import { sortEntries } from './webdav';

/** In-memory fake server, used for "demo" sign-ins and for UI work without a server. */

/** Settings → "Pretend to be offline": the demo server acts unreachable, to try offline browsing. */
let pretendDisconnected = false;
const disconnectedListeners = new Set<() => void>();
export function setDemoDisconnected(value: boolean) {
  pretendDisconnected = value;
  disconnectedListeners.forEach((l) => l());
}
export function useDemoDisconnected(): boolean {
  return useSyncExternalStore(
    (l) => {
      disconnectedListeners.add(l);
      return () => disconnectedListeners.delete(l);
    },
    () => pretendDisconnected,
  );
}
function unreachable() {
  if (pretendDisconnected) throw new TypeError('Network request failed');
}

const day = 86_400_000;
const ago = (days: number) => Date.now() - days * day;

/** `mtime` is a timestamp in ms, so items made while the app runs get the real time. */
type Node = { size?: number; mime?: string; mtime: number; children?: Record<string, Node> };

const dir = (children: Record<string, Node>, ageDays = 3): Node => ({ children, mtime: ago(ageDays) });
const file = (size: number, mime: string, ageDays = 5): Node => ({ size, mime, mtime: ago(ageDays) });

const TREES: Record<string, Node> = {
  personal: dir({
    Documents: dir({
      // Deep on purpose, to show how long paths look in the breadcrumbs
      Work: dir({
        Northwind: dir({
          '2026': dir({
            Invoices: dir({
              'Invoice 031.docx': file(
                48_000,
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                6,
              ),
              'Invoice 032.docx': file(
                51_000,
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                2,
              ),
            }),
            'Kickoff notes.md': file(3_100, 'text/markdown', 20),
          }),
        }),
      }),
      'Rental contract.pdf': file(1_840_000, 'application/pdf', 40),
      'Tax return 2025.pdf': file(612_000, 'application/pdf', 200),
      'Notes.md': file(4_200, 'text/markdown', 1),
    }),
    Music: dir({
      Stems: dir({
        'Bass.wav': file(48_200_000, 'audio/wav', 12),
        'Keys.wav': file(51_700_000, 'audio/wav', 12),
        'Drums.wav': file(49_900_000, 'audio/wav', 12),
      }),
      'Sketch 14 – final.flac': file(38_400_000, 'audio/flac', 2),
      'Sketch 15.als': file(210_000, 'application/octet-stream', 0.2),
    }),
    Photos: dir({
      'Beach.jpg': file(3_400_000, 'image/jpeg', 30),
      'Dunes.jpg': file(2_900_000, 'image/jpeg', 31),
      'Studio.jpg': file(4_100_000, 'image/jpeg', 8),
      'Bike.heic': file(1_700_000, 'image/heic', 60),
      'Sunset.png': file(6_200_000, 'image/png', 90),
      'Clip.mp4': file(84_000_000, 'video/mp4', 14),
    }),
    'Budget 2027.xlsx': file(38_000, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 4),
    'homelab.tar.gz': file(12_800_000, 'application/gzip', 18),
    'README.txt': file(900, 'text/plain', 100),
  }),
  band: dir({
    Rehearsals: dir({ '2026-12-10.m4a': file(22_000_000, 'audio/mp4', 8) }),
    Artwork: dir({ 'Cover v3.png': file(5_100_000, 'image/png', 6) }),
    'Setlist.pdf': file(80_000, 'application/pdf', 3),
  }),
  homelab: dir({
    'docker-compose.yml': file(6_400, 'text/yaml', 2),
    'opencloud.yaml': file(1_900, 'text/yaml', 2),
    // Long on purpose: a folder that scrolls
    Backups: dir(
      Object.fromEntries(
        Array.from({ length: 24 }, (_, i) => [
          `nightly-${String(24 - i).padStart(2, '0')}`,
          dir({ 'opencloud.tar.zst': file(410_000_000 + i * 3_000_000, 'application/zstd', i + 1) }, i + 1),
        ]),
      ),
      1,
    ),
  }),
  shares: dir({
    'Holiday 2027': dir({ 'Flights.pdf': file(220_000, 'application/pdf', 1) }),
  }),
};

const DRIVES: Drive[] = [
  {
    id: 'personal',
    name: 'Personal',
    type: 'personal',
    webDavUrl: 'demo://personal',
    quota: { used: 2_254_000_000, total: 50_000_000_000 },
  },
  { id: 'band', name: 'Band', type: 'project', webDavUrl: 'demo://band', description: 'Rehearsals and artwork' },
  { id: 'homelab', name: 'Homelab', type: 'project', webDavUrl: 'demo://homelab', description: 'Configs and backups' },
  { id: 'shares', name: 'Shared with me', type: 'virtual', webDavUrl: 'demo://shares' },
];

type Trashed = { item: TrashItem; node: Node };

let nextKey = 1;
function trashed(originalPath: string, node: Node, ageDays: number): Trashed {
  return {
    item: {
      key: String(nextKey++),
      name: baseName(originalPath),
      originalPath,
      isDir: !!node.children,
      size: node.size ?? 0,
      deleted: new Date(ago(ageDays)),
    },
    node,
  };
}

const TRASH: Record<string, Trashed[]> = {
  personal: [
    trashed('/Documents/Old CV.pdf', file(184_000, 'application/pdf', 400), 2),
    trashed('/Photos/Blurry', dir({ 'IMG_0001.jpg': file(2_400_000, 'image/jpeg', 90) }), 6),
    trashed('/Notes from 2019.txt', file(3_200, 'text/plain', 2000), 21),
  ],
};

function find(drive: Drive, path: string): Node | undefined {
  let node: Node | undefined = TREES[drive.id];
  for (const part of path.split('/').filter(Boolean)) node = node?.children?.[part];
  return node;
}

function hue(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
}

/** A soft two-colour gradient as an SVG data URI, standing in for photos. */
function fakePhoto(seed: string): string {
  const h = hue(seed);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${h},70%,72%)"/><stop offset="1" stop-color="hsl(${(h + 50) % 360},60%,42%)"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><circle cx="72" cy="30" r="12" fill="hsl(${(h + 20) % 360},90%,88%)"/><path d="M0 78 Q30 58 55 72 T100 66 V100 H0Z" fill="hsl(${(h + 70) % 360},40%,30%)" opacity=".7"/></svg>`;
  // base64, not ;utf8: expo-image on Android decodes every data URI as base64
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class DemoClient implements Client {
  readonly server = DEMO_SERVER;
  readonly isDemo = true;

  async me(): Promise<User> {
    return { displayName: 'Demo User', email: 'demo@example.com' };
  }

  async drives(): Promise<Drive[]> {
    unreachable();
    await sleep(250);
    return DRIVES;
  }

  async list(drive: Drive, path: string): Promise<Entry[]> {
    await sleep(300);
    unreachable();
    const node = find(drive, path);
    if (!node?.children) throw new HttpError(404, 'Folder not found');
    return sortEntries(
      Object.entries(node.children).map(([name, n]) => ({
        name,
        path: joinPath(path, name),
        isDir: !!n.children,
        size: n.size ?? Object.values(n.children ?? {}).reduce((s, c) => s + (c.size ?? 0), 0),
        modified: new Date(n.mtime),
        mime: n.children ? 'inode/directory' : (n.mime ?? 'application/octet-stream'),
        etag: String(n.mtime),
        fileId: `${drive.id}:${path}/${name}`,
        permissions: 'RDNVWCK',
      })),
    );
  }

  thumbnail(_drive: Drive, entry: Entry): ImageSource | null {
    if (!/^image\/(jpeg|png)/.test(entry.mime)) return null;
    return { uri: fakePhoto(entry.name) };
  }

  async renewImage(source: ImageSource): Promise<ImageSource> {
    return source;
  }

  driveImage(drive: Drive): ImageSource | null {
    return drive.type === 'project' ? { uri: fakePhoto(drive.name) } : null;
  }

  async download(drive: Drive, entry: Entry, onProgress?: Progress): Promise<string> {
    unreachable();
    // Slower than a real small file, so the progress ring is visible
    for (let i = 1; i <= 20; i++) {
      await sleep(60);
      onProgress?.(i / 20);
    }
    Alert.alert('Demo mode', `“${entry.name}” would open in another app now.`);
    throw new DemoOpenSkipped();
  }

  /** Pretends: there is no file to fetch, so the copy is never there and opening it still shows the demo message. */
  async ping(): Promise<void> {
    unreachable();
  }

  async downloadTo(_drive: Drive, entry: Entry, dir: string, onProgress?: Progress): Promise<string> {
    unreachable();
    for (let i = 1; i <= 20; i++) {
      await sleep(60);
      unreachable();
      onProgress?.(i / 20);
    }
    return `${dir.replace(/\/$/, '')}/${encodeURIComponent(entry.name)}`;
  }

  async mediaSource(): Promise<ImageSource | null> {
    return null;
  }

  cachedCopy(): string | null {
    return null;
  }

  cachedAmong(): Entry[] {
    return [];
  }

  async keepUploaded(): Promise<void> {}

  async upload(
    drive: Drive,
    dirPath: string,
    local: LocalFile,
    onProgress?: Progress,
    options?: UploadOptions,
  ): Promise<void> {
    for (let i = 1; i <= 10; i++) {
      await sleep(120);
      unreachable();
      onProgress?.(i / 10);
    }
    const node = find(drive, dirPath);
    const existing = node?.children?.[local.name];
    if (options?.replace) {
      if (!existing || String(existing.mtime) !== options.replace)
        throw new HttpError(412, 'The file changed on the server');
      node!.children![local.name] = { ...existing, size: local.size ?? existing.size, mtime: Date.now() };
      return;
    }
    if (existing) throw new HttpError(412, 'A file with this name already exists');
    if (node?.children) node.children[local.name] = file(local.size ?? 1000, local.mime, 0);
  }

  async mkdir(drive: Drive, path: string): Promise<void> {
    const node = find(drive, parentPath(path));
    if (!node?.children) throw new HttpError(409, 'Parent folder not found');
    if (node.children[baseName(path)]) throw new HttpError(405, 'That name is already taken');
    node.children[baseName(path)] = dir({}, 0);
  }

  async rename(drive: Drive, entry: Entry, newName: string): Promise<void> {
    const node = find(drive, parentPath(entry.path));
    if (!node?.children) return;
    node.children[newName] = node.children[entry.name];
    delete node.children[entry.name];
  }

  async copy(drive: Drive, entry: Entry, destDrive: Drive, destPath: string): Promise<void> {
    await sleep(300);
    const node = find(drive, entry.path);
    const target = find(destDrive, parentPath(destPath));
    if (!node || !target?.children) throw new Error('Folder not found');
    if (target.children[baseName(destPath)]) throw new Error('That name is already taken');
    target.children[baseName(destPath)] = JSON.parse(JSON.stringify(node));
  }

  async move(drive: Drive, entry: Entry, destDrive: Drive, destPath: string): Promise<void> {
    await this.copy(drive, entry, destDrive, destPath);
    const parent = find(drive, parentPath(entry.path));
    if (parent?.children) delete parent.children[entry.name];
  }

  async remove(drive: Drive, entry: Entry): Promise<void> {
    const parent = find(drive, parentPath(entry.path));
    const node = parent?.children?.[entry.name];
    if (!parent?.children || !node) return;
    delete parent.children[entry.name];
    TRASH[drive.id] = [trashed(entry.path, node, 0), ...(TRASH[drive.id] ?? [])];
  }

  async trash(drive: Drive): Promise<TrashItem[]> {
    await sleep(300);
    return (TRASH[drive.id] ?? []).map((t) => t.item);
  }

  async restore(drive: Drive, item: TrashItem, destPath: string): Promise<void> {
    await sleep(300);
    const bin = TRASH[drive.id] ?? [];
    const t = bin.find((x) => x.item.key === item.key);
    const parent = find(drive, parentPath(destPath));
    if (!t) throw new Error('Not in the trash bin');
    if (!parent?.children) throw new Error('Folder not found');
    if (parent.children[baseName(destPath)]) throw new Error('That name is already taken');
    parent.children[baseName(destPath)] = t.node;
    bin.splice(bin.indexOf(t), 1);
  }

  async purge(drive: Drive, item: TrashItem | null): Promise<void> {
    await sleep(300);
    TRASH[drive.id] = item ? (TRASH[drive.id] ?? []).filter((t) => t.item.key !== item.key) : [];
  }

  async search(query: string, drive?: Drive, path?: string): Promise<SearchResult[]> {
    unreachable();
    await sleep(300);
    const q = query.toLowerCase();
    const results: SearchResult[] = [];
    for (const d of DRIVES) {
      if (drive && drive.id !== d.id) continue;
      const startPath = path ?? '/';
      const node = find(d, startPath);
      if (node?.children) collectMatches(d.id, startPath, node.children, q, results);
    }
    return results;
  }
}

function collectMatches(
  driveId: string,
  dir: string,
  children: Record<string, Node>,
  query: string,
  out: SearchResult[],
) {
  for (const [name, node] of Object.entries(children)) {
    const path = dir === '/' ? '/' + name : dir + '/' + name;
    if (name.toLowerCase().includes(query)) {
      out.push({
        name,
        path,
        isDir: !!node.children,
        size: node.size ?? 0,
        modified: new Date(node.mtime),
        mime: node.children ? 'inode/directory' : (node.mime ?? 'application/octet-stream'),
        etag: String(node.mtime),
        fileId: `${driveId}:${path}`,
        permissions: 'RDNVWCK',
        driveId,
      });
    }
    if (node.children) collectMatches(driveId, path, node.children, query, out);
  }
}

/** Thrown by the demo client where a real client would hand a file to another app. */
export class DemoOpenSkipped extends Error {}
