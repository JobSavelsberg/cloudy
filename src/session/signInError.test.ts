/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NotOpenCloudError, signInErrorMessage } from './signInError';

const server = 'https://cloud.example.com';

test('a request that hangs: the server is not answering', () => {
  assert.match(
    signInErrorMessage(new TypeError('Network request timed out'), server),
    /^cloud\.example\.com isn't answering/,
  );
});

test('the VPN hint only shows when the server never answered', () => {
  const timeout = new TypeError('Network request timed out');
  assert.match(signInErrorMessage(timeout, server, true), /If you use a VPN/);
  assert.doesNotMatch(signInErrorMessage(timeout, server), /VPN/);
  for (const e of [
    new Error('Unable to resolve host'),
    new Error('SSLHandshakeException'),
    new NotOpenCloudError(),
    new Error('Something odd'),
  ]) {
    assert.doesNotMatch(signInErrorMessage(e, server, true), /VPN/);
  }
});

test('a name that cannot be looked up: wrong address or no internet', () => {
  const e = new Error(
    'fetch failed: java.net.UnknownHostException: Unable to resolve host "cloud.example.com": No address associated with hostname',
  );
  assert.equal(
    signInErrorMessage(e, server),
    "Can't find cloud.example.com. Check the address and your internet connection.",
  );
});

test('a refused or failed connection', () => {
  assert.match(signInErrorMessage(new TypeError('Network request failed'), server), /^Can't reach cloud\.example\.com/);
  assert.match(
    signInErrorMessage(new Error('failed to connect to cloud.example.com/1.2.3.4 (port 443)'), server),
    /^Can't reach/,
  );
});

test('an untrusted certificate', () => {
  const e = new Error(
    'javax.net.ssl.SSLHandshakeException: java.security.cert.CertPathValidatorException: Trust anchor for certification path not found.',
  );
  assert.match(signInErrorMessage(e, server), /certificate of cloud\.example\.com isn't trusted/);
});

test('a website that is not OpenCloud', () => {
  assert.equal(
    signInErrorMessage(new SyntaxError('JSON Parse error: Unexpected character: <'), server),
    "cloud.example.com doesn't look like an OpenCloud server.",
  );
  assert.equal(
    signInErrorMessage(new NotOpenCloudError(), server),
    "cloud.example.com doesn't look like an OpenCloud server.",
  );
});

test('a browser still open from the last try', () => {
  assert.match(
    signInErrorMessage(new Error('WebBrowser is already open, only one can be open at a time'), server),
    /still open/,
  );
});

test('anything else keeps the original message', () => {
  assert.equal(
    signInErrorMessage(new Error('Something odd'), server),
    "Couldn't sign in at cloud.example.com: Something odd",
  );
});
