/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { arrange, type Arrangement } from './arrange';
import type { Entry } from '@/api/types';

const entry = (name: string, isDir: boolean, size: number, day: number, mime = 'application/octet-stream'): Entry =>
  ({
    name,
    path: `/${name}`,
    isDir,
    size,
    modified: new Date(2026, 0, day),
    mime: isDir ? 'inode/directory' : mime,
  }) as Entry;

const entries = [
  entry('b.txt', false, 300, 3, 'text/plain'),
  entry('Photos', true, 9000, 1),
  entry('a.jpg', false, 100, 5, 'image/jpeg'),
  entry('Docs', true, 50, 4),
  entry('song 10.mp3', false, 200, 2, 'audio/mpeg'),
  entry('song 9.mp3', false, 200, 2, 'audio/mpeg'),
];
const names = (list: Entry[]) => list.map((e) => e.name);
const by = (over: Partial<Arrangement>): Arrangement => ({ sort: 'name', reverse: false, foldersFirst: true, ...over });

describe('arrange', () => {
  test('name order puts folders first and compares numbers naturally', () => {
    assert.deepEqual(names(arrange(entries, by({}))), [
      'Docs',
      'Photos',
      'a.jpg',
      'b.txt',
      'song 9.mp3',
      'song 10.mp3',
    ]);
  });

  test('newest first, largest first; reverse flips within folders and files', () => {
    assert.deepEqual(names(arrange(entries, by({ sort: 'modified' }))), [
      'Docs',
      'Photos',
      'a.jpg',
      'b.txt',
      'song 9.mp3',
      'song 10.mp3',
    ]);
    assert.deepEqual(names(arrange(entries, by({ sort: 'size', reverse: true }))), [
      'Docs',
      'Photos',
      'a.jpg',
      'song 9.mp3',
      'song 10.mp3',
      'b.txt',
    ]);
  });

  test('folders mix in when foldersFirst is off', () => {
    assert.deepEqual(names(arrange(entries, by({ sort: 'size', foldersFirst: false }))).slice(0, 2), [
      'Photos',
      'b.txt',
    ]);
  });

  test('filters by kind of file', () => {
    assert.deepEqual(names(arrange(entries, by({}), 'folders')), ['Docs', 'Photos']);
    assert.deepEqual(names(arrange(entries, by({}), 'images')), ['a.jpg']);
    assert.deepEqual(names(arrange(entries, by({}), 'media')), ['song 9.mp3', 'song 10.mp3']);
    assert.deepEqual(names(arrange(entries, by({}), 'documents')), ['b.txt']);
  });
});
