/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  driveIcon,
  fileColor,
  fileIcon,
  formatDate,
  formatDateTime,
  formatSize,
  guessMime,
  initials,
  versionLabel,
} from './format';

describe('formatSize', () => {
  test('shows bytes below 1 kB', () => {
    assert.equal(formatSize(0), '0 B');
    assert.equal(formatSize(999), '999 B');
  });
  test('uses one decimal below 10', () => {
    assert.equal(formatSize(1000), '1.0 kB');
    assert.equal(formatSize(1500), '1.5 kB');
  });
  test('rounds from 10 up', () => {
    assert.equal(formatSize(12_345), '12 kB');
    assert.equal(formatSize(250_000_000), '250 MB');
  });
  test('moves to the next unit when rounding reaches 1000', () => {
    assert.equal(formatSize(999_999), '1.0 MB');
    assert.equal(formatSize(999_600_000), '1.0 GB');
  });
  test('caps at TB', () => {
    assert.equal(formatSize(5e15), '5000 TB');
  });
});

describe('formatDateTime', () => {
  test('gives weekday, full date and time', () => {
    assert.equal(formatDateTime(new Date(2026, 10, 18, 9, 5)), 'Wed 18 Nov 2026, 09:05');
    assert.equal(formatDateTime(null), '');
  });
});

describe('formatDate', () => {
  // Local-time dates, so the tests pass in any time zone.
  const now = new Date(2026, 5, 17, 15, 30);
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const MIN = 60_000;

  test('is empty without a date', () => {
    assert.equal(formatDate(null, now), '');
  });
  test('says just now under a minute', () => {
    assert.equal(formatDate(ago(30_000), now), 'Just now');
  });
  test('counts minutes under an hour', () => {
    assert.equal(formatDate(ago(5 * MIN), now), '5 min ago');
  });
  test('shows the time earlier today', () => {
    assert.equal(formatDate(new Date(2026, 5, 17, 9, 5), now), '09:05');
  });
  test('says yesterday for late last night', () => {
    assert.equal(formatDate(new Date(2026, 5, 16, 23, 0), now), 'Yesterday');
  });
  test('says yesterday by calendar day, not by 48 hours', () => {
    const earlyMorning = new Date(2026, 5, 17, 1, 0);
    assert.equal(formatDate(new Date(2026, 5, 16, 2, 0), earlyMorning), 'Yesterday');
    assert.equal(formatDate(new Date(2026, 5, 15, 13, 0), earlyMorning), '15 Jun');
  });
  test('shows the time for earlier today even across midnight-adjacent hours', () => {
    const lateEvening = new Date(2026, 5, 17, 23, 30);
    assert.equal(formatDate(new Date(2026, 5, 17, 0, 15), lateEvening), '00:15');
  });
  test('shows day and month this year', () => {
    assert.equal(formatDate(new Date(2026, 0, 3), now), '3 Jan');
  });
  test('adds the year for older dates', () => {
    assert.equal(formatDate(new Date(2024, 11, 25), now), '25 Dec 2024');
  });
});

describe('fileIcon', () => {
  test('uses the folder icon for folders, whatever the name', () => {
    assert.equal(fileIcon('report.pdf', 'inode/directory', true), 'folder');
  });
  test('maps known extensions case-insensitively', () => {
    assert.equal(fileIcon('Report.PDF', 'application/pdf', false), 'file-pdf-box');
  });
  test('falls back on the mime type', () => {
    assert.equal(fileIcon('IMG_1.heic', 'image/heic', false), 'file-image-outline');
    assert.equal(fileIcon('clip.mkv', 'video/x-matroska', false), 'file-video-outline');
    assert.equal(fileIcon('x.bin', 'application/octet-stream', false), 'file-outline');
  });
  test('does not treat a name without a dot as an extension', () => {
    assert.equal(fileIcon('pdf', 'application/octet-stream', false), 'file-outline');
    assert.equal(fileColor('pdf', 'application/octet-stream'), null);
  });
});

describe('fileColor', () => {
  test('colours by extension, then mime type', () => {
    assert.equal(fileColor('a.pdf', ''), '#EF5350');
    assert.equal(fileColor('a.heic', 'image/heic'), '#AB47BC');
    assert.equal(fileColor('a.bin', 'application/octet-stream'), null);
  });
});

describe('driveIcon', () => {
  test('has an icon per drive type', () => {
    assert.equal(driveIcon('personal'), 'folder-account-outline');
    assert.equal(driveIcon('virtual'), 'account-multiple-outline');
    assert.equal(driveIcon('project'), 'folder-multiple-outline');
  });
});

describe('initials', () => {
  test('takes the first and last name', () => {
    assert.equal(initials('Ada King Lovelace'), 'AL');
  });
  test('works with one name and extra spaces', () => {
    assert.equal(initials('  ada '), 'A');
  });
  test('falls back to ? for an empty name', () => {
    assert.equal(initials(''), '?');
  });
});

describe('guessMime', () => {
  test('recognises common media by extension', () => {
    assert.equal(guessMime('IMG_1.JPG'), 'image/jpg');
    assert.equal(guessMime('clip.mp4'), 'video/mp4');
    assert.equal(guessMime('song.flac'), 'audio/flac');
  });
  test('is empty for everything else', () => {
    assert.equal(guessMime('notes.txt'), '');
    assert.equal(guessMime('README'), '');
  });
  test('lets icons work without a MIME type', () => {
    assert.equal(fileIcon('photo.jpg', '', false), 'file-image-outline');
    assert.equal(fileIcon('photo.jpg', 'application/octet-stream', false), 'file-outline');
  });
});

describe('versionLabel', () => {
  test('shows version, build number and commit of a release', () => {
    assert.equal(versionLabel('0.4.0', 400, 'a1b2c3d'), 'Cloudy 0.4.0 (400) · a1b2c3d');
  });
  test('marks a build without a commit as a dev build', () => {
    assert.equal(versionLabel('0.0.0', 1, undefined), 'Cloudy 0.0.0 (1) · dev');
  });
});
