/// <reference types="node" />
/**
 * Cloudy's own client against a real OpenCloud server: the other tests imitate one, and can be wrong
 * about it. Run with `npm run test:server`, see CONTRIBUTING.md.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { File } from 'expo-file-system';

import { refresh, SERVER, signIn, type Tokens } from './signIn';
import { OpenCloudClient } from '@/api/opencloud';
import { type Drive, type Entry, HttpError } from '@/api/types';
import { restoreItem } from '@/files/trash';
import { joinPath } from '@/shared/paths';

const FOLDER = `/cloudy-test-${Date.now()}`;
let tokens: Tokens;
let client: OpenCloudClient;
let personal: Drive;
let project: Drive;

const graph = (path: string, method: string, body?: object, headers: Record<string, string> = {}) =>
  fetch(`${SERVER}/graph/v1.0${path}`, {
    method,
    headers: { Authorization: `Bearer ${tokens.access_token}`, 'Content-Type': 'application/json', ...headers },
    body: body && JSON.stringify(body),
  });

before(async () => {
  tokens = await signIn();
  client = new OpenCloudClient(SERVER, {
    getToken: async () => tokens.access_token,
    currentToken: () => tokens.access_token,
  });
  const created = await graph('/drives', 'POST', { name: `Cloudy test ${Date.now()}` });
  assert.equal(created.status, 201, 'this account has to be able to create a space');
  const { id } = (await created.json()) as { id: string };
  const drives = await client.drives();
  personal = drives.find((d) => d.type === 'personal')!;
  project = drives.find((d) => d.id === id)!;
  await client.mkdir(personal, FOLDER);
  await client.mkdir(project, FOLDER);
});

after(async () => {
  for (const item of (await client.trash(personal)).filter((i) => i.originalPath.startsWith(FOLDER)))
    await client.purge(personal, item);
  await client.remove(personal, { path: FOLDER } as Entry);
  const folder = (await client.trash(personal)).find((i) => i.originalPath === FOLDER);
  if (folder) await client.purge(personal, folder);
  await graph(`/drives/${project.id}`, 'DELETE'); // disables it, and the second time deletes it
  await graph(`/drives/${project.id}`, 'DELETE', undefined, { Purge: 'T' });
});

async function upload(drive: Drive, path: string, content: string) {
  const name = path.split('/').pop()!;
  const uri = `file:///${name}`;
  new File(uri).writeSync(content);
  await client.upload(drive, path.slice(0, -name.length - 1) || '/', { uri, name, mime: 'text/plain' });
}

async function contentOf(drive: Drive, path: string): Promise<string> {
  const res = await fetch(drive.webDavUrl + path.split('/').map(encodeURIComponent).join('/'), {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  if (!res.ok) throw new HttpError(res.status, 'GET');
  return res.text();
}

const names = async (drive: Drive, path: string) => (await client.list(drive, path)).map((e) => e.name).sort();
const entryAt = async (drive: Drive, dir: string, name: string) =>
  (await client.list(drive, dir)).find((e) => e.name === name)!;
const inTrash = async (drive: Drive, path: string) => (await client.trash(drive)).find((i) => i.originalPath === path)!;
const status = (code: number) => (e: unknown) => e instanceof HttpError && e.status === code;

describe('trash', () => {
  const dir = `${FOLDER}/trash`;
  before(() => client.mkdir(personal, dir));

  test('a deleted file comes back with its content', async () => {
    await upload(personal, `${dir}/Zoë 100% #1.txt`, 'hello');
    await client.remove(personal, await entryAt(personal, dir, 'Zoë 100% #1.txt'));
    assert.deepEqual(await names(personal, dir), []);
    const item = await inTrash(personal, `${dir}/Zoë 100% #1.txt`);
    assert.equal(item.name, 'Zoë 100% #1.txt');
    await restoreItem(client, personal, item);
    assert.equal(await contentOf(personal, `${dir}/Zoë 100% #1.txt`), 'hello');
    assert.equal(await inTrash(personal, `${dir}/Zoë 100% #1.txt`), undefined);
  });

  test('a file whose name is taken by now comes back next to it', async () => {
    await upload(personal, `${dir}/a.txt`, 'old');
    await client.remove(personal, await entryAt(personal, dir, 'a.txt'));
    await upload(personal, `${dir}/a.txt`, 'new');
    const item = await inTrash(personal, `${dir}/a.txt`);
    await assert.rejects(client.restore(personal, item, `${dir}/a.txt`), status(412));
    assert.equal(await restoreItem(client, personal, item), `${dir}/a (1).txt`);
    assert.equal(await contentOf(personal, `${dir}/a.txt`), 'new');
    assert.equal(await contentOf(personal, `${dir}/a (1).txt`), 'old');
  });

  test('a folder comes back with what was in it', async () => {
    await client.mkdir(personal, `${dir}/folder`);
    await upload(personal, `${dir}/folder/in.txt`, 'inside');
    await client.remove(personal, await entryAt(personal, dir, 'folder'));
    await restoreItem(client, personal, await inTrash(personal, `${dir}/folder`));
    assert.equal(await contentOf(personal, `${dir}/folder/in.txt`), 'inside');
  });

  test('a file comes back though its folder was deleted after it', async () => {
    await client.mkdir(personal, `${dir}/gone`);
    await client.mkdir(personal, `${dir}/gone/deep`);
    await upload(personal, `${dir}/gone/deep/b.txt`, 'b');
    await client.remove(personal, await entryAt(personal, `${dir}/gone/deep`, 'b.txt'));
    await client.remove(personal, await entryAt(personal, dir, 'gone'));
    await restoreItem(client, personal, await inTrash(personal, `${dir}/gone/deep/b.txt`));
    assert.equal(await contentOf(personal, `${dir}/gone/deep/b.txt`), 'b');
  });

  test('deleting one for good leaves the others', async () => {
    await upload(personal, `${dir}/one.txt`, '1');
    await upload(personal, `${dir}/two.txt`, '2');
    await client.remove(personal, await entryAt(personal, dir, 'one.txt'));
    await client.remove(personal, await entryAt(personal, dir, 'two.txt'));
    await client.purge(personal, await inTrash(personal, `${dir}/one.txt`));
    assert.equal(await inTrash(personal, `${dir}/one.txt`), undefined);
    assert.ok(await inTrash(personal, `${dir}/two.txt`));
  });

  test('emptying it only empties that space', async () => {
    await upload(project, '/p.txt', 'p');
    await client.remove(project, await entryAt(project, '/', 'p.txt'));
    await client.purge(project, null);
    assert.deepEqual(await client.trash(project), []);
    assert.ok(await inTrash(personal, `${dir}/two.txt`));
  });
});

for (const [how, to] of [
  ['within a space', () => personal],
  ['between two spaces', () => project],
] as const) {
  describe(`moving and copying ${how}`, () => {
    const from = `${FOLDER}/from ${how}`;
    const dest = `${FOLDER}/to ${how}`;
    before(async () => {
      await client.mkdir(personal, from);
      await client.mkdir(to(), dest);
    });

    test('a folder arrives whole, and is gone where it was after a move only', async () => {
      await client.mkdir(personal, `${from}/F`);
      await client.mkdir(personal, `${from}/F/empty`);
      await client.mkdir(personal, `${from}/F/sub ö`);
      await upload(personal, `${from}/F/sub ö/x.txt`, 'x');
      const folder = await entryAt(personal, from, 'F');

      await client.copy(personal, folder, to(), `${dest}/copied`);
      assert.deepEqual(await names(to(), `${dest}/copied`), ['empty', 'sub ö']);
      assert.equal(await contentOf(personal, `${from}/F/sub ö/x.txt`), 'x');

      await client.move(personal, folder, to(), `${dest}/moved`);
      assert.deepEqual(await names(to(), `${dest}/moved`), ['empty', 'sub ö']);
      assert.equal(await contentOf(to(), `${dest}/moved/sub ö/x.txt`), 'x');
      assert.deepEqual(await names(personal, from), []);
    });

    test('never replaces what is there, and keeps the original then', async () => {
      await upload(personal, `${from}/c.txt`, 'mine');
      await upload(to(), `${dest}/c.txt`, 'theirs');
      const file = await entryAt(personal, from, 'c.txt');
      await assert.rejects(client.copy(personal, file, to(), `${dest}/c.txt`), status(412));
      await assert.rejects(client.move(personal, file, to(), `${dest}/c.txt`), status(412));
      assert.equal(await contentOf(to(), `${dest}/c.txt`), 'theirs');
      assert.equal(await contentOf(personal, `${from}/c.txt`), 'mine');
    });

    test('a big file arrives whole', async () => {
      const big = 'abcdefghij'.repeat(600_000);
      await upload(personal, `${from}/big.txt`, big);
      await client.move(personal, await entryAt(personal, from, 'big.txt'), to(), `${dest}/big.txt`);
      assert.equal((await contentOf(to(), `${dest}/big.txt`)) === big, true);
    });
  });
}

test('a move to a space that gets full keeps the original whole', async () => {
  const from = `${FOLDER}/too big`;
  await client.mkdir(personal, from);
  for (const name of ['1.txt', '2.txt', '3.txt']) await upload(personal, `${from}/${name}`, name.repeat(200_000));
  const used = (await client.drives()).find((d) => d.id === project.id)!.quota?.used ?? 0;
  const limited = await graph(`/drives/${project.id}`, 'PATCH', { quota: { total: used + 1_500_000 } });
  assert.equal(limited.status, 200);
  try {
    const folder = await entryAt(personal, FOLDER, 'too big');
    await assert.rejects(client.move(personal, folder, project, `${FOLDER}/too big`), HttpError);
    assert.deepEqual(await names(personal, from), ['1.txt', '2.txt', '3.txt']);
    assert.equal(await contentOf(personal, `${from}/3.txt`), '3.txt'.repeat(200_000));
  } finally {
    await graph(`/drives/${project.id}`, 'PATCH', { quota: { total: 0 } });
  }
});

describe('uploading', () => {
  test('never replaces a file, small or in parts', async () => {
    for (const [name, size] of [
      ['small.txt', 10],
      ['parts.txt', 6_000_000],
    ] as const) {
      await upload(personal, joinPath(FOLDER, name), 'first');
      await assert.rejects(upload(personal, joinPath(FOLDER, name), 'x'.repeat(size)), status(412));
      assert.equal(await contentOf(personal, joinPath(FOLDER, name)), 'first');
    }
  });
});

describe('staying signed in', () => {
  test('a refresh gives a token that works, more than once', async () => {
    assert.ok(tokens.refresh_token, 'for the offline_access scope');
    let { refresh_token: current } = tokens;
    for (let i = 0; i < 3; i++) {
      const next = await refresh(current!);
      const again = new OpenCloudClient(SERVER, {
        getToken: async () => next.access_token,
        currentToken: () => next.access_token,
      });
      assert.ok((await again.me()).displayName);
      current = next.refresh_token ?? current;
    }
  });

  test('a thumbnail asked for with an expired token loads after renewing it', async () => {
    const put = await fetch(`${personal.webDavUrl}${FOLDER}/icon.png`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      body: readFileSync('assets/images/icon.png'),
    });
    assert.ok(put.ok);
    const source = client.thumbnail(personal, await entryAt(personal, FOLDER, 'icon.png'), 64)!;
    const expired = { ...source, headers: { Authorization: 'Bearer expired' } };
    assert.equal((await fetch(expired.uri!, { headers: expired.headers })).status, 401);
    const renewed = await client.renewImage(expired, true);
    const res = await fetch(renewed.uri!, { headers: renewed.headers });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('Content-Type') ?? '', /^image\//);
  });

  test('a refused token is renewed by itself', async () => {
    let token = 'expired';
    let renewed = 0;
    const expired = new OpenCloudClient(SERVER, {
      getToken: async (force) => {
        if (force) {
          renewed++;
          token = tokens.access_token;
        }
        return token;
      },
      currentToken: () => token,
    });
    assert.ok((await expired.drives()).length);
    assert.equal(renewed, 1);
  });
});
