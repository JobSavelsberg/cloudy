/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { File } from 'expo-file-system';

import { OpenCloudClient, UPLOAD_IN_PARTS_FROM } from './opencloud';
import { creationHeaders, nextPartSize } from './tus';
import type { Drive } from './types';
import { file as davFile, multistatus, ROOT } from './webdav.fixtures';

const SERVER = 'https://cloud.example.com';
const drive: Drive = { id: 'abc$123', name: 'Personal', type: 'personal', webDavUrl: ROOT };
const SIZE = UPLOAD_IN_PARTS_FROM + 1000;

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** A server that takes uploads in parts, keeping what it got. */
function fakeServer() {
  const server = {
    supportsParts: true,
    received: '',
    /** Path of the finished file, or one that is in the way. */
    existing: null as { size: number } | null,
    exists: false,
    log: [] as string[],
    /** Runs before a part is taken; can throw to lose the connection. */
    beforePart: undefined as (() => void) | undefined,
    afterPart: undefined as (() => void) | undefined,
  };
  const tus = { extension: 'creation,creation-with-upload', max_chunk_size: 10_000_000 };
  const capabilities = () => ({
    ocs: { data: { capabilities: { files: server.supportsParts ? { tus_support: tus } : {} } } },
  });
  const answers: Record<string, (url: string, init: RequestInit) => Response> = {
    GET: () => Response.json(capabilities()),
    PROPFIND: () =>
      server.existing
        ? new Response(multistatus(davFile('/dav/spaces/abc%24123/big.bin', server.existing.size)), { status: 207 })
        : new Response('', { status: 404 }),
    POST: () => {
      server.exists = true;
      server.received = '';
      return new Response(null, { status: 201, headers: { Location: `${SERVER}/data/key-1` } });
    },
    PUT: () => {
      if (server.existing) return new Response('', { status: 201 }); // like the real one: it just replaces
      server.existing = { size: 5 };
      server.afterPart?.();
      return new Response('', { status: 201 });
    },
    HEAD: () =>
      server.exists
        ? new Response(null, { status: 200, headers: { 'Upload-Offset': String(server.received.length) } })
        : new Response(null, { status: 404 }),
    PATCH: (_url, init) => {
      server.beforePart?.();
      const offset = Number((init.headers as Record<string, string>)['Upload-Offset']);
      if (offset !== server.received.length) return new Response(null, { status: 409 });
      server.received += new TextDecoder().decode(init.body as Uint8Array);
      if (server.received.length === SIZE) {
        server.exists = false;
        server.existing = { size: SIZE };
      }
      server.afterPart?.();
      return new Response(null, { status: 204, headers: { 'Upload-Offset': String(server.received.length) } });
    },
  };
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    if (method !== 'GET') server.log.push(method);
    return answers[method](url, init);
  }) as typeof fetch;
  return server;
}

const content = Array.from({ length: SIZE }, (_, i) => String.fromCharCode(97 + (i % 26))).join('');
const local = { uri: 'file:///big.bin', name: 'big.bin', mime: 'application/octet-stream' };
new File(local.uri).writeSync(content);

function newUpload() {
  const client = new OpenCloudClient(SERVER, { getToken: async () => 'token', currentToken: () => 'token' });
  const session = {
    url: null as string | null,
    save(url: string | null) {
      session.url = url;
    },
  };
  const progress: number[] = [];
  const run = () => client.upload(drive, '/', local, (p) => progress.push(p), { session });
  return { run, session, progress };
}

/** What Expo's fetch throws on Android: a plain error with whatever text it got. */
const lost = () => {
  throw new Error('fetch failed: stream was reset: CANCEL');
};

