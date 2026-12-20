import { ActivityIndicator, type ColorValue, StyleSheet, View, type ViewStyle } from 'react-native';

import { type IconName, initials } from '@/shared/format';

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

/**
 * A circular progress ring, filling clockwise from the top.
 * Built from two clipped half-circles (no SVG): each half shows one rotated half-ring.
 */
export function ProgressRing({ value, size, stroke = 3, color, trackColor }: { value: number; size: number; stroke?: number; color: ColorValue; trackColor: ColorValue }) {
  const deg = Math.max(0, Math.min(1, value)) * 360;
  // A ring with only its top and right borders drawn is a half-ring from 315° to 135°.
  const halfRing = { width: size, height: size, borderRadius: size / 2, borderWidth: stroke, borderColor: 'transparent', borderTopColor: color, borderRightColor: color };
  const half = { position: 'absolute' as const, top: 0, width: size / 2, height: size, overflow: 'hidden' as const };
  return (
    <View style={{ width: size, height: size }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
      <View style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: stroke, borderColor: trackColor }} />
      {/* Right half: 0–180°. The half-ring starts hidden on the left and turns into view. */}
      <View style={[half, { left: size / 2 }]}>
        <View style={[halfRing, { marginLeft: -size / 2, transform: [{ rotate: `${Math.min(deg, 180) - 135}deg` }] }]} />
      </View>
      {/* Left half: 180–360°, only once the right half is full. */}
      {deg > 180 ? (
        <View style={[half, { left: 0 }]}>
          <View style={[halfRing, { transform: [{ rotate: `${deg - 135}deg` }] }]} />
        </View>
      ) : null}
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
