/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  foldersHolding,
  offlineChanges,
  type OfflineCopy,
  type OfflineIndex,
  offlineKey,
  parseIndex,
  releaseCopies,
  copyFolderName,
} from './offlineIndex';
import type { Drive, Entry } from '@/api/types';

const drive = { id: 'd', name: 'Personal', type: 'personal', webDavUrl: 'https://x/dav/spaces/d' } as Drive;
const file = (path: string, etag = '1', fileId = `id:${path}`): Entry =>
  ({
    name: path.split('/').pop(),
    path,
    isDir: false,
    size: 10,
    modified: null,
    mime: 'text/plain',
    etag,
    fileId,
    permissions: '',
  }) as Entry;
const dir = (path: string, etag = '1', fileId = `id:${path}`): Entry => ({
  ...file(path, etag, fileId),
  isDir: true,
  mime: 'inode/directory',
});

const copy = (e: Entry, over: Partial<OfflineCopy> = {}): OfflineCopy => ({
  server: 's',
  driveId: 'd',
  fileId: e.fileId,
  path: e.path,
  name: e.name,
  mime: e.mime,
  etag: e.etag,
  size: e.size,
  uri: 'file:///x',
  savedAt: 0,
  own: true,
  folders: [],
  ...over,
});
const key = (e: Entry) => offlineKey('s', 'd', e);
const docs = dir('/Docs');
const withFolder: OfflineIndex = {
  copies: {},
  pending: {},
  folders: { [key(docs)]: { server: 's', drive, fileId: docs.fileId, path: '/Docs', name: 'Docs', etags: {} } },
};

describe('offlineKey', () => {
  test('uses the file id, and the path when there is none', () => {
    assert.equal(offlineKey('s', 'd', { fileId: 'f1', path: '/a' }), 's|d|f1');
    assert.equal(offlineKey('s', 'd', { fileId: '', path: '/a' }), 's|d|/a');
  });
});

describe('copyFolderName', () => {
  test('is different for files whose keys only differ at the end', () => {
    // Real keys: a server address, then a long space id, then the file id
    const space = 'https://cloud.example.com|22feeafa-9669-43c4-afe6-2cdf33f88926$f0f46f59-4778-44fb-a77a-e8d73bbee86c';
    const a = copyFolderName(`${space}|${space.slice(26)}!bb2b55e1-eba1-4dcd-9f66-808778710b9d`);
    const b = copyFolderName(`${space}|${space.slice(26)}!53785cf6-2443-4521-9514-9367ba530edc`);
    assert.notEqual(a, b);
    assert.match(a, /^[0-9a-f]{16}$/);
  });
});

describe('parseIndex', () => {
  test('reads the first format, which held only files kept one by one', () => {
    const a = file('/a.txt');
    const { own: _, folders: __, ...old } = copy(a);
    assert.deepEqual(parseIndex(JSON.stringify({ [key(a)]: old })), {
      copies: { [key(a)]: copy(a) },
      folders: {},
      pending: {},
    });
  });
});

describe('foldersHolding', () => {
  test('finds offline folders above a path, or the folder itself, on the same drive only', () => {
    assert.deepEqual(foldersHolding(withFolder, 's', 'd', '/Docs/a/b.txt'), [key(docs)]);
    assert.deepEqual(foldersHolding(withFolder, 's', 'd', '/Docs'), [key(docs)]);
    assert.deepEqual(foldersHolding(withFolder, 's', 'd', '/Docs2/x'), []);
    assert.deepEqual(foldersHolding(withFolder, 's', 'other', '/Docs/x'), []);
  });
});

describe('offlineChanges', () => {
  test('a new etag means the copy is out of date; other files are left alone', () => {
    const a = file('/a.txt');
    const index = { copies: { [key(a)]: copy(a) }, folders: {}, pending: {} };
    const newer = file('/a.txt', '2');
    const changes = offlineChanges(index, 's', 'd', '/', [newer, file('/b.txt')]);
    assert.deepEqual(changes.toDownload, [newer]);
    assert.deepEqual(changes.gone, []);
  });
  test('in an offline folder, files without a copy are fetched', () => {
    const b = file('/Docs/b.txt');
    assert.deepEqual(offlineChanges(withFolder, 's', 'd', '/Docs/sub', [b]).toDownload, [b]);
  });
  test('the same file under a new name is a move, not a new version', () => {
    const a = file('/a.txt');
    const renamed = file('/b.txt', '1', a.fileId);
    const changes = offlineChanges({ copies: { [key(a)]: copy(a) }, folders: {}, pending: {} }, 's', 'd', '/', [
      renamed,
    ]);
    assert.deepEqual(changes.moved, [{ key: key(a), entry: renamed }]);
    assert.deepEqual(changes.toDownload, []);
  });
  test('a copy whose file is no longer in its folder is gone', () => {
    const a = file('/a.txt');
    const elsewhere = file('/Other/c.txt');
    const index = { copies: { [key(a)]: copy(a), [key(elsewhere)]: copy(elsewhere) }, folders: {}, pending: {} };
    assert.deepEqual(offlineChanges(index, 's', 'd', '/', [file('/b.txt')]).gone, [key(a)]);
  });
  test('notices a renamed offline folder', () => {
    const renamed = dir('/Papers', '1', docs.fileId);
    assert.deepEqual(offlineChanges(withFolder, 's', 'd', '/', [renamed]).movedFolders, [
      { key: key(docs), entry: renamed },
    ]);
  });
});

describe('releaseCopies', () => {
  const a = file('/Docs/a.txt');
  test('a copy stays while the file itself or another folder still keeps it', () => {
    const index = { copies: { [key(a)]: copy(a, { own: true, folders: ['f'] }) }, folders: {}, pending: {} };
    const r = releaseCopies(index, 'f', [key(a)]);
    assert.deepEqual(r.orphans, []);
    assert.deepEqual(r.index.copies[key(a)].folders, []);
  });
  test('a copy nobody keeps any more is an orphan', () => {
    const index = { copies: { [key(a)]: copy(a, { own: false, folders: ['f'] }) }, folders: {}, pending: {} };
    const r = releaseCopies(index, 'f', [key(a)]);
    assert.equal(r.orphans.length, 1);
    assert.equal(r.index.copies[key(a)], undefined);
  });
});
