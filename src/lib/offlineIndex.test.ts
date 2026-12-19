/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { offlineChanges, offlineKey, type OfflineIndex } from './offlineIndex';
import type { Entry } from './types';

const entry = (name: string, etag: string, fileId = `id-${name}`, isDir = false): Entry =>
  ({ name, path: `/Docs/${name}`, isDir, size: 10, modified: null, mime: 'text/plain', etag, fileId, permissions: '' }) as Entry;

const record = (e: Entry) => ({ server: 's', driveId: 'd', fileId: e.fileId, path: e.path, name: e.name, mime: e.mime, etag: e.etag, size: e.size, uri: 'file:///x', savedAt: 0 });
const indexOf = (...entries: Entry[]): OfflineIndex => Object.fromEntries(entries.map((e) => [offlineKey('s', 'd', e), record(e)]));

describe('offlineKey', () => {
  test('uses the file id, and the path when there is none', () => {
    assert.equal(offlineKey('s', 'd', { fileId: 'f1', path: '/a' }), 's|d|f1');
    assert.equal(offlineKey('s', 'd', { fileId: '', path: '/a' }), 's|d|/a');
  });
});

describe('offlineChanges', () => {
  test('ignores files that are not kept offline, and folders', () => {
    const index = indexOf(entry('a.txt', '1'));
    assert.deepEqual(offlineChanges(index, 's', 'd', [entry('b.txt', '1'), entry('a.txt', '1', 'id-a.txt', true)]), { stale: [], moved: [] });
  });
  test('a new etag means the copy is out of date', () => {
    const index = indexOf(entry('a.txt', '1'));
    const newer = entry('a.txt', '2');
    assert.deepEqual(offlineChanges(index, 's', 'd', [newer]).stale, [newer]);
  });
  test('the same file under a new name is a move, not a new version', () => {
    const index = indexOf(entry('a.txt', '1'));
    const renamed = entry('b.txt', '1', 'id-a.txt');
    assert.deepEqual(offlineChanges(index, 's', 'd', [renamed]), { stale: [], moved: [{ key: 's|d|id-a.txt', entry: renamed }] });
  });
  test('other accounts and drives are separate', () => {
    const index = indexOf(entry('a.txt', '1'));
    assert.deepEqual(offlineChanges(index, 's', 'other', [entry('a.txt', '2')]).stale, []);
    assert.deepEqual(offlineChanges(index, 'other', 'd', [entry('a.txt', '2')]).stale, []);
  });
});
