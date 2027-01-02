/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { type UploadItem, UploadQueue } from './uploadQueue';
import type { SavedUpload } from './uploadStore';
import { checkConnection } from '@/store/data';
import { type Client, type Drive, type Entry, HttpError, type LocalFile, type UploadOptions } from '@/api/types';

const drive: Drive = { id: 'd1', name: 'Personal', type: 'personal', webDavUrl: 'https://cloud.example.com/dav' };
const file = (name: string): LocalFile => ({ uri: `file:///${name}`, name, mime: 'text/plain' });

/** A server with these file names in every folder. `beforeUpload` can fail an upload or add names meanwhile. */
function fakeServer(names: string[] = []) {
  const server = {
    names,
    uploaded: [] as string[],
    busy: 0,
    listFails: false,
    isDown: false,
    /** The addresses uploads went on with. */
    resumed: [] as (string | null)[],
    beforeUpload: undefined as ((name: string) => void) | undefined,
    onKeep: undefined as ((name: string) => void) | undefined,
    client: {
      server: 'https://cloud.example.com',
      async keepUploaded(_drive: Drive, _dir: string, local: LocalFile) {
        server.onKeep?.(local.name);
      },
      async ping() {
        if (server.isDown) throw new TypeError('Network request failed');
      },
      async list() {
        if (server.listFails) throw new TypeError('Network request failed');
        return server.names.map((name) => ({ name }) as Entry);
      },
      async upload(
        _drive: Drive,
        dir: string,
        local: LocalFile,
        onProgress?: (p: number) => void,
        options?: UploadOptions,
      ) {
        assert.equal(++server.busy, 1, 'one upload at a time');
        try {
          await new Promise((resolve) => setTimeout(resolve, 1));
          server.beforeUpload?.(local.name);
          server.resumed.push(options?.session?.url ?? null);
          options?.session?.save(`upload-of-${local.name}`);
          if (server.isDown) {
            onProgress?.(0.5);
            throw new TypeError('Network request failed');
          }
          if (server.names.includes(local.name)) throw new HttpError(412, 'Precondition failed');
          onProgress?.(1);
          server.names.push(local.name);
          server.uploaded.push(`${dir}${local.name}`);
        } finally {
          server.busy--;
        }
      },
    } as unknown as Client,
  };
  return server;
}

