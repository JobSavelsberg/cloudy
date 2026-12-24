/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { File } from 'expo-file-system';

import {
  clearOffline,
  dropOffline,
  getFolderProgress,
  keepOffline,
  offlineCopyUri,
  syncAllOffline,
  syncOffline,
} from './offline';
import { clearCaches } from '@/store/data';
import type { Client, Drive, Entry } from '@/api/types';

const drive: Drive = { id: 'd1', name: 'Personal', type: 'personal', webDavUrl: 'https://cloud.example.com/dav' };

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/';

/** A file, or a folder if `isDir`. The id stays the same when it is renamed, as on the server. */
function item(path: string, etag = 'v1', { isDir = false, id = path } = {}): Entry {
  return { path, name: nameOf(path), etag, isDir, fileId: id, size: 10, mime: isDir ? '' : 'text/plain' } as Entry;
}
const dir = (path: string, etag = 'v1', id = path) => item(path, etag, { isDir: true, id });

/** A server holding `items`, which a test can change. Records what is listed and downloaded. */
function fakeServer(items: Entry[]) {
  const server = {
    items,
    listed: [] as string[],
    downloaded: [] as string[],
    /** Paths whose download fails. */
    broken: new Set<string>(),
    offline: false,
    onDownload: undefined as ((entry: Entry) => void) | undefined,
    client: {
      server: 'https://cloud.example.com',
      isDemo: false,
      drives: async () => [drive],
      async list(_drive: Drive, path: string) {
        if (server.offline) throw new TypeError('Network request failed');
        server.listed.push(path);
        return server.items.filter((e) => e.path !== '/' && parentOf(e.path) === path);
      },
      async downloadTo(_drive: Drive, entry: Entry, to: string, onProgress?: (p: number) => void) {
        server.onDownload?.(entry);
        if (server.offline || server.broken.has(entry.path)) throw new TypeError('Network request failed');
        const file = new File(to, entry.name);
        file.writeSync(`${entry.path}@${entry.etag}`);
        server.downloaded.push(entry.path);
        onProgress?.(1);
        return file.uri;
      },
    } as unknown as Client,
  };
  return server;
}

/** What the phone holds for an entry, or null. */
function contentOf(client: Client, entry: Entry): string | null {
  const uri = offlineCopyUri(client, drive, entry);
  return uri && new File(uri).textSync();
}

