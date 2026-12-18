import { ActivityIndicator, type ColorValue, StyleSheet, View, type ViewStyle } from 'react-native';

import { type IconName, initials } from '@/lib/format';

import { Button } from './buttons';
import { Icon, Text } from './Text';
import { useColors } from './theme';

export function ProgressBar({ value, style, color }: { value: number; style?: ViewStyle; color?: ColorValue }) {
  const colors = useColors();
  return (
    <View style={[styles.track, { backgroundColor: colors.secondaryContainer }, style]}>
      <View
        style={[
          styles.fill,
          { width: `${Math.max(0, Math.min(1, value)) * 100}%`, backgroundColor: color ?? colors.primary },
        ]}
      />
    </View>
  );
}

export function Spinner() {
  const colors = useColors();
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.primary as string} />
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
  top,
}: {
  icon: IconName;
  title: string;
  body?: string;
  action?: { title: string; onPress: () => void };
  /** Sit near the top instead of centred, e.g. above a keyboard. */
  top?: boolean;
}) {
  const colors = useColors();
  return (
    <View style={top ? styles.top : styles.center}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceContainerHigh }]}>
        <Icon name={icon} size={36} color={colors.onSurfaceVariant} />
      </View>
      <Text variant="titleMedium" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {body ? (
        <Text variant="bodyMedium" color={colors.onSurfaceVariant} style={{ textAlign: 'center', marginTop: 4 }}>
          {body}
        </Text>
      ) : null}
      {action ? <Button kind="tonal" title={action.title} onPress={action.onPress} style={{ marginTop: 20 }} /> : null}
    </View>
  );
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  const colors = useColors();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.tertiaryContainer,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text variant={size > 40 ? 'titleMedium' : 'labelLarge'} color={colors.onTertiaryContainer}>
        {initials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, minHeight: 300 },
  top: { alignItems: 'center', paddingHorizontal: 32, paddingTop: 56 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
});
