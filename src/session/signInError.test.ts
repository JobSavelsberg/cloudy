/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NotOpenCloudError, signInError } from './signInError';

const server = 'https://cloud.example.com';

test('a request that hangs: the server is not answering', () => {
  assert.match(signInError(new TypeError('Network request timed out'), server), /^cloud\.example\.com isn't answering/);
});

test('a name that cannot be looked up: wrong address or no internet', () => {
  const e = new Error('fetch failed: java.net.UnknownHostException: Unable to resolve host "cloud.example.com": No address associated with hostname');
  assert.equal(signInError(e, server), "Can't find cloud.example.com. Check the address and your internet connection.");
});

test('a refused or failed connection', () => {
  assert.match(signInError(new TypeError('Network request failed'), server), /^Can't reach cloud\.example\.com/);
  assert.match(signInError(new Error('failed to connect to cloud.example.com/1.2.3.4 (port 443)'), server), /^Can't reach/);
});

test('an untrusted certificate', () => {
  const e = new Error('javax.net.ssl.SSLHandshakeException: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.');
  assert.match(signInError(e, server), /certificate of cloud\.example\.com isn't trusted/);
});

test('a website that is not OpenCloud', () => {
  assert.equal(signInError(new SyntaxError('JSON Parse error: Unexpected character: <'), server), "cloud.example.com doesn't look like an OpenCloud server.");
  assert.equal(signInError(new NotOpenCloudError(), server), "cloud.example.com doesn't look like an OpenCloud server.");
});

test('a browser still open from the last try', () => {
  assert.match(signInError(new Error('WebBrowser is already open, only one can be open at a time'), server), /still open/);
});

test('anything else keeps the original message', () => {
  assert.equal(signInError(new Error('Something odd'), server), "Couldn't sign in at cloud.example.com: Something odd");
});
