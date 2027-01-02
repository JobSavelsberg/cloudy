/// <reference types="node" />
import assert from 'node:assert/strict';
import { afterEach, describe, mock, test } from 'node:test';
import { File } from 'expo-file-system';

import { OpenCloudClient, type TokenSource } from './opencloud';
import { type Drive, type Entry, HttpError } from './types';
import { PROPFIND_BODY } from './webdav';
import { file, folder, multistatus, ROOT } from './webdav.fixtures';

const SERVER = 'https://cloud.example.com';
const personal: Drive = { id: 'abc$123', name: 'Personal', type: 'personal', webDavUrl: ROOT };
const project: Drive = { id: 'def$456', name: 'Project', type: 'project', webDavUrl: `${SERVER}/dav/spaces/def%24456` };
const entry = { path: '/Docs/My notes.txt', name: 'My notes.txt' } as Entry;

type Call = { url: string; method: string; headers: Record<string, string>; body?: string };

/** A fake server: answers each request in turn, and records what was asked. */
function serve(...answers: (Response | (() => Promise<Response>))[]) {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({
      url,
      method: init.method ?? 'GET',
      headers: init.headers as Record<string, string>,
      body: init.body as string | undefined,
    });
    const answer = answers.shift();
    if (!answer) throw new Error(`Unexpected request: ${init.method ?? 'GET'} ${url}`);
    return typeof answer === 'function' ? answer() : answer;
  }) as typeof fetch;
  return calls;
}

function tokens(): TokenSource & { forced: number } {
  let n = 1;
  return {
    forced: 0,
    async getToken(force) {
      if (force) {
        this.forced++;
        n++;
      }
      return `token-${n}`;
    },
    currentToken: () => `token-${n}`,
  };
}

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  mock.timers.reset();
});

