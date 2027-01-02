/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { itemStatus } from './itemStatus';
import { EMPTY_INDEX, type OfflineCopy, type OfflineIndex } from './offlineIndex';
import { clearCaches, saveListing } from '@/store/data';
import { clearSaved } from '@/store/saved';
import type { Client, Drive, Entry } from '@/api/types';

const client = { server: 's', isDemo: true, cachedCopy: () => null, cachedAmong: () => [] } as unknown as Client;
const drive = { id: 'd', name: 'Personal' } as Drive;
const file = { path: '/A/1.txt', name: '1.txt', fileId: 'f1', isDir: false, mime: 'text/plain' } as Entry;
const folder = { path: '/A', name: 'A', fileId: 'a', isDir: true } as Entry;

const copy = { server: 's', driveId: 'd', path: '/A/1.txt', own: true, folders: [] } as unknown as OfflineCopy;
const withCopy: OfflineIndex = { ...EMPTY_INDEX, copies: { 's|d|f1': copy } };
const pending: OfflineIndex = {
  ...EMPTY_INDEX,
  pending: { 's|d|f1': { server: 's', driveId: 'd', fileId: 'f1', path: file.path, name: file.name } },
};

const online = (index: OfflineIndex) => ({ index, downloads: {}, isDisconnected: false });
const offline = (index: OfflineIndex) => ({ index, downloads: {}, isDisconnected: true });

afterEach(() => {
  clearCaches();
  clearSaved();
});

test('online, everything can be opened', () => {
  assert.deepEqual(itemStatus(online(EMPTY_INDEX), client, drive, file), {
    isComplete: false,
    isCached: false,
    isUnavailable: false,
  });
});

test('without a connection, a file can be opened if it is kept', () => {
  assert.equal(itemStatus(offline(EMPTY_INDEX), client, drive, file).isUnavailable, true);
  assert.deepEqual(itemStatus(offline(withCopy), client, drive, file), {
    isComplete: true,
    isCached: false,
    isUnavailable: false,
  });
});

test('without a connection, a file that was opened or uploaded before opens too, but is not marked as kept', () => {
  const withCache = { ...client, cachedCopy: () => 'file:///cache/1.txt' } as Client;
  assert.deepEqual(itemStatus(offline(EMPTY_INDEX), withCache, drive, file), {
    isComplete: false,
    isCached: true,
    isUnavailable: false,
  });
  assert.equal(itemStatus(offline(withCopy), withCache, drive, file).isCached, false);
  assert.equal(itemStatus(online(EMPTY_INDEX), withCache, drive, file).isCached, false);
  const photo = { ...file, mime: 'image/jpeg' };
  assert.equal(itemStatus(offline(EMPTY_INDEX), withCache, drive, photo).isUnavailable, true);
});

test('without a connection, a folder needs something kept in it and a saved listing', () => {
  assert.equal(itemStatus(offline(withCopy), client, drive, folder).isUnavailable, true);
  saveListing(client, drive, '/A', [file]);
  assert.equal(itemStatus(offline(withCopy), client, drive, folder).isUnavailable, false);
  assert.equal(itemStatus(offline(EMPTY_INDEX), client, drive, folder).isUnavailable, true);
});

test('a first download shows its progress, and what it waits for when it is not running', () => {
  const running = { 's|d|f1': { progress: 0.4, isRunning: true } };
  const paused = { 's|d|f1': { progress: 0.4, isRunning: false } };
  const status = (downloads: typeof running, isDisconnected = false) => {
    const { progress, waiting } = itemStatus({ index: pending, downloads, isDisconnected }, client, drive, file);
    return [progress, waiting?.text];
  };
  assert.deepEqual(status(running), [0.4, undefined]);
  assert.deepEqual(status(paused), [0.4, 'Waiting to download']);
  // A download can look like it runs for a moment after the connection went
  assert.deepEqual(status(running, true), [0.4, 'Waiting for a connection']);
});
