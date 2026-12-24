/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { restoreItem } from './trash';
import { type Client, type Drive, type Entry, HttpError, type TrashItem } from '@/api/types';

const drive = { id: 'd', name: 'Personal', type: 'personal', webDavUrl: 'x' } as Drive;
const item: TrashItem = {
  key: 'k',
  name: 'a.txt',
  originalPath: '/Docs/Old/a.txt',
  isDir: false,
  size: 1,
  deleted: null,
};

/** A fake server holding a set of folder paths and the names inside them. */
function fakeClient(folders: Record<string, string[]>) {
  const calls: string[] = [];
  const client = {
    async list(_d: Drive, path: string): Promise<Entry[]> {
      if (!folders[path]) throw new HttpError(404, 'Not found');
      return folders[path].map((name) => ({ name }) as Entry);
    },
    async mkdir(_d: Drive, path: string) {
      calls.push(`mkdir ${path}`);
      if (folders[path]) throw new HttpError(405, 'Exists');
      folders[path] = [];
    },
    async restore(_d: Drive, _i: TrashItem, dest: string) {
      calls.push(`restore ${dest}`);
    },
  } as unknown as Client;
  return { client, calls };
}

describe('restoreItem', () => {
  test('restores to the original path', async () => {
    const { client, calls } = fakeClient({ '/Docs/Old': ['b.txt'] });
    assert.equal(await restoreItem(client, drive, item), '/Docs/Old/a.txt');
    assert.deepEqual(calls, ['restore /Docs/Old/a.txt']);
  });

  test('picks a new name when the original is taken', async () => {
    const { client } = fakeClient({ '/Docs/Old': ['a.txt'] });
    assert.equal(await restoreItem(client, drive, item), '/Docs/Old/a (1).txt');
  });

  test('recreates missing folders first', async () => {
    const { client, calls } = fakeClient({ '/': ['Docs'], '/Docs': [] });
    assert.equal(await restoreItem(client, drive, item), '/Docs/Old/a.txt');
    assert.deepEqual(calls, ['mkdir /Docs', 'mkdir /Docs/Old', 'restore /Docs/Old/a.txt']);
  });

  test('passes other errors on', async () => {
    const client = { list: async () => Promise.reject(new HttpError(500, 'Boom')) } as unknown as Client;
    await assert.rejects(restoreItem(client, drive, item), /Boom/);
  });
});
