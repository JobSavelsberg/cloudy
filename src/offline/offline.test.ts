/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { File } from 'expo-file-system';

import {
  clearOffline,
  dropOffline,
  getFirstDownloads,
  isUnfinished,
  keepOffline,
  offlineCopyUri,
  syncAll,
  syncListing,
} from './offline';
import { OfflineSync } from './offlineSync';
import { checkConnection, clearCaches, isDisconnected, listingQuery, queryClient } from '@/store/data';
import { type Client, type Drive, type Entry, HttpError } from '@/api/types';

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
      async ping() {
        if (server.offline) throw new TypeError('Network request failed');
      },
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
  if (isDisconnected()) await checkConnection(fakeServer([]).client);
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

  test('shows how far the whole folder is, and nothing once it is done', async () => {
    const server = fakeServer(tree());
    const seen: number[] = [];
    server.onDownload = () => seen.push(...Object.values(getFirstDownloads()).map((d) => d.progress));
    await keepOffline(server.client, drive, { ...server.items[0], size: 20 });
    assert.deepEqual(seen, [0, 0.5]);
    assert.deepEqual(getFirstDownloads(), {});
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

  test('turned off and on again while it downloads: ends up complete', async () => {
    const server = fakeServer(tree());
    const [folder, one, , two] = server.items;
    let again: Promise<void> | undefined;
    server.onDownload = (entry) => {
      if (entry.path !== '/A/B/2.txt' || again) return;
      dropOffline(server.client, drive, folder);
      again = new Promise((resolve) => setTimeout(resolve, 2)).then(() => keepOffline(server.client, drive, folder));
    };
    await keepOffline(server.client, drive, folder);
    await again;
    assert.equal(contentOf(server.client, one), '/A/1.txt@v1');
    assert.equal(contentOf(server.client, two), '/A/B/2.txt@v1');
  });
});

