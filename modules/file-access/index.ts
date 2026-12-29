import { requireOptionalNativeModule } from 'expo';

const FileAccess = requireOptionalNativeModule<{ keep(uri: string): boolean; release(uri: string): void }>(
  'FileAccess',
);

/** Asks Android for access to a picked file (a content:// URI) that lasts after a restart. */
export const keepAccess = (uri: string): boolean => FileAccess?.keep(uri) ?? false;

export const releaseAccess = (uri: string): void => FileAccess?.release(uri);
