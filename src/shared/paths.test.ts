/// <reference types="node" />
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { baseName, encodePath, invalidNameReason, isWithin, joinPath, parentPath, uniqueName } from './paths';

describe('joinPath', () => {
  test('joins onto the root without doubling the slash', () => {
    assert.equal(joinPath('/', 'Music'), '/Music');
  });
  test('joins onto a subfolder', () => {
    assert.equal(joinPath('/Music', 'Stems'), '/Music/Stems');
  });
});

describe('parentPath', () => {
  test('of a top-level entry is the root', () => {
    assert.equal(parentPath('/Music'), '/');
  });
  test('of a nested entry', () => {
    assert.equal(parentPath('/Music/Stems/kick.wav'), '/Music/Stems');
  });
  test('of the root is the root', () => {
    assert.equal(parentPath('/'), '/');
  });
});

describe('baseName', () => {
  test('returns the last segment', () => {
    assert.equal(baseName('/Music/Stems'), 'Stems');
  });
  test('of the root is empty', () => {
    assert.equal(baseName('/'), '');
  });
});

describe('encodePath', () => {
  test('encodes each segment but keeps slashes', () => {
    assert.equal(encodePath('/My Docs/a#b?c.txt'), '/My%20Docs/a%23b%3Fc.txt');
  });
  test('encodes unicode', () => {
    assert.equal(encodePath('/Café'), '/Caf%C3%A9');
  });
});

describe('uniqueName', () => {
  test('keeps a free name', () => {
    assert.equal(uniqueName('a.txt', ['b.txt']), 'a.txt');
  });
  test('adds a counter before the extension', () => {
    assert.equal(uniqueName('a.txt', ['a.txt', 'a (1).txt']), 'a (2).txt');
  });
  test('compares case-insensitively', () => {
    assert.equal(uniqueName('Photo.JPG', ['photo.jpg']), 'Photo (1).JPG');
  });
  test('treats a leading dot as part of the name', () => {
    assert.equal(uniqueName('.env', ['.env']), '.env (1)');
  });
  test('works without an extension', () => {
    assert.equal(uniqueName('README', ['README']), 'README (1)');
  });
});

describe('isWithin', () => {
  test('includes the folder itself and its descendants', () => {
    assert.equal(isWithin('/Music', '/Music'), true);
    assert.equal(isWithin('/Music/Stems/kick.wav', '/Music'), true);
  });
  test('excludes siblings that share a prefix', () => {
    assert.equal(isWithin('/Musical', '/Music'), false);
  });
  test('everything is within the root', () => {
    assert.equal(isWithin('/a/b', '/'), true);
  });
});

describe('invalidNameReason', () => {
  test('accepts normal names', () => {
    assert.equal(invalidNameReason('notes.md'), null);
  });
  test('rejects empty and blank names', () => {
    assert.ok(invalidNameReason(''));
    assert.ok(invalidNameReason('   '));
  });
  test('rejects . and ..', () => {
    assert.ok(invalidNameReason('.'));
    assert.ok(invalidNameReason('..'));
  });
  test('rejects slashes', () => {
    assert.ok(invalidNameReason('a/b'));
    assert.ok(invalidNameReason('a\\b'));
  });
});
