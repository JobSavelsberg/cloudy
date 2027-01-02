import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider } from 'expo-router';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { LogBox } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppError, ScreenError } from '@/components/ErrorScreen';
import { useSendEdits } from '@/files/editing';
import { useOfflineSync } from '@/offline/offlineSync';
import { filesFromShareIntent } from '@/files/incoming';
import { AuthProvider, useAuth } from '@/session/auth';
import { setPendingShare } from '@/files/pendingShare';
import { startUploadBackground } from '@/files/uploadNative';
import { setUploadClient } from '@/files/uploads';
import { DataProvider } from '@/store/data';
import { staticColors, useColors, useIsDark } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync();
startUploadBackground();

// Two schemes on purpose: cloudy:// for the app's own links, oc:// for the OIDC redirect.
// Left in, this dev-only warning's banner also covers the "Try it with demo data" button.
LogBox.ignoreLogs(['Linking found multiple possible URI schemes']);

// A crash is caught per screen, so the others, uploads and the offline sync go on; and around the
// whole app for what is outside the screens.
export const unstable_settings = { screenErrorBoundary: ScreenError };
export { AppError as ErrorBoundary };

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ShareIntentProvider options={{ resetOnBackground: false }}>
        <DataProvider>
          <AuthProvider>
            <Root />
          </AuthProvider>
        </DataProvider>
      </ShareIntentProvider>
    </GestureHandlerRootView>
  );
}

function Root() {
  const { status, client } = useAuth();
  useSendEdits(client);
  useOfflineSync(client);
  // Without a cleanup: when Cloudy is swiped away the uploads go on
  useEffect(() => {
    if (status !== 'loading') setUploadClient(client);
  }, [status, client]);
  const dark = useIsDark();
  const colors = useColors();
  const base = dark ? DarkTheme : DefaultTheme;
  const fixed = dark ? staticColors.dark : staticColors.light;

  useEffect(() => {
    if (status !== 'loading') void SplashScreen.hideAsync();
  }, [status]);

  if (status === 'loading') return null;

  return (
    <ThemeProvider
      value={{
        ...base,
        colors: {
          ...base.colors,
          background: fixed.background as string,
          card: fixed.surface as string,
          primary: fixed.primary as string,
        },
      }}
    >
      <StatusBar style={dark ? 'light' : 'dark'} />
      <IncomingShares />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={status === 'signedIn'}>
          <Stack.Screen name="index" />
          <Stack.Screen name="browse" />
          <Stack.Screen name="trash" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="save" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="viewer" options={{ animation: 'fade', contentStyle: { backgroundColor: '#000000' } }} />
        </Stack.Protected>
        <Stack.Protected guard={status === 'signedOut'}>
          <Stack.Screen name="login" options={{ animation: 'fade' }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}

/** Picks up files shared from other apps and opens the "Save to" screen. */
function IncomingShares() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const { status } = useAuth();

  useEffect(() => {
    if (!hasShareIntent) return;
    const files = filesFromShareIntent(shareIntent);
    resetShareIntent();
    if (!files.length) return;
    setPendingShare(files);
    // When signed out, the home screen opens "save" after login.
    if (status === 'signedIn') router.push('/save');
  }, [hasShareIntent, shareIntent, resetShareIntent, status]);

  return null;
}
