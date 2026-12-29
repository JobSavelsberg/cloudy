import { DEMO_SERVER, HAS_DEMO } from '@/shared/config';

/**
 * Accepts "cloud.example.com", "https://cloud.example.com/" or a pasted link into the
 * web UI, and returns the server origin ("https://cloud.example.com").
 */
export function normalizeServerUrl(input: string, hasDemo = HAS_DEMO): string {
  const s = input.trim();
  if (hasDemo && s.toLowerCase() === DEMO_SERVER) return DEMO_SERVER;
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  const origin = /^(https?:\/\/[^/?#]+)/i.exec(withScheme)?.[1];
  if (!origin || (!origin.includes('.') && !origin.includes('localhost')))
    throw new Error('That does not look like a server address');
  return origin.toLowerCase();
}
