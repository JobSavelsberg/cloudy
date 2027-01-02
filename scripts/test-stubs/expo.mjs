// No native modules in Node (see scripts/test-hooks.mjs), except the checksum every big upload needs.
import { createHash } from 'node:crypto';
import { File } from './expo-file-system.mjs';

const FileAccess = {
  keep: () => false,
  release() {},
  sha1: async (uri) => createHash('sha1').update(new File(uri).textSync()).digest('hex'),
};

export const requireOptionalNativeModule = (name) => (name === 'FileAccess' ? FileAccess : null);