/** What is saved on the phone; a second queue with the same one is the app after a restart. */
function fakeStore() {
  let next = 0;
  const store = {
    saved: [] as SavedUpload[],
    released: [] as string[],
    load: () => structuredClone(store.saved),
    save(_server: string, uploads: SavedUpload[]) {
      store.saved = structuredClone(uploads);
    },
    newId: () => String(next++),
    release: (upload: SavedUpload) => void store.released.push(upload.file.name),
  };
  return store;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

afterEach(() => checkConnection(fakeServer().client));

function newQueue(client: Client, store = fakeStore()) {
  const shown = { items: [] as UploadItem[] };
  const queue = new UploadQueue(client, store, (items) => (shown.items = items), [5]);
  queue.start();
  const states = () => shown.items.map((i) => `${i.name}: ${i.status}`);
  return { queue, shown, states, store };
}

describe('UploadQueue', () => {
  test('uploads one file at a time, in order', async () => {
    const server = fakeServer();
    const { queue, states } = newQueue(server.client);
    await queue.enqueue(drive, '/', [file('a'), file('b'), file('c')]);
    assert.deepEqual(server.uploaded, ['/a', '/b', '/c']);
    assert.deepEqual(states(), ['a: done', 'b: done', 'c: done']);
  });

  test('keeps a copy of what was uploaded, once it is off the saved list and while the file is there', async () => {
    const server = fakeServer(['a']);
    const { queue, store } = newQueue(server.client);
    const kept: unknown[] = [];
    server.onKeep = (name) => kept.push([name, store.saved.length, store.released.length]);
    await queue.enqueue(drive, '/', [file('a')]);
    assert.deepEqual(kept, [['a (1)', 0, 0]]);
    assert.deepEqual(store.released, ['a (1)']);
  });

  test('a name that exists gets a number, also twice in one go', async () => {
    const server = fakeServer(['a.txt']);
    const { queue } = newQueue(server.client);
    await queue.enqueue(drive, '/', [file('a.txt'), file('a.txt')]);
    assert.deepEqual(server.uploaded, ['/a (1).txt', '/a (2).txt']);
  });

  test('a name used by an upload still under way counts as taken', async () => {
    const server = fakeServer();
    const { queue } = newQueue(server.client);
    const first = queue.enqueue(drive, '/', [file('a'), file('b')]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await queue.enqueue(drive, '/', [file('a'), file('b')]);
    await first;
    assert.deepEqual(server.uploaded, ['/a', '/b', '/a (1)', '/b (1)']);
  });

  test('a name taken meanwhile: tries again under a free one', async () => {
    const server = fakeServer();
    server.beforeUpload = (name) => name === 'a' && server.names.push('a');
    const { queue, states } = newQueue(server.client);
    await queue.enqueue(drive, '/', [file('a')]);
    assert.deepEqual(server.uploaded, ['/a (1)']);
    assert.deepEqual(states(), ['a (1): done']);
  });

  test('gives up when every name turns out taken', async () => {
    const server = fakeServer();
    const tried: string[] = [];
    server.beforeUpload = (name) => {
      tried.push(name);
      server.names.push(name);
    };
    const { queue, states } = newQueue(server.client);
    await queue.enqueue(drive, '/', [file('a')]);
    assert.deepEqual(tried, ['a', 'a (1)', 'a (2)']);
    assert.deepEqual(states(), ['a (2): error']);
  });

  test('a failed file does not stop the others', async () => {
    const server = fakeServer();
    server.beforeUpload = (name) => {
      if (name === 'a') throw new HttpError(507, 'Insufficient storage');
    };
    const { queue, shown, states } = newQueue(server.client);
    await queue.enqueue(drive, '/', [file('a'), file('b')]);
    assert.deepEqual(states(), ['a: error', 'b: done']);
    assert.match(shown.items[0].error!, /Insufficient storage/);
  });

  test('uploads even if the folder could not be listed first', async () => {
    const server = fakeServer();
    server.listFails = true;
    const { queue } = newQueue(server.client);
    await queue.enqueue(drive, '/', [file('a')]);
    assert.deepEqual(server.uploaded, ['/a']);
  });

  test('clear removes finished and failed items; a new upload only the finished ones', async () => {
    const server = fakeServer();
    server.beforeUpload = (name) => {
      if (name === 'bad') throw new HttpError(500, 'Oops');
    };
    const { queue, states } = newQueue(server.client);
    await queue.enqueue(drive, '/', [file('good'), file('bad')]);
    await queue.enqueue(drive, '/', [file('next')]);
    assert.deepEqual(states(), ['bad: error', 'next: done']);
    queue.clear();
    assert.deepEqual(states(), []);
  });

  test('without a connection it waits, and goes on by itself with the same upload', async () => {
    const server = fakeServer();
    server.isDown = true;
    const { queue, shown, states } = newQueue(server.client);
    await queue.enqueue(drive, '/', [file('a'), file('b')]);
    await checkConnection(server.client);
    assert.deepEqual(states(), ['a: waiting', 'b: queued']);
    assert.equal(shown.items[0].progress, 0.5);
    const tries = server.resumed.length;
    await wait(20);
    assert.equal(server.resumed.length, tries, 'no tries while there is no connection');
    server.isDown = false;
    await checkConnection(server.client);
    await wait(20);
    assert.deepEqual(server.uploaded, ['/a', '/b']);
    assert.equal(server.resumed.at(-2), 'upload-of-a');
  });

  test('waits for a server that is away behind a proxy, which answers in its place', async () => {
    const server = fakeServer();
    const { queue, states } = newQueue(server.client);
    let tries = 0;
    server.beforeUpload = () => {
      if (++tries < 3) throw new HttpError(502, 'Bad Gateway');
    };
    await queue.enqueue(drive, '/', [file('a')]);
    assert.deepEqual(states(), ['a: waiting']);
    await wait(40);
    assert.deepEqual(server.uploaded, ['/a']);
    assert.deepEqual(states(), ['a: done']);
  });

  test('goes on after a restart', async () => {
    const server = fakeServer();
    server.isDown = true;
    const before = newQueue(server.client);
    await before.queue.enqueue(drive, '/', [file('a'), file('b')]);
    before.queue.stop();
    server.isDown = false;
    await checkConnection(server.client);
    const after = newQueue(server.client, before.store);
    await wait(20);
    assert.deepEqual(server.uploaded, ['/a', '/b']);
    assert.deepEqual(after.states(), ['a: done', 'b: done']);
    assert.deepEqual(before.store.saved, []);
    assert.deepEqual(before.store.released, ['a', 'b']);
  });

  test('a failed file can be tried again', async () => {
    const server = fakeServer();
    server.beforeUpload = () => {
      throw new HttpError(507, 'Insufficient storage');
    };
    const { queue, states, store } = newQueue(server.client);
    await queue.enqueue(drive, '/', [file('a')]);
    assert.deepEqual(states(), ['a: error']);
    assert.equal(store.saved.length, 1, 'still there after a restart');
    server.beforeUpload = undefined;
    await queue.retry();
    assert.deepEqual(server.uploaded, ['/a']);
  });

  test('cancelling drops everything that is not uploaded, also for later', async () => {
    const server = fakeServer();
    server.isDown = true;
    const { queue, states, store } = newQueue(server.client);
    await queue.enqueue(drive, '/', [file('a'), file('b')]);
    queue.cancel();
    server.isDown = false;
    await checkConnection(server.client);
    await wait(20);
    assert.deepEqual(server.uploaded, []);
    assert.deepEqual(states(), []);
    assert.deepEqual(store.saved, []);
  });
});
