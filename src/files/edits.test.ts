/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  conflictName,
  type OpenedFile,
  openedFileKey,
  sendEdit,
  stillWatched,
  WATCH_DURATION_MS,
  wasEdited,
} from './edits';
import { type Client, type Drive, type Entry, HttpError, type LocalFile } from '@/api/types';

const opened: OpenedFile = {
  server: 'https://cloud.example.com',
  drive: { id: 'd1', name: 'Personal', type: 'personal', webDavUrl: 'https://cloud.example.com/dav/spaces/d1' },
  path: '/Test/Notes.docx',
  name: 'Notes.docx',
  mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  etag: 'abc',
  uri: 'file:///cache/Notes.docx',
  size: 1200,
  modified: 1000,
  openedAt: 5000,
};

describe('wasEdited', () => {
  test('an untouched copy is not an edit', () => {
    assert.equal(wasEdited(opened, { exists: true, size: 1200, modified: 1000 }), false);
  });
  test('a new size or modification time is an edit', () => {
    assert.equal(wasEdited(opened, { exists: true, size: 1300, modified: 1000 }), true);
    assert.equal(wasEdited(opened, { exists: true, size: 1200, modified: 2000 }), true);
  });
  test('saved again with the same content is not an edit', () => {
    const hashed = { ...opened, hash: 'aaa' };
    assert.equal(wasEdited(hashed, { exists: true, size: 1200, modified: 2000, hash: 'aaa' }), false);
    assert.equal(wasEdited(hashed, { exists: true, size: 1200, modified: 2000, hash: 'bbb' }), true);
  });
  test('without a hash to compare, a newer modification time is an edit', () => {
    assert.equal(wasEdited({ ...opened, hash: 'aaa' }, { exists: true, size: 1200, modified: 2000 }), true);
    assert.equal(wasEdited(opened, { exists: true, size: 1200, modified: 2000, hash: 'aaa' }), true);
  });
  test('a copy that is gone (cache cleared) is not an edit', () => {
    assert.equal(wasEdited(opened, { exists: false }), false);
  });
  test('without a modification time, the size decides', () => {
    assert.equal(wasEdited(opened, { exists: true, size: 1200 }), false);
    assert.equal(wasEdited(opened, { exists: true, size: 1 }), true);
  });
});

describe('conflictName', () => {
  test('goes before the extension', () => {
    assert.equal(conflictName('Notes.docx'), 'Notes (conflict).docx');
    assert.equal(conflictName('archive.tar.gz'), 'archive.tar (conflict).gz');
  });
  test('goes at the end without an extension', () => {
    assert.equal(conflictName('README'), 'README (conflict)');
    assert.equal(conflictName('.bashrc'), '.bashrc (conflict)');
  });
});

test('files opened over a week ago are no longer watched, unless an edit is still unsent', () => {
  const old = { ...opened, openedAt: 0 };
  const recent = { ...opened, path: '/Test/B.txt', openedAt: WATCH_DURATION_MS };
  const oldEdited = { ...opened, path: '/Test/C.txt', openedAt: 0 };
  assert.deepEqual(
    stillWatched([old, recent, oldEdited], WATCH_DURATION_MS + 1, (o) => o === oldEdited),
    [recent, oldEdited],
  );
});

test('one key per file on a server', () => {
  assert.equal(openedFileKey(opened), 'https://cloud.example.com|d1|/Test/Notes.docx');
});

/** A folder on a fake server that answers If-Match / If-None-Match like OpenCloud. */
function fakeServer(files: Record<string, string>, fail?: Error) {
  let version = 0;
  const uploads: string[] = [];
  const client = {
    async upload(_drive: Drive, _dir: string, local: LocalFile, _progress?: unknown, options?: { replace?: string }) {
      if (fail) throw fail;
      const current = files[local.name];
      // If-Match: that version; If-None-Match: *: no file at all
      const isAsExpected = current === options?.replace;
      if (!isAsExpected) throw new HttpError(412, 'Precondition failed');
      files[local.name] = `v${++version}`;
      uploads.push(local.name);
    },
    async list() {
      return Object.entries(files).map(([name, etag]) => ({ name, etag }) as Entry);
    },
  } as unknown as Client;
  return { client, files, uploads };
}

const edited = { exists: true, size: 1300, modified: 2000, hash: 'bbb' };

describe('sendEdit', () => {
  test('replaces the version it was opened from, and watches the new one', async () => {
    const server = fakeServer({ 'Notes.docx': 'abc' });
    const { next, savedAs } = await sendEdit(server.client, opened, edited);
    assert.equal(savedAs, 'Notes.docx');
    assert.deepEqual(server.uploads, ['Notes.docx']);
    assert.equal(next?.etag, 'v1');
    assert.equal(next?.size, 1300);
    assert.equal(next?.modified, 2000);
    assert.equal(next?.hash, 'bbb');
  });

  test('a newer version on the server is kept: the edit goes next to it', async () => {
    const server = fakeServer({ 'Notes.docx': 'someone-else' });
    const { next, savedAs } = await sendEdit(server.client, opened, edited);
    assert.equal(savedAs, 'Notes (conflict).docx');
    assert.equal(server.files['Notes.docx'], 'someone-else');
    assert.equal(next?.path, '/Test/Notes (conflict).docx');
  });

  test('a file removed on the server comes back as a conflict copy', async () => {
    const server = fakeServer({});
    const { savedAs } = await sendEdit(server.client, opened, edited);
    assert.equal(savedAs, 'Notes (conflict).docx');
  });

  test('a conflict copy that exists already gets a free name', async () => {
    const server = fakeServer({ 'Notes.docx': 'someone-else', 'Notes (conflict).docx': 'old' });
    const { savedAs } = await sendEdit(server.client, opened, edited);
    assert.equal(savedAs, 'Notes (conflict) (1).docx');
    assert.equal(server.files['Notes (conflict).docx'], 'old');
  });

  test('other errors (offline, no write access) reach the caller, with nothing uploaded', async () => {
    const offline = fakeServer({ 'Notes.docx': 'abc' }, new TypeError('Network request failed'));
    await assert.rejects(sendEdit(offline.client, opened, edited), TypeError);
    const readOnly = fakeServer({ 'Notes.docx': 'abc' }, new HttpError(403, 'Forbidden'));
    await assert.rejects(sendEdit(readOnly.client, opened, edited), HttpError);
    assert.deepEqual([...offline.uploads, ...readOnly.uploads], []);
  });
});
