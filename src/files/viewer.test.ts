/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isViewable, viewableIn } from './viewer';
import type { Entry } from '@/api/types';

const entry = (name: string, mime: string, isDir = false, size = 1) =>
  ({ name, path: `/${name}`, mime, isDir, size }) as Entry;

test('photos, videos and audio open in the viewer; folders and PDFs do not', () => {
  assert.equal(isViewable(entry('a.jpg', 'image/jpeg')), true);
  assert.equal(isViewable(entry('b.heic', 'image/heic')), true);
  assert.equal(isViewable(entry('c.pdf', 'application/pdf')), false);
  assert.equal(isViewable(entry('d.mp4', 'video/mp4')), true);
  assert.equal(isViewable(entry('e.mp3', 'audio/mpeg')), true);
  assert.equal(isViewable(entry('Photos', 'httpd/unix-directory', true)), false);
});

test("what the viewer shows of a folder comes in the folder's order, without the other files", () => {
  const entries = [
    entry('b.png', 'image/png', false, 5),
    entry('notes.txt', 'text/plain'),
    entry('a.jpg', 'image/jpeg', false, 9),
    entry('Album', '', true),
  ];
  assert.deepEqual(
    viewableIn(entries, { sort: 'name', reverse: false, foldersFirst: true }).map((e) => e.name),
    ['a.jpg', 'b.png'],
  );
  assert.deepEqual(
    viewableIn(entries, { sort: 'size', reverse: false, foldersFirst: true }).map((e) => e.name),
    ['a.jpg', 'b.png'],
  );
  assert.deepEqual(
    viewableIn(entries, { sort: 'size', reverse: true, foldersFirst: true }).map((e) => e.name),
    ['b.png', 'a.jpg'],
  );
});