/** The service that keeps offline files up to date, as it runs while signed in; retries after 10 ms. */
describe('OfflineSync', () => {
  const problems: string[] = [];
  let sync: OfflineSync | undefined;
  const startSync = async (client: Client, retryMs = 10) => {
    problems.length = 0;
    sync = new OfflineSync(client, (name) => problems.push(name), [retryMs]);
    sync.start();
    await settle();
    return sync;
  };
  afterEach(() => sync?.stop());
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  /** A screen showing a folder, fetched from the server. */
  const openFolder = async (client: Client, path: string) => {
    await queryClient.query({ ...listingQuery(client, drive, path), staleTime: 0 });
    await settle();
  };
  const tree = () => [{ ...dir('/A'), size: 20 }, item('/A/1.txt'), item('/A/2.txt'), item('/single.txt')];

  test('a folder that lost its connection halfway goes on by itself, keeping its progress meanwhile', async () => {
    const server = fakeServer(tree());
    const service = await startSync(server.client);
    server.broken.add('/A/2.txt');
    await service.keep(drive, server.items[0]);
    assert.deepEqual(Object.values(getFirstDownloads()), [{ progress: 0.5, isRunning: false }]);
    const during: boolean[] = [];
    server.onDownload = () => during.push(...Object.values(getFirstDownloads()).map((d) => d.isRunning));
    server.broken.clear();
    server.downloaded = [];
    await wait(30);
    assert.deepEqual(server.downloaded, ['/A/2.txt']);
    assert.deepEqual(during, [true]);
    assert.deepEqual(getFirstDownloads(), {});
    assert.deepEqual(problems, []);
  });

  test('a file turned on without a connection downloads once there is one', async () => {
    const server = fakeServer(tree());
    const single = server.items[3];
    server.offline = true;
    const service = await startSync(server.client);
    await service.keep(drive, single);
    assert.equal(contentOf(server.client, single), null);
    assert.deepEqual(Object.values(getFirstDownloads()), [{ progress: 0, isRunning: false }]);
    // No tries while it is gone: each would look like a running download
    let tries = 0;
    server.onDownload = () => tries++;
    await wait(30);
    assert.equal(tries, 0);
    server.offline = false;
    await checkConnection(server.client);
    await settle();
    assert.equal(contentOf(server.client, single), '/single.txt@v1');
  });

  test('goes on when a screen loads any folder, without waiting for the next try', async () => {
    const server = fakeServer(tree());
    const service = await startSync(server.client, 60_000);
    server.broken.add('/A/2.txt');
    await service.keep(drive, server.items[0]);
    server.broken.clear();
    await openFolder(server.client, '/Elsewhere');
    assert.equal(contentOf(server.client, server.items[2]), '/A/2.txt@v1');
  });

  test('a folder a screen loads brings its copies up to date', async () => {
    const server = fakeServer(tree());
    const service = await startSync(server.client, 60_000);
    await service.keep(drive, server.items[3]);
    const newer = item('/single.txt', 'v2');
    server.items = [newer];
    await openFolder(server.client, '/');
    assert.equal(contentOf(server.client, newer), '/single.txt@v2');
  });

  test('a file the server refuses is reported once, and tried again at the next start', async () => {
    const server = fakeServer(tree());
    const service = await startSync(server.client);
    server.onDownload = () => {
      throw new HttpError(403, 'Forbidden');
    };
    await service.keep(drive, server.items[3]);
    await openFolder(server.client, '/');
    await wait(30);
    assert.deepEqual(problems, ['single.txt']);
    service.stop();
    server.onDownload = undefined;
    await startSync(server.client);
    assert.equal(contentOf(server.client, server.items[3]), '/single.txt@v1');
  });

  test('one refused file does not turn off the folder it is in', async () => {
    const server = fakeServer(tree());
    const service = await startSync(server.client);
    server.onDownload = (entry) => {
      if (entry.path === '/A/2.txt') throw new HttpError(403, 'Forbidden');
    };
    await service.keep(drive, server.items[0]);
    assert.deepEqual(problems, ['A']);
    assert.equal(contentOf(server.client, server.items[1]), '/A/1.txt@v1');
  });

  test('a download that fails while everything is being synced is tried again too', async () => {
    const server = fakeServer(tree());
    await keepOffline(server.client, drive, server.items[0]);
    const newer = item('/A/1.txt', 'v2');
    server.items[1] = newer;
    server.broken.add('/single.txt');
    // The sync at the start is slow, and the single file fails and comes due again in the meantime
    let slow = true;
    const { list } = server.client;
    server.client.list = async (...args) => {
      if (slow) await wait(40);
      slow = false;
      return list(...args);
    };
    const service = await startSync(server.client);
    await service.keep(drive, server.items[3]);
    server.broken.clear();
    await wait(80);
    assert.equal(contentOf(server.client, server.items[3]), '/single.txt@v1');
  });

  test('a file removed on the server while it waits is forgotten', async () => {
    const server = fakeServer(tree());
    const service = await startSync(server.client);
    server.broken.add('/single.txt');
    await service.keep(drive, server.items[3]);
    server.items = [];
    await wait(30);
    assert.equal(isUnfinished('https://cloud.example.com|d1|/single.txt'), false);
  });

  test('stops with the session', async () => {
    const server = fakeServer(tree());
    const service = await startSync(server.client);
    server.broken.add('/single.txt');
    await service.keep(drive, server.items[3]);
    service.stop();
    server.broken.clear();
    server.listed = [];
    await wait(30);
    assert.deepEqual(server.listed, []);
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
    await syncAll(server.client);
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
    await syncAll(server.client);
    assert.equal(contentOf(server.client, one), '/A/1.txt@v1');
    assert.equal(contentOf(server.client, two), '/A/2.txt@v1');
    server.broken.clear();
    await syncAll(server.client);
    assert.equal(contentOf(server.client, newer), '/A/2.txt@v2');
  });

  test('with no connection nothing is lost', async () => {
    const server = fakeServer([dir('/A'), item('/A/1.txt')]);
    await keepOffline(server.client, drive, server.items[0]);
    server.offline = true;
    await syncAll(server.client);
    assert.equal(contentOf(server.client, server.items[1]), '/A/1.txt@v1');
  });
});

