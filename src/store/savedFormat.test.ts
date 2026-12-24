/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { reviveDates, savedFileName } from './savedFormat';

describe('savedFileName', () => {
  test('is a stable file name, different for different keys', () => {
    const key = 'list|https://cloud.example|drive-1|/Documents/Work';
    assert.equal(savedFileName(key), savedFileName(key));
    assert.match(savedFileName(key), /^[0-9a-f]{16}\.json$/);
    assert.notEqual(savedFileName(key), savedFileName(key + '/2026'));
  });
});

describe('reviveDates', () => {
  test('brings back the dates in a saved listing', () => {
    const modified = new Date(2026, 11, 19, 20, 30);
    const [entry] = JSON.parse(JSON.stringify([{ name: 'a', modified }]), reviveDates) as {
      name: string;
      modified: Date;
    }[];
    assert.ok(entry.modified instanceof Date);
    assert.equal(entry.modified.getTime(), modified.getTime());
    assert.equal(entry.name, 'a');
  });
  test('leaves a missing date as null', () => {
    assert.deepEqual(JSON.parse('{"modified":null}', reviveDates), { modified: null });
  });
});
