import { fetchFromServer } from '@/shared/network';
import { HttpError } from './types';

/**
 * The tus protocol (https://tus.io/protocols/resumable-upload): an upload in parts, which can go on
 * where it stopped. Creating one gives an address; sending to it needs no sign-in, since OpenCloud
 * puts a key in it. It is valid for a day or so.
 */
const TUS = { 'Tus-Resumable': '1.0.0' };

/** The server doesn't know this upload: it expired, or it is finished. */
export class UploadGoneError extends Error {}

const base64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

/** Headers for creating an upload of a new file. */
export function creationHeaders(file: { name: string; mime: string; size: number }): Record<string, string> {
  const metadata = { filename: file.name, mimetype: file.mime || 'application/octet-stream' };
  return {
    ...TUS,
    'Upload-Length': String(file.size),
    'Upload-Metadata': Object.entries(metadata)
      .map(([key, value]) => `${key} ${base64(value)}`)
      .join(','),
    'If-None-Match': '*',
  };
}

const GONE = new Set([401, 403, 404, 410]);

async function offsetFrom(res: Response): Promise<number> {
  if (GONE.has(res.status)) throw new UploadGoneError(`HTTP ${res.status}`);
  if (!res.ok) throw new HttpError(res.status, `Upload failed (HTTP ${res.status})`);
  const offset = Number(res.headers.get('Upload-Offset') ?? NaN);
  if (!Number.isInteger(offset)) throw new HttpError(res.status, 'The server did not say how much it received');
  return offset;
}

/** How many bytes the server has. */
export const uploadedBytes = async (url: string, signal?: AbortSignal): Promise<number> =>
  offsetFrom(await fetchFromServer(url, { method: 'HEAD', headers: TUS, signal }));

/** Sends the bytes that start at `offset`, and returns how many the server has then. */
export async function sendPart(url: string, offset: number, bytes: Uint8Array, signal?: AbortSignal): Promise<number> {
  const headers = { ...TUS, 'Upload-Offset': String(offset), 'Content-Type': 'application/offset+octet-stream' };
  const res = await fetchFromServer(url, { method: 'PATCH', headers, body: bytes as BodyInit, signal });
  // It has another number of bytes than we think, e.g. because an answer got lost: ask
  if (res.status === 409) return uploadedBytes(url, signal);
  return offsetFrom(res);
}

const SMALLEST_PART = 256 * 1024;

/**
 * How many bytes to send next, from how long the last part took: a few seconds each. Small on a
 * slow connection, so progress shows and little is lost when it goes; bigger on a fast one.
 */
export function nextPartSize(size: number, tookMs: number, max: number): number {
  if (tookMs < 1_500) return Math.min(size * 2, max);
  if (tookMs > 4_000) return Math.max(Math.round(size / 2), Math.min(SMALLEST_PART, max));
  return size;
}

export const firstPartSize = (max: number) => Math.min(SMALLEST_PART * 2, max);
