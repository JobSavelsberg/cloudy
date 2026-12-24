/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { imageErrorStatus, retryDelayMs } from './imageRetry';

test('finds the HTTP status in an image error', () => {
  const busy =
    'Failed to load resource\nThere was 1 root cause:\ncom.bumptech.glide.load.HttpException(Too Many Requests, status code: 429)';
  assert.equal(imageErrorStatus(busy), 429);
  assert.equal(imageErrorStatus('Failed to load resource\njava.net.SocketTimeoutException(timeout)'), null);
});

describe('retryDelayMs', () => {
  test('waits longer each time, then gives up', () => {
    assert.deepEqual(
      [0, 1, 2, 3, 4].map((attempt) => retryDelayMs(429, attempt)),
      [1_000, 3_000, 10_000, 30_000, null],
    );
  });
  test('tries again after server errors and lost connections', () => {
    for (const status of [408, 425, 500, 503, null]) assert.equal(retryDelayMs(status, 0), 1_000);
  });
  test('an expired token is retried at once, but not in a loop', () => {
    assert.equal(retryDelayMs(401, 0), 0);
    assert.equal(retryDelayMs(401, 1), 3_000);
  });
  test('gives up at once when the server has no preview', () => {
    for (const status of [400, 403, 404]) assert.equal(retryDelayMs(status, 0), null);
  });
});
