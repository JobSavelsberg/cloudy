/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { enterFolder, goUp, jumpTo } from './pathStack';

test('going into folders and back up', () => {
  const inside = enterFolder(enterFolder(['/'], '/A'), '/A/B');
  assert.deepEqual(inside, ['/', '/A', '/A/B']);
  assert.deepEqual(goUp(inside), ['/', '/A']);
  assert.deepEqual(goUp(['/A']), ['/A']);
});

test('jumping to a folder on the way here goes back to it', () => {
  assert.deepEqual(jumpTo(['/', '/A', '/A/B'], '/A'), ['/', '/A']);
});

test('jumping to a folder that was skipped starts there', () => {
  // Opened /A/B straight from a search result, so / and /A were never on screen
  assert.deepEqual(jumpTo(['/A/B'], '/A'), ['/A']);
});
