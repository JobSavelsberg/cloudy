import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { DEMO_SERVER, OIDC } from './config';
import { clearCaches } from './data';
import { DemoClient } from './demo';
import { OpenCloudClient, type TokenSource } from './opencloud';
import { getItem, setItem } from './storage';
import type { Client, User } from './types';

WebBrowser.maybeCompleteAuthSession();

type Session = {
  server: string;
  accessToken: string;
  refreshToken?: string;
  /** Epoch milliseconds. */
  expiresAt: number;
};

const KEYS = { server: 'session.server', access: 'session.access', refresh: 'session.refresh', expires: 'session.expires' };

async function loadSession(): Promise<Session | null> {
  const [server, accessToken, refreshToken, expires] = await Promise.all([
    getItem(KEYS.server),
    getItem(KEYS.access),
    getItem(KEYS.refresh),
    getItem(KEYS.expires),
  ]);
  if (!server) return null;
  if (server === DEMO_SERVER) return { server, accessToken: '', expiresAt: Infinity };
  if (!accessToken) return null;
  return { server, accessToken, refreshToken: refreshToken ?? undefined, expiresAt: Number(expires) || 0 };
}

async function saveSession(s: Session | null): Promise<void> {
  await Promise.all([
    setItem(KEYS.server, s?.server),
    setItem(KEYS.access, s?.accessToken || null),
    setItem(KEYS.refresh, s?.refreshToken),
    setItem(KEYS.expires, s && Number.isFinite(s.expiresAt) ? String(s.expiresAt) : null),
  ]);
}

function fromTokenResponse(server: string, t: AuthSession.TokenResponse, previousRefresh?: string): Session {
  const issued = t.issuedAt ?? Math.floor(Date.now() / 1000);
  return {
    server,
    accessToken: t.accessToken,
    refreshToken: t.refreshToken ?? previousRefresh,
    expiresAt: (issued + (t.expiresIn ?? 300)) * 1000,
  };
}

/**
 * Accepts "cloud.example.com", "https://cloud.example.com/" or a pasted link into the
 * web UI, and returns the server origin ("https://cloud.example.com").
 */
export function normalizeServer(input: string): string {
  const s = input.trim();
  if (s.toLowerCase() === DEMO_SERVER) return DEMO_SERVER;
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  const origin = /^(https?:\/\/[^/?#]+)/i.exec(withScheme)?.[1];
  if (!origin || (!origin.includes('.') && !origin.includes('localhost'))) throw new Error('That does not look like a server address');
  return origin.toLowerCase();
}

const discoveries = new Map<string, Promise<AuthSession.DiscoveryDocument>>();
function discover(server: string) {
  let d = discoveries.get(server);
  if (!d) {
    d = AuthSession.fetchDiscoveryAsync(server);
    d.catch(() => discoveries.delete(server));
    discoveries.set(server, d);
  }
  return d;
}

type Status = 'loading' | 'signedOut' | 'signedIn';

type AuthContextValue = {
  status: Status;
  client: Client | null;
  user: User | null;
  signIn(server: string): Promise<void>;
  signOut(): Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Like useAuth, but for screens that are only reachable when signed in. */
export function useClient(): Client {
  const { client } = useAuth();
  if (!client) throw new Error('Not signed in');
  return client;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [client, setClient] = useState<Client | null>(null);
  const [user, setUser] = useState<User | null>(null);

  const signOut = useCallback(async () => {
    await saveSession(null);
    clearCaches();
    setClient(null);
    setUser(null);
    setStatus('signedOut');
  }, []);

  const start = useCallback(
    (session: Session) => {
      if (session.server === DEMO_SERVER) {
        const demo = new DemoClient();
        setClient(demo);
        setStatus('signedIn');
        demo.me().then(setUser);
        return;
      }

      let current = session;
      let refreshing: Promise<string> | null = null;

      const refresh = async (): Promise<string> => {
        if (!current.refreshToken) {
          await signOut();
          throw new Error('Session expired, please sign in again');
        }
        const discovery = await discover(current.server);
        try {
          const t = await AuthSession.refreshAsync(
            { clientId: OIDC.clientId, refreshToken: current.refreshToken, scopes: [...OIDC.scopes] },
            discovery,
          );
          current = fromTokenResponse(current.server, t, current.refreshToken);
          await saveSession(current);
          return current.accessToken;
        } catch (e) {
          const code = (e as { code?: string })?.code;
          if (code === 'invalid_grant' || code === 'invalid_client') {
            await signOut();
            throw new Error('Session expired, please sign in again');
          }
          throw e;
        }
      };

      const tokens: TokenSource = {
        currentToken: () => current.accessToken,
        getToken: async (force = false) => {
          if (!force && Date.now() < current.expiresAt - 60_000) return current.accessToken;
          refreshing ??= refresh().finally(() => {
            refreshing = null;
          });
          return refreshing;
        },
      };

      const c = new OpenCloudClient(current.server, tokens);
      setClient(c);
      setStatus('signedIn');
      c.me().then(setUser, () => {});
    },
    [signOut],
  );

  useEffect(() => {
    loadSession().then((s) => (s ? start(s) : setStatus('signedOut')));
  }, [start]);

  const signIn = useCallback(
    async (input: string) => {
      const server = normalizeServer(input);
      if (server === DEMO_SERVER) {
        const s: Session = { server, accessToken: '', expiresAt: Infinity };
        await saveSession(s);
        start(s);
        return;
      }

      let discovery: AuthSession.DiscoveryDocument;
      try {
        discovery = await discover(server);
      } catch {
        throw new Error(`Couldn't reach an OpenCloud server at ${server}`);
      }

      const request = new AuthSession.AuthRequest({
        clientId: OIDC.clientId,
        redirectUri: OIDC.redirectUri,
        scopes: [...OIDC.scopes],
        usePKCE: true,
      });
      const result = await request.promptAsync(discovery);
      if (result.type === 'error') throw new Error(result.error?.description || result.error?.message || 'Sign-in failed');
      if (result.type !== 'success') return; // cancelled or dismissed

      const t = await AuthSession.exchangeCodeAsync(
        {
          clientId: OIDC.clientId,
          code: result.params.code,
          redirectUri: OIDC.redirectUri,
          extraParams: request.codeVerifier ? { code_verifier: request.codeVerifier } : undefined,
        },
        discovery,
      );
      const session = fromTokenResponse(server, t);
      await saveSession(session);
      start(session);
    },
    [start],
  );

  const value = useMemo(() => ({ status, client, user, signIn, signOut }), [status, client, user, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
