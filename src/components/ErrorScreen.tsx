import { type ErrorBoundaryProps, router, useCanGoBack } from 'expo-router';
import { Share, View } from 'react-native';

import { errorReport } from '@/shared/errorReport';
import { VERSION } from '@/shared/version';
import { Button } from '@/ui/buttons';
import { EmptyState } from '@/ui/indicators';
import { useColors } from '@/ui/theme';

/**
 * In place of a screen that crashed. The rest of the app goes on: other screens, uploads and the
 * offline sync aren't part of it.
 */
export function ScreenError({ error, retry }: ErrorBoundaryProps) {
  const canGoBack = useCanGoBack();
  return <ErrorView error={error} retry={retry} onBack={canGoBack ? () => router.back() : undefined} />;
}

/** In place of the whole app, if something outside the screens crashed. There is nothing to go back to. */
export function AppError({ error, retry }: ErrorBoundaryProps) {
  return <ErrorView error={error} retry={retry} />;
}

function ErrorView({ error, retry, onBack }: ErrorBoundaryProps & { onBack?: () => void }) {
  const colors = useColors();
  const share = () => {
    // Fails if the share sheet can't open; there is nothing more to offer then
    Share.share({ message: errorReport(error, VERSION) }).catch(() => {});
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <EmptyState
        icon="alert-circle-outline"
        title="Something went wrong"
        body="This is a problem in Cloudy. Your files on the server are safe."
        action={{ title: 'Try again', onPress: () => void retry() }}
      >
        <View style={{ marginTop: 8 }}>
          {onBack ? <Button kind="text" title="Go back" onPress={onBack} /> : null}
          <Button kind="text" title="Share details" onPress={share} />
        </View>
      </EmptyState>
    </View>
  );
}
