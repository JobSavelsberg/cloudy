/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { checkConnection, clearCaches, isDisconnected } from './data';
import { transfer } from './transfer';
import type { Client, Progress } from '@/api/types';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function fakeServer() {
  const server = {
    isUp: true,
    pings: 0,
    client: {
      async ping() {
        server.pings++;
        if (!server.isUp) throw new TypeError('Network request failed');
      },
    } as unknown as Client,
  };
  return server;
}

/** A download that never ends by itself, like one on a dead connection. */
const hang = (_: Progress, signal: AbortSignal) =>
  new Promise<string>((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('AbortError'))));

afterEach(async () => {
  await checkConnection(fakeServer().client);
  clearCaches();
});

describe('transfer', () => {
  test('gives the result and the progress, without checking while bytes come in', async () => {
    const server = fakeServer();
    const seen: number[] = [];
    const work = async (report: Progress) => {
      for (const p of [0.25, 0.5, 0.75, 1]) {
        await wait(10);
        report(p);
      }
      return 'file';
    };
    assert.equal(await transfer(server.client, (p) => seen.push(p), work, 25), 'file');
    assert.deepEqual(seen, [0.25, 0.5, 0.75, 1]);
    assert.equal(server.pings, 0);
  });

  test('a silent download on a dead connection stops, and the whole app knows', async () => {
    const server = fakeServer();
    server.isUp = false;
    await assert.rejects(transfer(server.client, undefined, hang, 5), TypeError);
    assert.equal(isDisconnected(), true);
  });

  test('a slow server that answers is left to it', async () => {
    const server = fakeServer();
    const slow = () => wait(40).then(() => 'file');
    assert.equal(await transfer(server.client, undefined, slow, 5), 'file');
    assert.ok(server.pings > 1);
    assert.equal(isDisconnected(), false);
  });

  test('one that notices the connection is gone stops the others too', async () => {
    const server = fakeServer();
    const other = assert.rejects(transfer(server.client, undefined, hang, 60_000), TypeError);
    server.isUp = false;
    await assert.rejects(transfer(server.client, undefined, hang, 5), TypeError);
    await other;
  });

  test('checks no more once it is done', async () => {
    const server = fakeServer();
    await transfer(server.client, undefined, async () => 'file', 5);
    await wait(20);
    assert.equal(server.pings, 0);
  });

  test('goes on when a check got no answer while bytes went through: a busy connection is not a dead one', async () => {
    const busy = {
      async ping() {
        await wait(60);
        throw new TypeError('Network request timed out');
      },
    } as unknown as Client;
    const other = transfer(busy, undefined, () => wait(160).then(() => 'download'), 5);
    const upload = async (report: Progress) => {
      for (const p of [0.25, 0.5, 0.75, 1]) {
        await wait(35);
        report(p);
      }
      return 'upload';
    };
    assert.equal(await transfer(busy, undefined, upload, 5), 'upload');
    assert.equal(isDisconnected(), false);
    await other.catch(() => {}); // nothing goes through any more, so this one may be given up
  });

  test('goes on while bytes come in, though another request failed', async () => {
    const server = fakeServer();
    const work = async (report: Progress) => {
      for (const p of [0.25, 0.5, 0.75, 1]) {
        await wait(5);
        report(p);
        if (p === 0.5) {
          server.isUp = false;
          await checkConnection(server.client); // e.g. a listing that got lost
        }
      }
      return 'file';
    };
    assert.equal(await transfer(server.client, undefined, work, 50), 'file');
    assert.equal(isDisconnected(), false);
  });
});
