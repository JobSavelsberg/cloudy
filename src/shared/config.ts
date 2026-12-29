/**
 * OIDC client used to sign in.
 *
 * By default this reuses the public "OpenCloudAndroid" client that every OpenCloud
 * server's built-in IdP ships with, so no server-side configuration is needed.
 * If you run an external IdP (Keycloak, Authentik, ...) or want your own client,
 * register a public client with PKCE and change these values. If you change
 * the redirect URI's scheme, update `scheme` in app.json as well.
 */
export const OIDC = {
  clientId: 'OpenCloudAndroid',
  redirectUri: 'oc://android.opencloud.eu',
  scopes: ['openid', 'offline_access', 'email', 'profile'],
} as const;

/** Typing this as the server address opens the app with fake data. */
export const DEMO_SERVER = 'demo';

/** The demo is for development and the UI tests (e2e.yml sets the variable), not in releases. */
export const HAS_DEMO = process.env.NODE_ENV !== 'production' || process.env.EXPO_PUBLIC_DEMO === '1';

/** Thumbnail edge length in pixels requested from the server. */
export const THUMB_SIZE = 512;
