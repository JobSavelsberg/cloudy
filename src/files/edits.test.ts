/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { conflictName, type Opened, openedKey, stillWatched, WATCH_FOR, wasEdited } from './edits';

const opened: Opened = {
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
  const recent = { ...opened, path: '/Test/B.txt', openedAt: WATCH_FOR };
  const oldEdited = { ...opened, path: '/Test/C.txt', openedAt: 0 };
  assert.deepEqual(stillWatched([old, recent, oldEdited], WATCH_FOR + 1, (o) => o === oldEdited), [recent, oldEdited]);
});

test('one key per file on a server', () => {
  assert.equal(openedKey(opened), 'https://cloud.example.com|d1|/Test/Notes.docx');
});
