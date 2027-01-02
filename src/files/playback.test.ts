/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PlaybackRecovery } from './playback';

const source = { uri: 'https://cloud.example.com/v.mp4' };

test('after a failure it goes on with a new sign-in, every time it got further', async () => {
  const renewed: boolean[] = [];
  const recovery = new PlaybackRecovery(async (renew) => {
    renewed.push(renew);
    return source;
  });
  assert.equal(await recovery.afterFailure(300), source);
  assert.equal(await recovery.afterFailure(900), source);
  assert.deepEqual(renewed, [true, true]);
});

test('a file that fails again at the same place is given up, also right at the start', async () => {
  const recovery = new PlaybackRecovery(async () => source);
  assert.equal(await recovery.afterFailure(0), source);
  assert.equal(await recovery.afterFailure(0.2), null);
});

test('it is given up when there is no new sign-in to be had', async () => {
  const recovery = new PlaybackRecovery(async () => {
    throw new TypeError('Network request failed');
  });
  assert.equal(await recovery.afterFailure(10), null);
});
