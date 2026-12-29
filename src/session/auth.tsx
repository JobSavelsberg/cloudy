import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { DEMO_SERVER, HAS_DEMO, OIDC } from '@/shared/config';
import { clearCaches } from '@/store/data';
import { clearOffline } from '@/offline/offline';
import { clearSaved } from '@/store/saved';
import { clearUploads } from '@/files/uploadStore';
import { DemoClient } from '@/api/demo';
import { OpenCloudClient, type TokenSource } from '@/api/opencloud';
import { normalizeServerUrl } from './server';
import { NotOpenCloudError, SIGN_IN_NOT_FINISHED, signInErrorMessage } from './signInError';
import { withTimeout } from '@/shared/network';
import { getSecureItem, setSecureItem } from '@/shared/secureStorage';
import type { Client, User } from '@/api/types';

WebBrowser.maybeCompleteAuthSession();

type Session = {
  server: string;
  accessToken: string;
  refreshToken?: string;
  /** Epoch milliseconds. */
  expiresAt: number;
};

const KEYS = {
  server: 'session.server',
  access: 'session.access',
  refresh: 'session.refresh',
  expires: 'session.expires',
};

async function loadSession(): Promise<Session | null> {
  const [server, accessToken, refreshToken, expires] = await Promise.all([
    getSecureItem(KEYS.server),
    getSecureItem(KEYS.access),
    getSecureItem(KEYS.refresh),
    getSecureItem(KEYS.expires),
  ]);
  if (!server) return null;
  // A demo session from a version that still had it: signed out
  if (server === DEMO_SERVER) return HAS_DEMO ? { server, accessToken: '', expiresAt: Infinity } : null;
  if (!accessToken) return null;
  return { server, accessToken, refreshToken: refreshToken ?? undefined, expiresAt: Number(expires) || 0 };
}

async function saveSession(s: Session | null): Promise<void> {
  await Promise.all([
    setSecureItem(KEYS.server, s?.server),
    setSecureItem(KEYS.access, s?.accessToken || null),
    setSecureItem(KEYS.refresh, s?.refreshToken),
    setSecureItem(KEYS.expires, s && Number.isFinite(s.expiresAt) ? String(s.expiresAt) : null),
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

/** Like reads from the server (see opencloud.ts): a dead connection can otherwise hang for ever. */
const SIGN_IN_TIMEOUT_MS = 12_000;

const discoveries = new Map<string, Promise<AuthSession.DiscoveryDocument>>();
/**
 * The server's OpenID configuration: where to sign in and get tokens. Kept per server, but a
 * failed (or timed-out) request is dropped, so the next try asks again instead of waiting on it.
 */
function discover(server: string) {
  let d = discoveries.get(server);
  if (!d) {
    d = withTimeout(() => AuthSession.fetchDiscoveryAsync(server), SIGN_IN_TIMEOUT_MS).then((doc) => {
      if (!doc.authorizationEndpoint || !doc.tokenEndpoint) throw new NotOpenCloudError();
      return doc;
    });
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

/**
 * Stops waiting for a sign-in (the Cancel button): closes the browser if it is open. A sign-in
 * that still completes after this signs in anyway.
 */
export function cancelSignIn() {
  Promise.resolve()
    .then(() => WebBrowser.dismissBrowser())
    .catch(() => {});
}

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

  // An expired session ends here too. Offline copies stay then: the same account signing in again finds them.
  const endSession = useCallback(async () => {
    await saveSession(null);
    clearCaches();
    setClient(null);
    setUser(null);
    setStatus('signedOut');
  }, []);

  /** Signing out on purpose also deletes the offline copies and saved listings, so the next account on this phone can't see them. */
  const signOut = useCallback(async () => {
    clearOffline();
    clearSaved();
    clearUploads();
    await endSession();
  }, [endSession]);

  const startSession = useCallback(
    (session: Session) => {
      if (session.server === DEMO_SERVER) {
        const demo = new DemoClient();
        setClient(demo);
        setStatus('signedIn');
        void demo.me().then(setUser);
        return;
      }

      let currentSession = session;
      let refreshing: Promise<string> | null = null;

      const refresh = async (): Promise<string> => {
        if (!currentSession.refreshToken) {
          await endSession();
          throw new Error('Session expired, please sign in again');
        }
        const discovery = await discover(currentSession.server);
        try {
          const t = await AuthSession.refreshAsync(
            { clientId: OIDC.clientId, refreshToken: currentSession.refreshToken, scopes: [...OIDC.scopes] },
            discovery,
          );
          currentSession = fromTokenResponse(currentSession.server, t, currentSession.refreshToken);
          await saveSession(currentSession);
          return currentSession.accessToken;
        } catch (e) {
          const code = (e as { code?: string })?.code;
          if (code === 'invalid_grant' || code === 'invalid_client') {
            await endSession();
            throw new Error('Session expired, please sign in again');
          }
          throw e;
        }
      };

      const tokens: TokenSource = {
        currentToken: () => currentSession.accessToken,
        getToken: async (force = false) => {
          if (!force && Date.now() < currentSession.expiresAt - 60_000) return currentSession.accessToken;
          refreshing ??= refresh().finally(() => {
            refreshing = null;
          });
          return refreshing;
        },
      };

      const c = new OpenCloudClient(currentSession.server, tokens);
      setClient(c);
      setStatus('signedIn');
      c.me().then(setUser, () => {});
    },
    [endSession],
  );

  useEffect(() => {
    void loadSession().then((s) => (s ? startSession(s) : setStatus('signedOut')));
  }, [startSession]);

  const signIn = useCallback(
    async (input: string) => {
      const server = normalizeServerUrl(input);
      if (server === DEMO_SERVER) {
        const s: Session = { server, accessToken: '', expiresAt: Infinity };
        await saveSession(s);
        startSession(s);
        return;
      }

      let discovery: AuthSession.DiscoveryDocument;
      try {
        discovery = await discover(server);
      } catch (e) {
        throw new Error(signInErrorMessage(e, server, true));
      }

      const request = new AuthSession.AuthRequest({
        clientId: OIDC.clientId,
        redirectUri: OIDC.redirectUri,
        scopes: [...OIDC.scopes],
        usePKCE: true,
      });
      let result: AuthSession.AuthSessionResult;
      try {
        result = await request.promptAsync(discovery);
      } catch (e) {
        throw new Error(signInErrorMessage(e, server));
      }
      if (result.type === 'error')
        throw new Error(result.error?.description || result.error?.message || 'Sign-in failed');
      // On Android "dismiss" means Cloudy came back to the front without a login code: the
      // browser was closed, or the code went to another app that also handles the redirect
      // (the official OpenCloud app uses the same one, see #75).
      if (result.type === 'dismiss') throw new Error(SIGN_IN_NOT_FINISHED);
      if (result.type !== 'success') throw new Error("Couldn't open the browser to sign in.");

      let response: AuthSession.TokenResponse;
      try {
        response = await withTimeout(
          () =>
            AuthSession.exchangeCodeAsync(
              {
                clientId: OIDC.clientId,
                code: result.params.code,
                redirectUri: OIDC.redirectUri,
                extraParams: request.codeVerifier ? { code_verifier: request.codeVerifier } : undefined,
              },
              discovery,
            ),
          SIGN_IN_TIMEOUT_MS,
        );
      } catch (e) {
        throw new Error(signInErrorMessage(e, server));
      }
      const session = fromTokenResponse(server, response);
      await saveSession(session);
      startSession(session);
    },
    [startSession],
  );

  const value = useMemo(() => ({ status, client, user, signIn, signOut }), [status, client, user, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
