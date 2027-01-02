/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { Directory, File, Paths } from 'expo-file-system';

import { sha1 } from '../../modules/file-access';
import { OpenCloudClient, UPLOAD_IN_PARTS_FROM } from './opencloud';
import { creationHeaders, nextPartSize, settling } from './tus';
import type { Drive } from './types';
import { parseListing } from './webdav';
import { file as davFile, multistatus, ROOT } from './webdav.fixtures';

const SERVER = 'https://cloud.example.com';
const drive: Drive = { id: 'abc$123', name: 'Personal', type: 'personal', webDavUrl: ROOT };
const SIZE = UPLOAD_IN_PARTS_FROM + 1000;

settling.waitMs = 0;

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Like OpenCloud: whatever arrives is added to the end, and only the whole is checked, when complete. */
function fakeServer() {
  const server = {
    supportsParts: true,
    received: '',
    /** Path of the finished file, or one that is in the way. */
    existing: null as { size: number } | null,
    exists: false,
    log: [] as string[],
    checksum: '',
    /** What is left of a part that was cut off: comes in after that many other requests. */
    late: null as { bytes: string; after: number } | null,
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
    POST: (_url, init) => {
      server.exists = true;
      const metadata = (init.headers as Record<string, string>)['Upload-Metadata'];
      server.checksum = Buffer.from(/checksum ([^,]+)/.exec(metadata)?.[1] ?? '', 'base64').toString();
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
      const part = new TextDecoder().decode(init.body as Uint8Array);
      arriveLate(); // after the check of the offset, as nothing is locked
      server.received += part;
      if (offset + part.length === SIZE) {
        server.exists = false;
        if (server.checksum && server.received !== content) {
          return new Response(null, { status: 500 });
        }
        server.existing = { size: SIZE };
      }
      server.afterPart?.();
      return new Response(null, { status: 204, headers: { 'Upload-Offset': String(offset + part.length) } });
    },
  };
  const arriveLate = () => {
    if (!server.late || server.late.after-- > 0) return;
    server.received += server.late.bytes;
    server.late = null;
  };
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    if (method !== 'GET') server.log.push(method);
    const answer = answers[method](url, init);
    if (method === 'HEAD') arriveLate();
    return answer;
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
    assert.equal(server.checksum, `sha1 ${await sha1(local.uri)}`);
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

  /** Cuts off the third part: the server gets the rest of it `after` that many answers. */
  async function cutOff(server: ReturnType<typeof fakeServer>, run: () => Promise<void>, after: number) {
    let parts = 0;
    server.beforePart = () => ++parts === 3 && lost();
    await assert.rejects(run(), TypeError);
    server.beforePart = undefined;
    server.log = [];
    const from = server.received.length;
    server.late = { bytes: content.slice(from, from + 1000), after };
  }

  test('goes on only once what was left of a cut off part has come in', async () => {
    const server = fakeServer();
    const { run } = newUpload();
    await cutOff(server, run, 0);
    await run();
    assert.equal(server.received === content, true);
    assert.equal(server.log.includes('POST'), false);
  });

  test('starts over when the rest of a cut off part came in between', async () => {
    const server = fakeServer();
    const { run, session } = newUpload();
    await cutOff(server, run, 2);
    await run();
    assert.equal(server.log.filter((method) => method === 'POST').length, 1);
    assert.equal(server.received === content, true);
    assert.equal(session.url, null);
  });

  test('a file that is damaged at the end is refused and sent again, but not for ever', async () => {
    const server = fakeServer();
    const { run, session } = newUpload();
    const damage = () => (server.received = `#${server.received.slice(1)}`);
    let isDamaged = false;
    server.afterPart = () => {
      if (!isDamaged) damage();
      isDamaged = true;
    };
    await run();
    assert.equal(server.received === content, true);

    server.existing = null;
    server.afterPart = damage;
    await assert.rejects(run(), /arrived damaged/);
    assert.equal(server.existing, null);
    assert.equal(session.url, null);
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

describe('keeping a file that was just uploaded', () => {
  const upload = { ...local, name: 'big.bin', mime: 'video/mp4' };
  const newClient = () => new OpenCloudClient(SERVER, { getToken: async () => 'token', currentToken: () => 'token' });
  const kept = async (file: typeof upload, serverSize: number) => {
    const server = fakeServer();
    server.existing = { size: serverSize };
    const client = newClient();
    await client.keepUploaded(drive, '/', file);
    return { server, client };
  };

  test('opening it needs no download', async () => {
    const { server, client } = await kept(upload, SIZE);
    const [entry] = parseListing(multistatus(davFile('/dav/spaces/abc%24123/big.bin', SIZE)), ROOT, '/');
    server.log = [];
    const uri = await client.download(drive, entry);
    assert.equal(new File(uri).textSync() === content, true);
    assert.deepEqual(server.log, []);
  });

  test('not when the server has something else, and not for photos', async () => {
    new Directory(Paths.cache, 'files').delete();
    await kept(upload, 5);
    await kept({ ...upload, mime: 'image/jpeg' }, SIZE);
    assert.equal(new Directory(Paths.cache, 'files').exists, false);
  });
});

test('the file name reaches the server whatever is in it', () => {
  const headers = creationHeaders({ name: 'Zoë’s 日本.pdf', mime: 'application/pdf', size: 3, sha1: '' });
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
