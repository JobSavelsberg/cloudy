/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { QueryObserver, type QueryObserverResult } from '@tanstack/react-query';

import {
  clearCaches,
  listingQuery,
  isDisconnected,
  notifyChanged,
  queryClient,
  saveListing,
  toScreenState,
} from './data';
import { clearSaved } from './saved';
import { type Client, type Drive, type Entry, HttpError } from '@/api/types';

const drive: Drive = {
  id: 'd1',
  name: 'Personal',
  type: 'personal',
  webDavUrl: 'https://cloud.example.com/dav/spaces/d1',
};
const entry = (name: string) => ({ name, path: `/${name}`, isDir: false }) as Entry;
const offline = () => new TypeError('Network request failed');

/** A server whose answers to list() are set per test; counts the loads. */
function fakeServer(...answers: (Entry[] | Error)[]) {
  const server = {
    loads: 0,
    client: {
      server: 'https://cloud.example.com',
      list: async () => {
        server.loads++;
        const answer = answers.length > 1 ? answers.shift()! : answers[0];
        if (answer instanceof Error) throw answer;
        return answer;
      },
    } as unknown as Client,
  };
  return server;
}

/** Shows a folder like a screen does, and waits for results. */
function open(client: Client, path = '/') {
  const observer = new QueryObserver(queryClient, listingQuery(client, drive, path));
  const seen: QueryObserverResult<Entry[]>[] = [];
  const stop = observer.subscribe((result) => seen.push(result));
  seen.push(observer.getCurrentResult());
  const until = (done: (r: QueryObserverResult<Entry[]>) => boolean) =>
    new Promise<QueryObserverResult<Entry[]>>((resolve) => {
      const check = () => {
        const last = observer.getCurrentResult();
        if (done(last)) return resolve(last);
        setTimeout(check, 1);
      };
      check();
    });
  return { observer, seen, stop, until };
}

afterEach(async () => {
  // Leave the app online for the next test: a load that answers does that
  if (isDisconnected()) {
    const view = open(fakeServer([]).client, '/back-online');
    await view.until((r) => r.isSuccess && !r.isFetching);
    view.stop();
  }
  clearCaches();
  clearSaved();
});

describe('the data store', () => {
  test('a folder saved on the phone shows at once, then what the server has', async () => {
    const server = fakeServer([entry('new.txt')]);
    saveListing(server.client, drive, '/', [entry('saved.txt')]);

    const view = open(server.client);
    assert.deepEqual(
      view.seen[0].data?.map((e) => e.name),
      ['saved.txt'],
    );
    const loaded = await view.until((r) => !r.isFetching && r.data?.[0]?.name === 'new.txt');
    assert.equal(loaded.isSuccess, true);
    view.stop();

    // And the new listing is saved for next time
    clearCaches();
    const again = open(fakeServer(offline()).client);
    assert.deepEqual(
      again.seen[0].data?.map((e) => e.name),
      ['new.txt'],
    );
    await again.until((r) => !r.isFetching);
    again.stop();
  });

  test('without a connection, the saved folder stays on screen and the app goes offline', async () => {
    const server = fakeServer(offline());
    saveListing(server.client, drive, '/', [entry('saved.txt')]);

    const view = open(server.client);
    const result = await view.until((r) => r.error !== null);
    assert.equal(isDisconnected(), true);
    assert.deepEqual(toScreenState(result.data, result.error), { data: result.data, error: null, loading: false });
    assert.equal(result.data?.[0].name, 'saved.txt');
    view.stop();
  });

  test('without a connection and nothing saved, the screen says so', async () => {
    const view = open(fakeServer(offline()).client, '/never-seen');
    const result = await view.until((r) => r.error !== null);
    assert.equal(toScreenState(result.data, result.error).error, "You're offline, and this wasn't saved on the phone");
    view.stop();
  });

  test("an error from the server shows the server's message, and doesn't put the app offline", async () => {
    const view = open(fakeServer(new HttpError(403, 'Access denied')).client, '/locked');
    const result = await view.until((r) => r.error !== null);
    assert.equal(toScreenState(result.data, result.error).error, 'Access denied');
    assert.equal(isDisconnected(), false);
    view.stop();
  });

  test('the first answer after being offline puts the app back online', async () => {
    const server = fakeServer(offline(), [entry('a.txt')]);
    const view = open(server.client, '/flaky');
    await view.until((r) => r.error !== null);
    assert.equal(isDisconnected(), true);

    await view.observer.refetch();
    assert.equal(isDisconnected(), false);
    view.stop();
  });

  test('notifyChanged reloads a folder that is on screen', async () => {
    const server = fakeServer([entry('a.txt')]);
    const view = open(server.client, '/docs');
    await view.until((r) => r.isSuccess && !r.isFetching);
    assert.equal(server.loads, 1);

    notifyChanged(server.client, drive, '/docs');
    await view.until(() => server.loads === 2);
    await view.until((r) => !r.isFetching);
    view.stop();
  });

  test('saveListing updates a folder that is on screen, without loading it again', async () => {
    const server = fakeServer([entry('a.txt')]);
    const view = open(server.client, '/synced');
    await view.until((r) => r.isSuccess && !r.isFetching);

    saveListing(server.client, drive, '/synced', [entry('a.txt'), entry('b.txt')]);
    const updated = await view.until((r) => r.data?.length === 2);
    assert.deepEqual(
      updated.data?.map((e) => e.name),
      ['a.txt', 'b.txt'],
    );
    assert.equal(server.loads, 1);
    view.stop();
  });
});
