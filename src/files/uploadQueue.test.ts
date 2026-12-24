/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { type UploadItem, UploadQueue } from './uploadQueue';
import { type Client, type Drive, type Entry, HttpError, type LocalFile } from '@/api/types';

const drive: Drive = { id: 'd1', name: 'Personal', type: 'personal', webDavUrl: 'https://cloud.example.com/dav' };
const file = (name: string): LocalFile => ({ uri: `file:///${name}`, name, mime: 'text/plain' });

/** A server with these file names in every folder. `beforeUpload` can fail an upload or add names meanwhile. */
function fakeServer(names: string[] = []) {
  const server = {
    names,
    uploaded: [] as string[],
    busy: 0,
    listFails: false,
    beforeUpload: undefined as ((name: string) => void) | undefined,
    client: {
      server: 'https://cloud.example.com',
      async list() {
        if (server.listFails) throw new TypeError('Network request failed');
        return server.names.map((name) => ({ name }) as Entry);
      },
      async upload(_drive: Drive, dir: string, local: LocalFile, onProgress?: (p: number) => void) {
        assert.equal(++server.busy, 1, 'one upload at a time');
        try {
          await new Promise((resolve) => setTimeout(resolve, 1));
          server.beforeUpload?.(local.name);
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

function newQueue() {
  const shown = { items: [] as UploadItem[] };
  const queue = new UploadQueue((items) => (shown.items = items));
  const states = () => shown.items.map((i) => `${i.name}: ${i.status}`);
  return { queue, shown, states };
}

describe('UploadQueue', () => {
  test('uploads one file at a time, in order', async () => {
    const server = fakeServer();
    const { queue, states } = newQueue();
    await queue.enqueue(server.client, drive, '/', [file('a'), file('b'), file('c')]);
    assert.deepEqual(server.uploaded, ['/a', '/b', '/c']);
    assert.deepEqual(states(), ['a: done', 'b: done', 'c: done']);
  });

  test('a name that exists gets a number, also twice in one go', async () => {
    const server = fakeServer(['a.txt']);
    const { queue } = newQueue();
    await queue.enqueue(server.client, drive, '/', [file('a.txt'), file('a.txt')]);
    assert.deepEqual(server.uploaded, ['/a (1).txt', '/a (2).txt']);
  });

  test('a name used by an upload still under way counts as taken', async () => {
    const server = fakeServer();
    const { queue } = newQueue();
    const first = queue.enqueue(server.client, drive, '/', [file('a'), file('b')]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await queue.enqueue(server.client, drive, '/', [file('a'), file('b')]);
    await first;
    assert.deepEqual(server.uploaded, ['/a', '/b', '/a (1)', '/b (1)']);
  });

  test('a name taken meanwhile: tries again under a free one', async () => {
    const server = fakeServer();
    server.beforeUpload = (name) => name === 'a' && server.names.push('a');
    const { queue, states } = newQueue();
    await queue.enqueue(server.client, drive, '/', [file('a')]);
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
    const { queue, states } = newQueue();
    await queue.enqueue(server.client, drive, '/', [file('a')]);
    assert.deepEqual(tried, ['a', 'a (1)', 'a (2)']);
    assert.deepEqual(states(), ['a (2): error']);
  });

  test('a failed file does not stop the others', async () => {
    const server = fakeServer();
    server.beforeUpload = (name) => {
      if (name === 'a') throw new HttpError(507, 'Insufficient storage');
    };
    const { queue, shown, states } = newQueue();
    await queue.enqueue(server.client, drive, '/', [file('a'), file('b')]);
    assert.deepEqual(states(), ['a: error', 'b: done']);
    assert.match(shown.items[0].error!, /Insufficient storage/);
  });

  test('uploads even if the folder could not be listed first', async () => {
    const server = fakeServer();
    server.listFails = true;
    const { queue } = newQueue();
    await queue.enqueue(server.client, drive, '/', [file('a')]);
    assert.deepEqual(server.uploaded, ['/a']);
  });

  test('clear removes finished and failed items; a new upload only the finished ones', async () => {
    const server = fakeServer();
    server.beforeUpload = (name) => {
      if (name === 'bad') throw new HttpError(500, 'Oops');
    };
    const { queue, states } = newQueue();
    await queue.enqueue(server.client, drive, '/', [file('good'), file('bad')]);
    await queue.enqueue(server.client, drive, '/', [file('next')]);
    assert.deepEqual(states(), ['bad: error', 'next: done']);
    queue.clear();
    assert.deepEqual(states(), []);
  });
});
