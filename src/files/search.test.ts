/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

import { DEBOUNCE_MS, searchKey, searchState, startSearch } from './search';
import type { Client, SearchResult } from '@/api/types';

const result = (path: string) => ({ path }) as SearchResult;
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** A server whose searches answer only when the test says so. */
function fakeServer() {
  const pending: { query: string; answer: (r: SearchResult[]) => void; fail: (e: Error) => void }[] = [];
  const client = {
    search: (query: string) => new Promise<SearchResult[]>((answer, fail) => pending.push({ query, answer, fail })),
  } as unknown as Client;
  return { client, pending };
}

beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
afterEach(() => mock.timers.reset());

describe('startSearch', () => {
  test('waits for typing to pause before searching', () => {
    const server = fakeServer();
    startSearch(server.client, 'report', undefined, undefined, () => {});
    mock.timers.tick(DEBOUNCE_MS - 1);
    assert.equal(server.pending.length, 0);
    mock.timers.tick(1);
    assert.deepEqual(
      server.pending.map((p) => p.query),
      ['report'],
    );
  });

  test('typing on cancels the search before it starts', () => {
    const server = fakeServer();
    const cancel = startSearch(server.client, 'rep', undefined, undefined, () => {});
    mock.timers.tick(DEBOUNCE_MS - 1);
    cancel();
    mock.timers.tick(DEBOUNCE_MS);
    assert.equal(server.pending.length, 0);
  });

  test("an older search's answer is dropped once a newer one started", async () => {
    const server = fakeServer();
    const answers: string[] = [];
    const cancelOld = startSearch(server.client, 'rep', undefined, undefined, (a) =>
      answers.push(`old: ${a.results.length}`),
    );
    mock.timers.tick(DEBOUNCE_MS);
    cancelOld();
    startSearch(server.client, 'report', undefined, undefined, (a) => answers.push(`new: ${a.results.length}`));
    mock.timers.tick(DEBOUNCE_MS);

    server.pending[1].answer([result('/report.pdf')]);
    server.pending[0].answer([result('/a'), result('/b')]); // the slow, older one
    await settle();
    assert.deepEqual(answers, ['new: 1']);
  });

  test('a failed search gives its message and no results', async () => {
    const server = fakeServer();
    let answer: unknown;
    startSearch(server.client, 'report', undefined, undefined, (a) => (answer = a));
    mock.timers.tick(DEBOUNCE_MS);
    server.pending[0].fail(new Error('Search is not available'));
    await settle();
    assert.deepEqual(answer, { results: [], error: 'Search is not available' });
  });
});

describe('searchState', () => {
  const key = searchKey('report')!;
  const last = { key, results: [result('/report.pdf')], error: null };

  test('a query of one letter does not search', () => {
    assert.equal(searchKey(' r '), null);
    assert.deepEqual(searchState(null, last), { active: false, results: [], error: null, loading: false });
  });

  test("the previous results stay while the next search loads, but not the previous search's error", () => {
    const failed = { key, results: [], error: 'Search is not available' };
    assert.deepEqual(searchState(searchKey('reports'), last), {
      active: true,
      results: last.results,
      error: null,
      loading: true,
    });
    assert.equal(searchState(searchKey('reports'), failed).error, null);
    assert.equal(searchState(key, failed).error, 'Search is not available');
  });

  test('the same words in another folder are another search', () => {
    assert.notEqual(searchKey('report', undefined, '/Docs'), searchKey('report', undefined, '/Music'));
  });
});
