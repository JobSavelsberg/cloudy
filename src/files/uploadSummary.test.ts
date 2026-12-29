/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { UploadItem } from './uploadQueue';
import { uploadSummary } from './uploadSummary';

let id = 0;
const item = (name: string, status: UploadItem['status'], over: Partial<UploadItem> = {}): UploadItem => ({
  id: id++,
  name,
  progress: 0,
  status,
  ...over,
});
const texts = (...items: UploadItem[]) => {
  const summary = uploadSummary(items);
  return [summary?.title, summary?.body];
};

test('nothing to say without uploads', () => {
  assert.equal(uploadSummary([]), null);
});

test('while uploading: the file, or how many', () => {
  assert.deepEqual(texts(item('a', 'queued')), ['Uploading a', undefined]);
  assert.deepEqual(texts(item('a', 'done'), item('b', 'uploading'), item('c', 'queued')), ['Uploading 2 of 3', 'b']);
  const summary = uploadSummary([item('a', 'done'), item('b', 'uploading', { progress: 0.5 })]);
  assert.equal(summary?.progress, 0.75);
  assert.equal(summary?.isActive, true);
});

test('afterwards: what failed, otherwise what was uploaded', () => {
  assert.deepEqual(texts(item('a', 'done')), ['Uploaded a', undefined]);
  assert.deepEqual(texts(item('a', 'done'), item('b', 'done')), ['Uploaded 2 files', undefined]);
  assert.deepEqual(texts(item('a', 'done'), item('b', 'error', { error: 'No space' })), [
    "Couldn't upload b",
    'No space',
  ]);
  assert.deepEqual(texts(item('a', 'error', { error: 'X' }), item('b', 'error')), ['2 uploads failed', 'X']);
});