describe('a fresh listing', () => {
  test('fetches a new version of a kept file, and leaves other files alone', async () => {
    const server = fakeServer([item('/kept.txt'), item('/other.txt')]);
    await keepOffline(server.client, drive, server.items[0]);
    const newer = item('/kept.txt', 'v2');
    void syncListing(server.client, drive, '/', [newer, server.items[1]]);
    await settle();
    assert.deepEqual(server.downloaded, ['/kept.txt', '/kept.txt']);
    assert.equal(contentOf(server.client, newer), '/kept.txt@v2');
  });

  test('keeps the old version while the new one cannot be downloaded', async () => {
    const server = fakeServer([item('/kept.txt')]);
    await keepOffline(server.client, drive, server.items[0]);
    server.offline = true;
    void syncListing(server.client, drive, '/', [item('/kept.txt', 'v2')]);
    await settle();
    assert.equal(contentOf(server.client, server.items[0]), '/kept.txt@v1');
  });

  test('drops the copy of a file that is gone', async () => {
    const server = fakeServer([item('/kept.txt'), item('/Sub/safe.txt')]);
    await keepOffline(server.client, drive, server.items[0]);
    await keepOffline(server.client, drive, server.items[1]);
    void syncListing(server.client, drive, '/', []);
    assert.equal(contentOf(server.client, server.items[0]), null);
    // In a subfolder, which this listing says nothing about
    assert.equal(contentOf(server.client, server.items[1]), '/Sub/safe.txt@v1');
  });

  test('fetches a copy again that disappeared from storage', async () => {
    const server = fakeServer([item('/kept.txt')]);
    await keepOffline(server.client, drive, server.items[0]);
    new File(offlineCopyUri(server.client, drive, server.items[0])!).delete();
    void syncListing(server.client, drive, '/', server.items);
    await settle();
    assert.equal(contentOf(server.client, server.items[0]), '/kept.txt@v1');
  });

  test('a renamed file keeps its copy without a new download', async () => {
    const server = fakeServer([item('/old.txt', 'v1', { id: 'f1' })]);
    await keepOffline(server.client, drive, server.items[0]);
    const renamed = item('/new.txt', 'v1', { id: 'f1' });
    void syncListing(server.client, drive, '/', [renamed]);
    await settle();
    assert.deepEqual(server.downloaded, ['/old.txt']);
    assert.equal(contentOf(server.client, renamed), '/old.txt@v1');
    // It is known under its new place: gone from the root no longer means gone
    void syncListing(server.client, drive, '/', []);
    assert.equal(contentOf(server.client, renamed), null);
  });

  test('a renamed offline folder takes its copies along', async () => {
    const server = fakeServer([dir('/Old', 'v1', 'folder'), item('/Old/1.txt', 'v1', { id: 'f1' })]);
    await keepOffline(server.client, drive, server.items[0]);
    server.items = [dir('/New', 'v1', 'folder'), item('/New/1.txt', 'v1', { id: 'f1' })];
    void syncListing(server.client, drive, '/', [server.items[0]]);
    server.listed = [];
    await syncAll(server.client);
    assert.deepEqual(server.downloaded, ['/Old/1.txt']);
    assert.deepEqual(server.listed, ['/New']);
    assert.equal(contentOf(server.client, server.items[1]), '/Old/1.txt@v1');
  });

  test('fetches new files in an offline folder', async () => {
    const server = fakeServer([dir('/A'), item('/A/1.txt')]);
    await keepOffline(server.client, drive, server.items[0]);
    const added = item('/A/2.txt');
    void syncListing(server.client, drive, '/A', [server.items[1], added]);
    await settle();
    assert.equal(contentOf(server.client, added), '/A/2.txt@v1');
  });
});
