/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { selectionSummary } from './selection';
import type { Entry } from '@/api/types';

const entry = (name: string, isDir: boolean, size: number): Entry => ({ name, path: `/${name}`, isDir, size }) as Entry;

describe('selectionSummary', () => {
  test('counts files and folders, with singular and plural', () => {
    assert.equal(selectionSummary([entry('a', false, 0)]), '1 file');
    assert.equal(
      selectionSummary([entry('a', false, 0), entry('b', false, 0), entry('C', true, 0)]),
      '2 files, 1 folder',
    );
    assert.equal(selectionSummary([entry('C', true, 0), entry('D', true, 0)]), '2 folders');
  });
  test('adds the total size when known', () => {
    assert.equal(selectionSummary([entry('a', false, 1500), entry('C', true, 38_500)]), '1 file, 1 folder · 40 kB');
  });
});
