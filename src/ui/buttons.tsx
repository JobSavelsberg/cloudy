import { ActivityIndicator, type ColorValue, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import type { IconName } from '@/shared/format';

import { Icon, Text } from './Text';
import { type Colors, useColors } from './theme';

export function IconButton({
  icon,
  onPress,
  color,
  label,
  size = 24,
  disabled,
}: {
  icon: IconName;
  onPress?: () => void;
  color?: ColorValue;
  /** Accessibility label. */
  label: string;
  size?: number;
  disabled?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      android_ripple={{ color: colors.onSurfaceVariant, borderless: true, radius: 22 }}
      style={[styles.iconButton, disabled && { opacity: 0.38 }]}
    >
      <Icon name={icon} size={size} color={color ?? colors.onSurfaceVariant} />
    </Pressable>
  );
}

type ButtonKind = 'filled' | 'tonal' | 'text' | 'outlined';

function buttonColors(kind: ButtonKind, colors: Colors): { background: ColorValue; foreground: ColorValue } {
  if (kind === 'filled') return { background: colors.primary, foreground: colors.onPrimary };
  if (kind === 'tonal') return { background: colors.secondaryContainer, foreground: colors.onSecondaryContainer };
  return { background: 'transparent', foreground: colors.primary };
}

export function Button({
  title,
  onPress,
  kind = 'filled',
  icon,
  disabled,
  loading,
  style,
  color,
}: {
  title: string;
  onPress?: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  /** Overrides the content colour, e.g. for text buttons on a snackbar. */
  color?: ColorValue;
}) {
  const colors = useColors();
  const { background, foreground } = buttonColors(kind, colors);
  const foregroundColor = color ?? foreground;
  const off = disabled || loading;
  return (
    <View style={[styles.buttonClip, style]}>
      <Pressable
        onPress={onPress}
        disabled={off}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!off, busy: !!loading }}
        android_ripple={{ color: foregroundColor }}
        style={[
          styles.button,
          { backgroundColor: background, paddingHorizontal: kind === 'text' ? 12 : 24 },
          kind === 'outlined' && { borderWidth: 1, borderColor: colors.outline },
          off && { opacity: 0.5 },
        ]}
      >
        {loading ? <ActivityIndicator size="small" color={foregroundColor as string} /> : null}
        {icon && !loading ? <Icon name={icon} size={18} color={foregroundColor} /> : null}
        <Text variant="labelLarge" color={foregroundColor}>
          {title}
        </Text>
      </Pressable>
    </View>
  );
}

export function Fab({ icon, label, onPress }: { icon: IconName; label?: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <View style={[styles.fabClip, { backgroundColor: colors.primaryContainer }]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label ?? icon}
        android_ripple={{ color: colors.onPrimaryContainer }}
        style={[styles.fab, label ? { paddingHorizontal: 20 } : { width: 56 }]}
      >
        <Icon name={icon} color={colors.onPrimaryContainer} />
        {label ? (
          <Text variant="labelLarge" color={colors.onPrimaryContainer}>
            {label}
          </Text>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  buttonClip: { borderRadius: 20, overflow: 'hidden' },
  button: { height: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  fabClip: {
    borderRadius: 16,
    overflow: 'hidden',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  fab: { height: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
});