describe('uploading a big file in parts', () => {
  test('sends it whole, checking just before the end that the name is still free', async () => {
    const server = fakeServer();
    const { run, session, progress } = newUpload();
    await run();
    assert.equal(server.received === content, true);
    assert.deepEqual(server.log.slice(-2), ['PROPFIND', 'PATCH']);
    assert.equal(progress.at(-1), 1);
    assert.equal(session.url, null);
  });

  test('goes on where it stopped', async () => {
    const server = fakeServer();
    const { run, session } = newUpload();
    let parts = 0;
    server.beforePart = () => ++parts === 3 && lost();
    await assert.rejects(run(), TypeError);
    assert.equal(session.url, `${SERVER}/data/key-1`);
    const had = server.received.length;
    assert.ok(had > 0);
    server.beforePart = undefined;
    server.log = [];
    await run();
    assert.equal(server.log[0], 'HEAD');
    assert.equal(server.log.includes('POST'), false);
    assert.equal(server.received === content, true);
  });

  test('a part that arrived while its answer got lost is not sent twice', async () => {
    const server = fakeServer();
    const { run } = newUpload();
    let parts = 0;
    server.afterPart = () => ++parts === 2 && lost();
    await assert.rejects(run(), TypeError);
    await run();
    assert.equal(server.received === content, true);
  });

  test('when only the last answer got lost, it is done: no second copy', async () => {
    const server = fakeServer();
    const { run, session } = newUpload();
    server.afterPart = () => server.received.length === SIZE && lost();
    await assert.rejects(run(), TypeError);
    server.log = [];
    await run();
    assert.deepEqual(server.log, ['HEAD', 'PROPFIND']);
    assert.equal(session.url, null);
  });

  test('an upload that expired starts again', async () => {
    const server = fakeServer();
    const { run, session } = newUpload();
    session.url = `${SERVER}/data/old`;
    await run();
    assert.equal(server.received === content, true);
  });

  test('never replaces a file that appeared meanwhile', async () => {
    const server = fakeServer();
    const { run, session } = newUpload();
    server.beforePart = () => (server.existing = { size: 5 });
    await assert.rejects(run(), (e: { status?: number }) => e.status === 412);
    assert.deepEqual(server.existing, { size: 5 });
    assert.ok(server.received.length < SIZE);
    assert.equal(session.url, null);
  });
});

describe('uploading a small file in one go', () => {
  const small = { uri: 'file:///big.bin', name: 'big.bin', mime: 'text/plain', size: 5 };
  const newClient = () => new OpenCloudClient(SERVER, { getToken: async () => 'token', currentToken: () => 'token' });
  const newSession = () => {
    const session = {
      url: null as string | null,
      save(url: string | null) {
        session.url = url;
      },
    };
    return session;
  };

  test('never replaces a file, though the server would', async () => {
    const server = fakeServer();
    server.existing = { size: 99 };
    await assert.rejects(newClient().upload(drive, '/', small), (e: { status?: number }) => e.status === 412);
    assert.deepEqual(server.log, ['PROPFIND']);
  });

  test('when only the answer got lost, a next try sees that it arrived', async () => {
    const server = fakeServer();
    const session = newSession();
    server.afterPart = lost;
    const aborter = new AbortController();
    aborter.abort(); // as when the connection is gone: no second try right away
    const upload = () => newClient().upload(drive, '/', small, undefined, { session, signal: aborter.signal });
    await assert.rejects(upload(), TypeError);
    server.log = [];
    await upload();
    assert.deepEqual(server.log, ['PROPFIND']);
  });
});

test('the file name reaches the server whatever is in it', () => {
  const headers = creationHeaders({ name: 'Zoë’s 日本.pdf', mime: 'application/pdf', size: 3 });
  const encoded = /filename ([^,]+)/.exec(headers['Upload-Metadata'])![1];
  assert.equal(Buffer.from(encoded, 'base64').toString('utf8'), 'Zoë’s 日本.pdf');
});

test('parts grow on a fast connection and shrink on a slow one', () => {
  const MB = 1024 * 1024;
  assert.equal(nextPartSize(MB, 200, 8 * MB), 2 * MB);
  assert.equal(nextPartSize(8 * MB, 200, 8 * MB), 8 * MB);
  assert.equal(nextPartSize(MB, 2_500, 8 * MB), MB);
  assert.equal(nextPartSize(MB, 10_000, 8 * MB), MB / 2);
  assert.equal(nextPartSize(MB / 4, 60_000, 8 * MB), MB / 4);
});
