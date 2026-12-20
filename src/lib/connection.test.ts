/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { createConnection } from './connection';

function setup() {
  let probes = 0;
  const refreshes: (string | undefined)[] = [];
  const connection = createConnection(
    () => probes++,
    (except) => refreshes.push(except),
    5_000,
  );
  let changes = 0;
  connection.subscribe(() => changes++);
  return { connection, refreshes, probes: () => probes, changes: () => changes };
}

beforeEach(() => mock.timers.enable({ apis: ['setInterval'] }));
afterEach(() => mock.timers.reset());

test('starts online and does not probe', () => {
  const { connection, probes } = setup();
  assert.equal(connection.offline, false);
  mock.timers.tick(60_000);
  assert.equal(probes(), 0);
});

test('one failed load puts the whole app offline, once', () => {
  const { connection, changes } = setup();
  connection.failed(connection.begin());
  connection.failed(connection.begin());
  assert.equal(connection.offline, true);
  assert.equal(changes(), 1);
});

test('a load replaced by a newer one still counts when it fails', () => {
  // Browsing on: the first folder's load is outdated, but its failure says the connection is gone
  const { connection } = setup();
  const first = connection.begin();
  connection.begin();
  connection.failed(first);
  assert.equal(connection.offline, true);
});

test('probes every 5 seconds while offline', () => {
  const { connection, probes } = setup();
  connection.failed(connection.begin());
  mock.timers.tick(4_999);
  assert.equal(probes(), 0);
  mock.timers.tick(1);
  assert.equal(probes(), 1);
  mock.timers.tick(10_000);
  assert.equal(probes(), 3);
});

test('an answer puts the app back online and refreshes the other screens', () => {
  const { connection, refreshes, probes, changes } = setup();
  connection.failed(connection.begin());
  connection.answered(connection.begin(), 'list|a');
  assert.equal(connection.offline, false);
  assert.equal(changes(), 2);
  assert.deepEqual(refreshes, ['list|a']);
  mock.timers.tick(60_000);
  assert.equal(probes(), 0, 'no more probing');
});

test('a load stuck on the dead connection failing later does not put the app offline again', () => {
  const { connection } = setup();
  connection.failed(connection.begin());
  const stuck = connection.begin();
  connection.answered(connection.begin());
  connection.failed(stuck);
  assert.equal(connection.offline, false);
});

test('a load started after the last answer can put the app offline again', () => {
  const { connection, probes } = setup();
  connection.failed(connection.begin());
  connection.answered(connection.begin());
  connection.failed(connection.begin());
  assert.equal(connection.offline, true);
  mock.timers.tick(5_000);
  assert.equal(probes(), 1);
});

test('answers while online change nothing', () => {
  const { connection, refreshes, changes } = setup();
  connection.answered(connection.begin(), 'list|a');
  assert.equal(changes(), 0);
  assert.deepEqual(refreshes, []);
});

test('coming back to the app probes at once, only while offline', () => {
  const { connection, probes } = setup();
  connection.resumed();
  assert.equal(probes(), 0);
  connection.failed(connection.begin());
  connection.resumed();
  assert.equal(probes(), 1);
});

test('unsubscribed listeners are not called', () => {
  const connection = createConnection(
    () => {},
    () => {},
  );
  let calls = 0;
  const stop = connection.subscribe(() => calls++);
  stop();
  connection.failed(connection.begin());
  assert.equal(calls, 0);
});