describe('OpenCloudClient', () => {
  test('lists a folder with PROPFIND on its encoded path', async () => {
    const calls = serve(
      new Response(
        multistatus(folder('/dav/spaces/abc%24123/Docs/'), file('/dav/spaces/abc%24123/Docs/a%20b.txt', 5)),
        { status: 207 },
      ),
    );
    const entries = await new OpenCloudClient(SERVER, tokens()).list(personal, '/Docs');

    assert.equal(calls[0].method, 'PROPFIND');
    assert.equal(calls[0].url, `${ROOT}/Docs`);
    assert.equal(calls[0].headers.Depth, '1');
    assert.equal(calls[0].headers.Authorization, 'Bearer token-1');
    assert.equal(calls[0].body, PROPFIND_BODY);
    assert.deepEqual(
      entries.map((e) => e.path),
      ['/Docs/a b.txt'],
    );
  });

  test('lists spaces with friendly names, leaving out trashed spaces and mount points', async () => {
    const calls = serve(
      Response.json({
        value: [
          {
            id: 'p',
            name: 'Alex',
            driveType: 'personal',
            root: { webDavUrl: `${SERVER}/dav/spaces/p/` },
            quota: { used: 10, total: 0 },
          },
          { id: 's', name: 'Shares', driveType: 'virtual', root: { webDavUrl: `${SERVER}/dav/spaces/s` } },
          {
            id: 'old',
            name: 'Old',
            driveType: 'project',
            root: { webDavUrl: `${SERVER}/dav/spaces/old`, deleted: { state: 'trashed' } },
          },
          { id: 'm', name: 'Mount', driveType: 'mountpoint', root: { webDavUrl: `${SERVER}/dav/spaces/m` } },
        ],
      }),
    );
    const drives = await new OpenCloudClient(SERVER, tokens()).drives();

    assert.equal(calls[0].url, `${SERVER}/graph/v1.0/me/drives`);
    assert.deepEqual(
      drives.map((d) => [d.name, d.webDavUrl, d.quota]),
      [
        ['Personal', `${SERVER}/dav/spaces/p`, { used: 10, total: undefined }],
        ['Shared with me', `${SERVER}/dav/spaces/s`, undefined],
      ],
    );
  });

  test('falls back to the older Graph API when the server has no v1.0', async () => {
    const calls = serve(new Response('', { status: 404 }), Response.json({ value: [] }));
    await new OpenCloudClient(SERVER, tokens()).drives();
    assert.equal(calls[1].url, `${SERVER}/graph/v1beta1/me/drives`);
  });

  test('a 401 refreshes the token once and tries again', async () => {
    const source = tokens();
    const calls = serve(new Response('', { status: 401 }), new Response(null, { status: 204 }));
    await new OpenCloudClient(SERVER, source).remove(personal, entry);

    assert.equal(source.forced, 1);
    assert.deepEqual(
      calls.map((c) => [c.method, c.headers.Authorization]),
      [
        ['DELETE', 'Bearer token-1'],
        ['DELETE', 'Bearer token-2'],
      ],
    );
  });

  test('a second 401 is an error, not a loop', async () => {
    serve(new Response('', { status: 401 }), new Response('', { status: 401 }));
    await assert.rejects(
      new OpenCloudClient(SERVER, tokens()).remove(personal, entry),
      (e) => e instanceof HttpError && e.status === 401,
    );
  });

  test("an HTTP error carries the server's message", async () => {
    serve(
      new Response(
        '<d:error xmlns:d="DAV:" xmlns:s="http://sabredav.org/ns"><s:message>The destination node already exists</s:message></d:error>',
        { status: 412 },
      ),
    );
    await assert.rejects(
      new OpenCloudClient(SERVER, tokens()).rename(personal, entry, 'Taken.txt'),
      (e) => e instanceof HttpError && e.status === 412 && e.message === 'The destination node already exists',
    );
  });

  test('renames with MOVE, never overwriting', async () => {
    const calls = serve(new Response(null, { status: 201 }));
    await new OpenCloudClient(SERVER, tokens()).rename(personal, entry, 'New name.txt');

    assert.equal(calls[0].method, 'MOVE');
    assert.equal(calls[0].url, `${ROOT}/Docs/My%20notes.txt`);
    assert.equal(calls[0].headers.Destination, `${ROOT}/Docs/New%20name.txt`);
    assert.equal(calls[0].headers.Overwrite, 'F');
  });

  test('moving to another space is a copy and a delete, since the server refuses MOVE between spaces', async () => {
    const calls = serve(new Response(null, { status: 201 }), new Response(null, { status: 204 }));
    await new OpenCloudClient(SERVER, tokens()).move(personal, entry, project, '/My notes.txt');

    assert.deepEqual(
      calls.map((c) => [c.method, c.url, c.headers.Destination]),
      [
        ['COPY', `${ROOT}/Docs/My%20notes.txt`, `${project.webDavUrl}/My%20notes.txt`],
        ['DELETE', `${ROOT}/Docs/My%20notes.txt`, undefined],
      ],
    );
  });

  test('previews are the whole photo, fitted in the box', () => {
    const client = new OpenCloudClient(SERVER, tokens());
    const photo = { ...entry, path: '/Dunes.jpg', mime: 'image/jpeg', etag: 'e1' } as Entry;
    // Without a processor OpenCloud fills (crops to) the box when both sides are given
    assert.match(String(client.thumbnail(personal, photo, 512)?.uri), /[?&]processor=fit(&|$)/);
  });

  test('an image gets a valid token again, with one refresh however many were refused', async () => {
    const source = tokens();
    const client = new OpenCloudClient(SERVER, source);
    const old = { uri: `${SERVER}/a.jpg`, cacheKey: 'a', headers: { Authorization: 'Bearer token-1' } };
    assert.deepEqual(await client.renewImage(old, false), old);
    assert.equal(source.forced, 0);
    assert.deepEqual(await client.renewImage(old, true), { ...old, headers: { Authorization: 'Bearer token-2' } });
    await client.renewImage(old, true);
    assert.equal(source.forced, 1);
  });

  test("the trash bin is the space's trash-bin URL", async () => {
    const calls = serve(new Response(multistatus(), { status: 207 }), new Response(null, { status: 204 }));
    const client = new OpenCloudClient(SERVER, tokens());
    await client.trash(personal);
    await client.purge(personal, null);
    assert.deepEqual(
      calls.map((c) => [c.method, c.url]),
      [
        ['PROPFIND', `${SERVER}/dav/spaces/trash-bin/abc%24123`],
        ['DELETE', `${SERVER}/dav/spaces/trash-bin/abc%24123`],
      ],
    );
  });

  test('searches all spaces at once, or one space and only below a folder', async () => {
    const answer = () =>
      Promise.resolve(
        new Response(
          multistatus(file('/dav/spaces/abc%24123/Docs/a.txt', 1), file('/dav/spaces/abc%24123/Other/a.txt', 1)),
          { status: 207 },
        ),
      );
    const calls = serve(answer, answer);
    const client = new OpenCloudClient(SERVER, tokens());

    assert.equal((await client.search('a')).length, 2);
    const scoped = await client.search('a', personal, '/Docs');

    assert.deepEqual(
      calls.map((c) => [c.method, c.url]),
      [
        ['REPORT', `${SERVER}/dav/spaces`],
        ['REPORT', ROOT],
      ],
    );
    assert.deepEqual(
      scoped.map((r) => r.path),
      ['/Docs/a.txt'],
    );
  });

  describe('opening a file again', () => {
    const video = (etag: string, modified: Date) =>
      ({
        path: '/v.mp4',
        name: 'v.mp4',
        fileId: `f-${modified.getTime()}`,
        etag,
        size: 5,
        modified,
        mime: 'video/mp4',
      }) as Entry;
    const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);

    test('uses the copy from before, also when only the etag changed', async () => {
      const calls = serve(new Response('12345'));
      const client = new OpenCloudClient(SERVER, tokens());
      const modified = minutesAgo(5);
      const first = await client.download(personal, video('a', modified));
      assert.equal(await client.download(personal, video('a', modified)), first);
      assert.equal(await client.download(personal, video('b', modified)), first);
      assert.equal(calls.length, 1);
    });

    test('downloads a file that was modified since, and drops the old copy', async () => {
      serve(new Response('12345'), new Response('54321'));
      const client = new OpenCloudClient(SERVER, tokens());
      const before = video('a', minutesAgo(6));
      const first = await client.download(personal, before);
      const second = await client.download(personal, { ...before, etag: 'b', modified: new Date() });
      assert.notEqual(second, first);
      assert.equal(new File(second).textSync(), '54321');
      assert.equal(new File(first).exists, false);
    });
  });

  test('a proxy that answers for a server that is away is no sign of life; any other answer is', async () => {
    serve(new Response('Bad Gateway', { status: 502 }), new Response('', { status: 404 }));
    const client = new OpenCloudClient(SERVER, tokens());
    await assert.rejects(client.ping(), TypeError);
    await client.ping();
  });

  test('a read that hangs fails like a lost connection after 12 seconds', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    serve(() => new Promise<Response>(() => {}));
    const listing = new OpenCloudClient(SERVER, tokens()).list(personal, '/');
    // Let the token and fetch calls start before the clock moves
    await new Promise((resolve) => setImmediate(resolve));
    mock.timers.tick(12_000);
    await assert.rejects(listing, (e) => e instanceof TypeError && /timed out/.test(e.message));
  });
});
