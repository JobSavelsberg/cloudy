/**
 * Deep links that are not screens: the OIDC redirect (oc://android.opencloud.eu?code=...)
 * is handled by expo-auth-session, and share-intent links by expo-share-intent.
 * Keep the router from trying to navigate to them.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  try {
    if (path.startsWith('oc://') || path.includes('android.opencloud.eu') || path.includes('dataUrl=')) {
      return initial ? '/' : null;
    }
    return path;
  } catch {
    return '/';
  }
}
