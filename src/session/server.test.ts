/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DEMO_SERVER } from '@/shared/config';
import { normalizeServerUrl } from './server';

test('adds https to a bare host', () => {
  assert.equal(normalizeServerUrl('cloud.example.com'), 'https://cloud.example.com');
});

test('strips paths, queries and trailing slashes from a pasted link', () => {
  assert.equal(normalizeServerUrl('https://cloud.example.com/files/spaces/personal?x=1'), 'https://cloud.example.com');
  assert.equal(normalizeServerUrl('https://cloud.example.com/'), 'https://cloud.example.com');
});

test('keeps http and the port', () => {
  assert.equal(normalizeServerUrl('http://192.168.1.5:9200'), 'http://192.168.1.5:9200');
});

test('allows localhost', () => {
  assert.equal(normalizeServerUrl('localhost:9200'), 'https://localhost:9200');
});

test('trims and lowercases', () => {
  assert.equal(normalizeServerUrl('  Cloud.Example.COM '), 'https://cloud.example.com');
});

test('without the demo, its name is not a server address', () => {
  assert.throws(() => normalizeServerUrl('demo', false), /does not look like a server address/);
});

test('recognises the demo server in any case', () => {
  assert.equal(normalizeServerUrl(' Demo '), DEMO_SERVER);
});

test('rejects input without a dot', () => {
  assert.throws(() => normalizeServerUrl('cloud'));
  assert.throws(() => normalizeServerUrl(''));
});
