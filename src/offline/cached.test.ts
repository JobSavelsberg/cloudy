/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { hasCachedInside } from './cached';
import { checkConnection, clearCaches, saveListing } from '@/store/data';
import { clearSaved } from '@/store/saved';
import type { Client, Drive, Entry } from '@/api/types';

const drive = { id: 'd', name: 'Personal' } as Drive;
const file = (path: string, mime = 'text/plain') => ({ path, name: path, isDir: false, mime }) as Entry;
const folder = (path: string) => ({ path, name: path, isDir: true, mime: '' }) as Entry;

let cached: string[] = [];
let isDown = false;
let asked = 0;
const client = {
  server: 's',
  ping: async () => {
    if (isDown) throw new TypeError('Network request failed');
  },
  cachedAmong: (entries: Entry[]) => {
    asked++;
    return entries.filter((entry) => cached.includes(entry.path));
  },
} as unknown as Client;

/** Loses the connection and gets it back. */
async function reconnect() {
  isDown = true;
  await checkConnection(client);
  isDown = false;
  await checkConnection(client);
}

afterEach(async () => {
  clearCaches();
  clearSaved();
  await reconnect();
  asked = 0;
});

test('finds a cached file in a folder in the folder, and not a photo', () => {
  saveListing(client, drive, '/A', [folder('/A/B'), folder('/A/C')]);
  saveListing(client, drive, '/A/B', [file('/A/B/1.pdf')]);
  saveListing(client, drive, '/A/C', [file('/A/C/1.jpg', 'image/jpeg')]);
  cached = ['/A/B/1.pdf', '/A/C/1.jpg'];
  assert.equal(hasCachedInside(client, drive, '/A'), true);
  assert.equal(hasCachedInside(client, drive, '/A/C'), false);
  assert.equal(hasCachedInside(client, drive, '/never-opened'), false);
});

test('looks into a folder once, until the connection changes', async () => {
  saveListing(client, drive, '/A', [file('/A/1.pdf')]);
  cached = [];
  assert.equal(hasCachedInside(client, drive, '/A'), false);
  assert.equal(hasCachedInside(client, drive, '/A'), false);
  assert.equal(asked, 1);
  await reconnect();
  cached = ['/A/1.pdf'];
  assert.equal(hasCachedInside(client, drive, '/A'), true);
});