/** Lets downloads started in the background finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

afterEach(async () => {
  await settle();
  clearOffline();
  clearCaches();
});

describe('keeping a folder', () => {
  const tree = () => [dir('/A'), item('/A/1.txt'), dir('/A/B'), item('/A/B/2.txt'), item('/other.txt')];

  test('downloads everything in it, subfolders too, and nothing outside it', async () => {
    const server = fakeServer(tree());
    await keepOffline(server.client, drive, server.items[0]);
    assert.deepEqual(server.downloaded, ['/A/1.txt', '/A/B/2.txt']);
    assert.equal(contentOf(server.client, server.items[3]), '/A/B/2.txt@v1');
    assert.equal(contentOf(server.client, server.items[4]), null);
  });

  test('reports progress up to the whole folder', async () => {
    const server = fakeServer(tree());
    const seen: number[] = [];
    await keepOffline(server.client, drive, { ...server.items[0], size: 20 }, (p) => seen.push(p));
    assert.deepEqual(seen, [0.5, 1]);
  });

  test('turning it off deletes its copies, but not a file also kept on its own', async () => {
    const server = fakeServer(tree());
    const [folder, one, , two] = server.items;
    await keepOffline(server.client, drive, one);
    await keepOffline(server.client, drive, folder);
    dropOffline(server.client, drive, folder);
    assert.equal(contentOf(server.client, one), '/A/1.txt@v1');
    assert.equal(contentOf(server.client, two), null);
  });

  test('turned off while it downloads: stops, and keeps nothing of it', async () => {
    const server = fakeServer(tree());
    const [folder, one, , two] = server.items;
    await keepOffline(server.client, drive, one);
    server.onDownload = () => dropOffline(server.client, drive, folder);
    server.items.push(item('/A/3.txt'));
    await keepOffline(server.client, drive, folder);
    assert.deepEqual(server.downloaded, ['/A/1.txt', '/A/B/2.txt']);
    assert.equal(contentOf(server.client, one), '/A/1.txt@v1');
    assert.equal(contentOf(server.client, two), null);
  });
});

describe('a first download that lost its connection', () => {
  const tree = () => [{ ...dir('/A'), size: 20 }, item('/A/1.txt'), item('/A/2.txt')];

  test('goes on when the next listing loads, even if everything was synced before', async () => {
    const server = fakeServer(tree());
    await syncAllOffline(server.client); // as at the start of the app
    server.broken.add('/A/2.txt');
    await assert.rejects(keepOffline(server.client, drive, server.items[0]));
    await settle();
    assert.equal(contentOf(server.client, server.items[2]), null);
    server.broken.clear();
    server.downloaded = [];
    await syncAllOffline(server.client);
    assert.deepEqual(server.downloaded, ['/A/2.txt']);
    assert.equal(contentOf(server.client, server.items[2]), '/A/2.txt@v1');
  });

  test('shows its progress when it goes on, and stops when it is done', async () => {
    const server = fakeServer(tree());
    server.broken.add('/A/2.txt');
    await assert.rejects(keepOffline(server.client, drive, server.items[0]));
    await settle();
    assert.deepEqual(getFolderProgress(), {});
    server.broken.clear();
    let during: number[] = [];
    server.onDownload = () => (during = Object.values(getFolderProgress()));
    await syncAllOffline(server.client);
    assert.deepEqual(during, [0.5]);
    assert.deepEqual(getFolderProgress(), {});
  });
});

describe('syncing all offline folders', () => {
  test('fetches changed files, drops removed ones, and skips unchanged subfolders', async () => {
    const server = fakeServer([
      dir('/A'),
      item('/A/changes.txt'),
      item('/A/goes.txt'),
      dir('/A/Same'),
      item('/A/Same/stays.txt'),
      dir('/A/Same/Deep'),
      item('/A/Same/Deep/too.txt'),
      dir('/A/New'),
    ]);
    const [folder, , goes, , stays, , too] = server.items;
    await keepOffline(server.client, drive, folder);
    server.items = [
      dir('/A', 'v2'),
      item('/A/changes.txt', 'v2'),
      dir('/A/Same'),
      stays,
      dir('/A/Same/Deep'),
      too,
      dir('/A/New', 'v2'),
      item('/A/New/added.txt'),
    ];
    server.listed = [];
    server.downloaded = [];
    await syncAllOffline(server.client);
    assert.deepEqual(server.downloaded, ['/A/changes.txt', '/A/New/added.txt']);
    assert.deepEqual(server.listed, ['/A', '/A/New']);
    assert.equal(contentOf(server.client, server.items[1]), '/A/changes.txt@v2');
    assert.equal(contentOf(server.client, goes), null);
    assert.equal(contentOf(server.client, stays), '/A/Same/stays.txt@v1');
    assert.equal(contentOf(server.client, too), '/A/Same/Deep/too.txt@v1');
  });

  test('a failed sync keeps every copy, and the next call tries again', async () => {
    const server = fakeServer([dir('/A'), item('/A/1.txt'), item('/A/2.txt')]);
    const [folder, one, two] = server.items;
    await keepOffline(server.client, drive, folder);
    const newer = item('/A/2.txt', 'v2');
    server.items = [folder, one, newer];
    server.broken.add('/A/2.txt');
    await syncAllOffline(server.client);
    assert.equal(contentOf(server.client, one), '/A/1.txt@v1');
    assert.equal(contentOf(server.client, two), '/A/2.txt@v1');
    server.broken.clear();
    await syncAllOffline(server.client);
    assert.equal(contentOf(server.client, newer), '/A/2.txt@v2');
  });

  test('with no connection nothing is lost', async () => {
    const server = fakeServer([dir('/A'), item('/A/1.txt')]);
    await keepOffline(server.client, drive, server.items[0]);
    server.offline = true;
    await syncAllOffline(server.client);
    assert.equal(contentOf(server.client, server.items[1]), '/A/1.txt@v1');
  });
});

describe('a fresh listing', () => {
  test('fetches a new version of a kept file, and leaves other files alone', async () => {
    const server = fakeServer([item('/kept.txt'), item('/other.txt')]);
    await keepOffline(server.client, drive, server.items[0]);
    const newer = item('/kept.txt', 'v2');
    syncOffline(server.client, drive, '/', [newer, server.items[1]]);
    await settle();
    assert.deepEqual(server.downloaded, ['/kept.txt', '/kept.txt']);
    assert.equal(contentOf(server.client, newer), '/kept.txt@v2');
  });

  test('keeps the old version while the new one cannot be downloaded', async () => {
    const server = fakeServer([item('/kept.txt')]);
    await keepOffline(server.client, drive, server.items[0]);
    server.offline = true;
    syncOffline(server.client, drive, '/', [item('/kept.txt', 'v2')]);
    await settle();
    assert.equal(contentOf(server.client, server.items[0]), '/kept.txt@v1');
  });

  test('drops the copy of a file that is gone', async () => {
    const server = fakeServer([item('/kept.txt'), item('/Sub/safe.txt')]);
    await keepOffline(server.client, drive, server.items[0]);
    await keepOffline(server.client, drive, server.items[1]);
    syncOffline(server.client, drive, '/', []);
    assert.equal(contentOf(server.client, server.items[0]), null);
    // In a subfolder, which this listing says nothing about
    assert.equal(contentOf(server.client, server.items[1]), '/Sub/safe.txt@v1');
  });

  test('fetches a copy again that disappeared from storage', async () => {
    const server = fakeServer([item('/kept.txt')]);
    await keepOffline(server.client, drive, server.items[0]);
    new File(offlineCopyUri(server.client, drive, server.items[0])!).delete();
    syncOffline(server.client, drive, '/', server.items);
    await settle();
    assert.equal(contentOf(server.client, server.items[0]), '/kept.txt@v1');
  });

  test('a renamed file keeps its copy without a new download', async () => {
    const server = fakeServer([item('/old.txt', 'v1', { id: 'f1' })]);
    await keepOffline(server.client, drive, server.items[0]);
    const renamed = item('/new.txt', 'v1', { id: 'f1' });
    syncOffline(server.client, drive, '/', [renamed]);
    await settle();
    assert.deepEqual(server.downloaded, ['/old.txt']);
    assert.equal(contentOf(server.client, renamed), '/old.txt@v1');
    // It is known under its new place: gone from the root no longer means gone
    syncOffline(server.client, drive, '/', []);
    assert.equal(contentOf(server.client, renamed), null);
  });

  test('a renamed offline folder takes its copies along', async () => {
    const server = fakeServer([dir('/Old', 'v1', 'folder'), item('/Old/1.txt', 'v1', { id: 'f1' })]);
    await keepOffline(server.client, drive, server.items[0]);
    server.items = [dir('/New', 'v1', 'folder'), item('/New/1.txt', 'v1', { id: 'f1' })];
    syncOffline(server.client, drive, '/', [server.items[0]]);
    server.listed = [];
    await syncAllOffline(server.client);
    assert.deepEqual(server.downloaded, ['/Old/1.txt']);
    assert.deepEqual(server.listed, ['/New']);
    assert.equal(contentOf(server.client, server.items[1]), '/Old/1.txt@v1');
  });

  test('fetches new files in an offline folder', async () => {
    const server = fakeServer([dir('/A'), item('/A/1.txt')]);
    await keepOffline(server.client, drive, server.items[0]);
    const added = item('/A/2.txt');
    syncOffline(server.client, drive, '/A', [server.items[1], added]);
    await settle();
    assert.equal(contentOf(server.client, added), '/A/2.txt@v1');
  });
});
