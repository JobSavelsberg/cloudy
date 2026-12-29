import { StyleSheet, View } from 'react-native';

import { useIsDisconnected } from '@/store/data';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

/** Says that there is no connection; nothing while there is one. */
export function OfflineBanner() {
  const colors = useColors();
  if (!useIsDisconnected()) return null;
  return (
    <View style={[styles.banner, { backgroundColor: colors.surfaceContainerHigh }]} accessibilityRole="alert">
      <Icon name="cloud-off-outline" size={18} color={colors.onSurfaceVariant} />
      <Text variant="bodyMedium" color={colors.onSurfaceVariant} style={{ flex: 1 }}>
        {"Offline. Showing what's saved on this phone."}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
});
