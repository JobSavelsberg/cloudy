/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEMO_SERVER } from '@/shared/config';
import { normalizeServer } from './server';

test('adds https to a bare host', () => {
  assert.equal(normalizeServer('cloud.example.com'), 'https://cloud.example.com');
});

test('strips paths, queries and trailing slashes from a pasted link', () => {
  assert.equal(normalizeServer('https://cloud.example.com/files/spaces/personal?x=1'), 'https://cloud.example.com');
  assert.equal(normalizeServer('https://cloud.example.com/'), 'https://cloud.example.com');
});

test('keeps http and the port', () => {
  assert.equal(normalizeServer('http://192.168.1.5:9200'), 'http://192.168.1.5:9200');
});

test('allows localhost', () => {
  assert.equal(normalizeServer('localhost:9200'), 'https://localhost:9200');
});

test('trims and lowercases', () => {
  assert.equal(normalizeServer('  Cloud.Example.COM '), 'https://cloud.example.com');
});

test('recognises the demo server in any case', () => {
  assert.equal(normalizeServer(' Demo '), DEMO_SERVER);
});

test('rejects input without a dot', () => {
  assert.throws(() => normalizeServer('cloud'));
  assert.throws(() => normalizeServer(''));
});
