/// <reference types="node" />
import assert from 'node:assert/strict';
import { beforeEach, afterEach, mock, test } from 'node:test';

import { createConnection } from './connection';

function setup() {
  const retries: (string | undefined)[] = [];
  const connection = createConnection((except) => retries.push(except), 15_000);
  let changes = 0;
  connection.subscribe(() => changes++);
  return { connection, retries, changes: () => changes };
}

beforeEach(() => mock.timers.enable({ apis: ['setInterval'] }));
afterEach(() => mock.timers.reset());

test('starts online and does not retry', () => {
  const { connection, retries } = setup();
  assert.equal(connection.offline, false);
  mock.timers.tick(60_000);
  assert.deepEqual(retries, []);
});

test('one failed load puts the whole app offline, once', () => {
  const { connection, changes } = setup();
  connection.failed();
  connection.failed();
  assert.equal(connection.offline, true);
  assert.equal(changes(), 1);
});

test('retries what is on screen every 15 seconds while offline', () => {
  const { connection, retries } = setup();
  connection.failed();
  mock.timers.tick(14_999);
  assert.equal(retries.length, 0);
  mock.timers.tick(1);
  assert.equal(retries.length, 1);
  mock.timers.tick(30_000);
  assert.equal(retries.length, 3);
});

test('an answer puts the app back online and refreshes the other screens', () => {
  const { connection, retries, changes } = setup();
  connection.failed();
  connection.answered('list|a');
  assert.equal(connection.offline, false);
  assert.equal(changes(), 2);
  // Everything but the screen that just got its answer
  assert.deepEqual(retries, ['list|a']);
  // and no more retrying
  mock.timers.tick(60_000);
  assert.deepEqual(retries, ['list|a']);
});

test('answers while online change nothing', () => {
  const { connection, retries, changes } = setup();
  connection.answered('list|a');
  assert.equal(changes(), 0);
  assert.deepEqual(retries, []);
});

test('coming back to the app retries at once, only while offline', () => {
  const { connection, retries } = setup();
  connection.resumed();
  assert.equal(retries.length, 0);
  connection.failed();
  connection.resumed();
  assert.equal(retries.length, 1);
});

test('going offline again restarts the retries', () => {
  const { connection, retries } = setup();
  connection.failed();
  connection.answered();
  retries.length = 0;
  connection.failed();
  mock.timers.tick(15_000);
  assert.equal(retries.length, 1);
});

test('unsubscribed listeners are not called', () => {
  const connection = createConnection(() => {});
  let calls = 0;
  const stop = connection.subscribe(() => calls++);
  stop();
  connection.failed();
  assert.equal(calls, 0);
});
