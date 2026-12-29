/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { newNameValidator } from './names';
import type { Entry } from '@/api/types';

const entries = [{ name: 'Notes.md' }, { name: 'Photos' }] as Entry[];

test('a taken name is refused, whatever the capitals', () => {
  const validate = newNameValidator(entries);
  assert.equal(validate('photos'), 'That name is already taken');
  assert.equal(validate('Music'), null);
});

test('renaming may keep the name or change only its capitals, but not take another', () => {
  const validate = newNameValidator(entries, 'Notes.md');
  assert.equal(validate('notes.md'), null);
  assert.equal(validate('Photos'), 'That name is already taken');
});

test('names the server refuses come first', () => {
  assert.equal(newNameValidator(undefined)('a/b'), 'Name cannot contain / or \\');
});
