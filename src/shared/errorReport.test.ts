/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { errorReport } from './errorReport';

test('has the version, the error once, and where it happened', () => {
  const error = new TypeError('x is undefined');
  error.stack = 'TypeError: x is undefined\n    at Folder (a.js:1)\n    at App (a.js:2)';
  assert.equal(
    errorReport(error, 'Cloudy 0.7.0'),
    'Cloudy 0.7.0\nTypeError: x is undefined\n    at Folder (a.js:1)\n    at App (a.js:2)',
  );
});

test('keeps a long stack short, and works without one', () => {
  const error = new Error('Oops');
  error.stack = ['Error: Oops', ...Array.from({ length: 100 }, (_, i) => `    at f${i}`)].join('\n');
  const lines = errorReport(error, 'v').split('\n');
  assert.equal(lines.length, 2 + 15);
  assert.equal(lines.at(-1), '    at f14');
  error.stack = undefined;
  assert.equal(errorReport(error, 'v'), 'v\nError: Oops');
});
