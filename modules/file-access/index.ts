import { requireOptionalNativeModule } from 'expo';

const FileAccess = requireOptionalNativeModule<{
  keep(uri: string): boolean;
  release(uri: string): void;
  sha1(uri: string): Promise<string>;
}>('FileAccess');

/** Asks Android for access to a picked file (a content:// URI) that lasts after a restart. */
export const keepAccess = (uri: string): boolean => FileAccess?.keep(uri) ?? false;

export const releaseAccess = (uri: string): void => FileAccess?.release(uri);

/** The SHA-1 checksum of a file's content, in hex. Reads it in the background, so a big file is fine. */
export async function sha1(uri: string): Promise<string> {
  if (!FileAccess) throw new Error('This device has no way to calculate checksums');
  return FileAccess.sha1(uri);
}
