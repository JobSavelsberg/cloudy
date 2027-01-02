/// <reference types="node" />
import { createHash, randomBytes } from 'node:crypto';

import { OIDC } from '@/shared/config';

/** The OpenCloud server to test against, with an account that can create spaces. See CONTRIBUTING.md. */
export const SERVER = process.env.CLOUDY_TEST_SERVER ?? 'https://localhost:9200';
const USER = process.env.CLOUDY_TEST_USER ?? 'admin';
const PASSWORD = process.env.CLOUDY_TEST_PASSWORD ?? '';

export type Tokens = { access_token: string; refresh_token?: string; expires_in: number };

const tokenRequest = async (params: Record<string, string>): Promise<Tokens> => {
  const res = await fetch(`${SERVER}/konnect/v1/token`, {
    method: 'POST',
    body: new URLSearchParams({ client_id: OIDC.clientId, ...params }),
  });
  if (!res.ok) throw new Error(`Token request: HTTP ${res.status} ${await res.text()}`);
  return (await res.json()) as Tokens;
};

/** Signs in like the app does, with what its browser page would send for the user. */
export async function signIn(): Promise<Tokens> {
  const cookies = new Map<string, string>();
  const withCookies = async (url: string, init: RequestInit = {}) => {
    const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    const res = await fetch(url, { ...init, redirect: 'manual', headers: { ...init.headers, Cookie: cookie } });
    for (const line of res.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!;
      cookies.set(name, value);
    }
    return res;
  };

  const verifier = randomBytes(32).toString('base64url');
  const query = new URLSearchParams({
    client_id: OIDC.clientId,
    redirect_uri: OIDC.redirectUri,
    response_type: 'code',
    scope: OIDC.scopes.join(' '),
    state: 'state',
    konnect: 'state', // goes with the consent
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  // What the sign-in page does: the password, then "Allow"
  const scope = OIDC.scopes.join(' ');
  const client = { scope, client_id: OIDC.clientId, redirect_uri: OIDC.redirectUri };
  const submit = async (step: string, body: object) => {
    const res = await withCookies(`${SERVER}/signin/v1/identifier/_/${step}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Kopano-Konnect-XSRF': '1',
        Referer: `${SERVER}/signin/v1/identifier`,
      },
      body: JSON.stringify({ ...body, state: 'state' }),
    });
    if (!res.ok) throw new Error(`Sign-in, ${step}: HTTP ${res.status}`);
  };
  await submit('logon', { params: [USER, PASSWORD, '1'], hello: { ...client, flow: 'oidc' } });
  await submit('consent', { ...client, allow: true, ref: 'state', flow_nonce: '' });
  const res = await withCookies(`${SERVER}/signin/v1/identifier/_/authorize?${query}`);
  const location = res.headers.get('Location') ?? '';
  const code = /[?&]code=([^&]+)/.exec(location)?.[1];
  if (!code) throw new Error(`No sign-in code: HTTP ${res.status} ${location || (await res.text()).slice(0, 300)}`);
  return tokenRequest({
    grant_type: 'authorization_code',
    code: decodeURIComponent(code),
    redirect_uri: OIDC.redirectUri,
    code_verifier: verifier,
  });
}

export const refresh = (refreshToken: string) =>
  tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken, scope: OIDC.scopes.join(' ') });
