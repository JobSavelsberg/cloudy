/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { fetchFromServer, isNetworkError, requestError, withTimeout } from './network';

beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
afterEach(() => mock.timers.reset());

test('passes on an answer in time', async () => {
  assert.equal(await withTimeout(async () => 'ok', 1000), 'ok');
});

test('passes on an error in time', async () => {
  await assert.rejects(
    withTimeout(async () => {
      throw new Error('HTTP 500');
    }, 1000),
    /HTTP 500/,
  );
});

test('a request that hangs fails as a lost connection, and is aborted', async () => {
  let signal: AbortSignal | undefined;
  const result = withTimeout((s) => {
    signal = s;
    return new Promise<never>(() => {});
  }, 12_000);
  mock.timers.tick(11_999);
  assert.equal(signal?.aborted, false);
  mock.timers.tick(1);
  const error = await result.catch((e: unknown) => e);
  assert.ok(isNetworkError(error), 'counts as offline');
  assert.equal(signal?.aborted, true);
});

test('tells a missing connection from an answer by the server', () => {
  assert.equal(isNetworkError(new TypeError('Network request failed')), true);
  assert.equal(isNetworkError(new Error('Unable to resolve host "cloud.example"')), true);
  assert.equal(isNetworkError(new Error('Not found')), false);
  assert.equal(isNetworkError(new Error('Session expired, please sign in again')), false);
});

test('a request without an answer is a lost connection, whatever the text says', async () => {
  const realFetch = globalThis.fetch;
  try {
    for (const text of [
      'stream was reset: CANCEL',
      'unexpected end of stream',
      'Software caused connection abort',
      'closed',
    ]) {
      globalThis.fetch = async () => {
        throw new Error(`fetch failed: ${text}`);
      };
      await assert.rejects(
        fetchFromServer('https://cloud.example.com'),
        (e) => isNetworkError(e) && String(e).includes(text),
      );
    }
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('an untrusted certificate or a full phone is not', () => {
  for (const text of [
    'Trust anchor for certification path not found',
    'write failed: ENOSPC (No space left on device)',
  ])
    assert.equal(isNetworkError(requestError(new Error(text))), false);
});
