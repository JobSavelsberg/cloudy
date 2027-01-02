import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { cancelUploads, clearFinishedUploads, retryUploads, useUploads } from '@/files/uploads';
import { uploadSummary } from '@/files/uploadSummary';
import { Button } from '@/ui/buttons';
import { ProgressBar } from '@/ui/indicators';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

/** Snackbar-style summary of running uploads. Renders nothing when idle. */
export function UploadBar() {
  const colors = useColors();
  const items = useUploads();
  const allDone = items.length > 0 && items.every((i) => i.status === 'done');

  // Hide the "done" message after a few seconds if nothing failed.
  useEffect(() => {
    if (!allDone) return;
    const t = setTimeout(clearFinishedUploads, 3500);
    return () => clearTimeout(t);
  }, [allDone]);

  const summary = uploadSummary(items);
  if (!summary) return null;
  const { state, icon, title, body, progress } = summary;
  const isUnfinished = state === 'active' || state === 'waiting';
  const button = (label: string, onPress: () => void) => (
    <Button kind="text" title={label} onPress={onPress} color={colors.inverseOnSurface} />
  );
  return (
    <View style={[styles.bar, { backgroundColor: colors.inverseSurface }]} accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <Icon name={icon} color={colors.inverseOnSurface} size={20} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyMedium" color={colors.inverseOnSurface} numberOfLines={1}>
            {title}
          </Text>
          {body ? (
            <Text variant="bodySmall" color={colors.inverseOnSurface} numberOfLines={2} style={{ opacity: 0.8 }}>
              {body}
            </Text>
          ) : null}
        </View>
        {isUnfinished ? button('Cancel', cancelUploads) : null}
        {state === 'failed' ? button('Retry', retryUploads) : null}
        {isUnfinished ? null : button('Dismiss', clearFinishedUploads)}
      </View>
      {isUnfinished ? (
        // The usual colours are for the other background: on this one the empty part would stand out
        <ProgressBar
          value={progress}
          color={colors.inverseOnSurface}
          trackColor="rgba(128,128,128,0.4)"
          style={{ marginTop: 10 }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderRadius: 8, paddingHorizontal: 16, paddingVertical: 12, elevation: 6, minHeight: 48 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
