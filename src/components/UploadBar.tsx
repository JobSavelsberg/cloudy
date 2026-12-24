import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { useUploads } from '@/files/uploads';
import { Button } from '@/ui/buttons';
import { ProgressBar } from '@/ui/indicators';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

/** Snackbar-style summary of running uploads. Renders nothing when idle. */
export function UploadBar() {
  const colors = useColors();
  const { items, clear } = useUploads();

  const active = items.filter((i) => i.status === 'queued' || i.status === 'uploading');
  const failed = items.filter((i) => i.status === 'error');
  const done = items.filter((i) => i.status === 'done');
  const current = items.find((i) => i.status === 'uploading');

  // Hide the "done" message after a few seconds if nothing failed.
  useEffect(() => {
    if (active.length || failed.length || !done.length) return;
    const t = setTimeout(clear, 3500);
    return () => clearTimeout(t);
  }, [active.length, failed.length, done.length, clear]);

  if (!items.length) return null;

  const total = items.length;
  const fraction = (done.length + failed.length + (current?.progress ?? 0)) / total;

  let title: string;
  let body: string | undefined;
  if (active.length) {
    title =
      total === 1
        ? `Uploading ${current?.name ?? items[0].name}`
        : `Uploading ${done.length + failed.length + 1} of ${total}`;
    body = total > 1 ? current?.name : undefined;
  } else if (failed.length) {
    title = failed.length === 1 ? `Couldn't upload ${failed[0].name}` : `${failed.length} uploads failed`;
    body = failed[0].error;
  } else {
    title = done.length === 1 ? `Uploaded ${done[0].name}` : `Uploaded ${done.length} files`;
  }

  return (
    <View style={[styles.bar, { backgroundColor: colors.inverseSurface }]} accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <Icon
          name={
            active.length ? 'cloud-upload-outline' : failed.length ? 'alert-circle-outline' : 'check-circle-outline'
          }
          color={colors.inverseOnSurface}
          size={20}
        />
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
        {!active.length ? <Button kind="text" title="Dismiss" onPress={clear} color={colors.inverseOnSurface} /> : null}
      </View>
      {active.length ? <ProgressBar value={fraction} style={{ marginTop: 10 }} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderRadius: 8, paddingHorizontal: 16, paddingVertical: 12, elevation: 6, minHeight: 48 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
