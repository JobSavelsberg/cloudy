/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { isNetworkError, reviveDates, savedName } from './savedFormat';
import { HttpError } from './types';

describe('savedName', () => {
  test('is a stable file name, different for different keys', () => {
    const key = 'list|https://cloud.example|drive-1|/Documents/Work';
    assert.equal(savedName(key), savedName(key));
    assert.match(savedName(key), /^[0-9a-f]{16}\.json$/);
    assert.notEqual(savedName(key), savedName(key + '/2026'));
  });
});

describe('reviveDates', () => {
  test('brings back the dates in a saved listing', () => {
    const modified = new Date(2026, 11, 19, 20, 30);
    const [entry] = JSON.parse(JSON.stringify([{ name: 'a', modified }]), reviveDates) as { name: string; modified: Date }[];
    assert.ok(entry.modified instanceof Date);
    assert.equal(entry.modified.getTime(), modified.getTime());
    assert.equal(entry.name, 'a');
  });
  test('leaves a missing date as null', () => {
    assert.deepEqual(JSON.parse('{"modified":null}', reviveDates), { modified: null });
  });
});

describe('isNetworkError', () => {
  test('tells a missing connection from an answer by the server', () => {
    assert.equal(isNetworkError(new TypeError('Network request failed')), true);
    assert.equal(isNetworkError(new Error('Unable to resolve host "cloud.example"')), true);
    assert.equal(isNetworkError(new HttpError(404, 'Not found')), false);
    assert.equal(isNetworkError(new Error('Session expired, please sign in again')), false);
  });
});
