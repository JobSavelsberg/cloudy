/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { UploadBackground } from './uploadBackground';
import type { UploadItem } from './uploadQueue';

const item = (status: UploadItem['status'], progress = 0): UploadItem => ({ id: 'a', name: 'a.mp4', status, progress });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Android's service, as far as Cloudy sees it. */
function setup(maxWaitMs?: number) {
  const phone = { onScreen: true, log: [] as string[], running: false };
  const background = new UploadBackground(
    {
      start({ title }) {
        phone.log.push(`start ${title}`);
        phone.running = true;
        void background.task().then(() => (phone.running = false));
        return true;
      },
      update: ({ title }) => void phone.log.push(`update ${title}`),
      showResult: ({ title }) => void phone.log.push(`result ${title}`),
    },
    () => phone.onScreen,
    maxWaitMs,
  );
  return { phone, background };
}

describe('UploadBackground', () => {
  test('the service runs from the first upload until the last one is done', async () => {
    const { phone, background } = setup();
    background.changed([item('queued')]);
    background.changed([item('uploading', 0.5)]);
    assert.equal(phone.running, true);
    background.changed([item('done', 1)]);
    await wait(0);
    assert.equal(phone.running, false);
    assert.deepEqual(phone.log, ['start Uploading a.mp4', 'update Uploading a.mp4']);
  });

  test('says how it went only if Cloudy is not on screen', async () => {
    const { phone, background } = setup();
    background.changed([item('uploading')]);
    phone.onScreen = false;
    background.changed([item('done', 1)]);
    background.changed([item('done', 1)]);
    assert.deepEqual(phone.log, ['start Uploading a.mp4', 'result Uploaded a.mp4']);
  });

  test('cancelled: stops without a result', async () => {
    const { phone, background } = setup();
    background.changed([item('uploading')]);
    phone.onScreen = false;
    background.changed([]);
    await wait(0);
    assert.equal(phone.running, false);
    assert.equal(phone.log.length, 1);
  });

  test('does not start from the background, which Android refuses; but does once on screen', () => {
    const { phone, background } = setup();
    phone.onScreen = false;
    background.changed([item('queued')]);
    assert.deepEqual(phone.log, []);
    phone.onScreen = true;
    background.changed([item('queued')]);
    assert.equal(phone.log.length, 1);
  });

  test('progress does not flood the notification', () => {
    const { phone, background } = setup();
    for (let i = 0; i <= 50; i++) background.changed([item('uploading', i / 100)]);
    assert.equal(phone.log.length, 2);
  });

  test('without a connection it stays for a while, and then lets go', async () => {
    const { phone, background } = setup(20);
    background.changed([item('uploading')]);
    background.changed([item('waiting')]);
    assert.equal(phone.log.at(-1), 'update Waiting for a connection');
    await wait(5);
    assert.equal(phone.running, true);
    await wait(30);
    assert.equal(phone.running, false);
  });
});
