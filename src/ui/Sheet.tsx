import type { ReactNode } from 'react';
import { type ColorValue, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IconName } from '@/lib/format';

import { Icon, Text } from './Text';
import { useColors } from './theme';

/** Modal bottom sheet. */
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.anchor} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: colors.surfaceContainerLow, paddingBottom: insets.bottom + 8 }]}>
          <View style={[styles.handle, { backgroundColor: colors.onSurfaceVariant }]} />
          {children}
        </View>
      </View>
    </Modal>
  );
}

export function SheetHeader({ title, subtitle, leading }: { title: string; subtitle?: string; leading?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.header}>
      {leading}
      <View style={{ flex: 1 }}>
        <Text variant="titleMedium" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="bodyMedium" color={colors.onSurfaceVariant} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

export function SheetItem({
  icon,
  label,
  onPress,
  color,
  detail,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: ColorValue;
  /** Short value on the right, e.g. the current choice. */
  detail?: string;
}) {
  const colors = useColors();
  return (
    <Pressable onPress={onPress} android_ripple={{ color: colors.outlineVariant }} style={styles.item} accessibilityRole="button">
      <Icon name={icon} color={color ?? colors.onSurfaceVariant} />
      <Text variant="bodyLarge" color={color} style={{ flex: 1 }}>
        {label}
      </Text>
      {detail ? (
        <Text variant="bodyMedium" color={colors.onSurfaceVariant} numberOfLines={1} style={{ maxWidth: '45%' }}>
          {detail}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function SheetToggle({
  icon,
  label,
  value,
  detail,
  checkIcon = 'check',
  onPress,
}: {
  icon: IconName;
  label: string;
  value: boolean;
  /** Short text before the check, e.g. the sort direction. */
  detail?: string;
  checkIcon?: IconName;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: colors.outlineVariant }}
      style={styles.item}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
    >
      <Icon name={icon} color={colors.onSurfaceVariant} />
      <Text variant="bodyLarge" style={{ flex: 1 }}>
        {label}
      </Text>
      {detail ? (
        <Text variant="labelLarge" color={colors.primary}>
          {detail}
        </Text>
      ) : null}
      {value ? <Icon name={checkIcon} color={colors.primary} /> : <View style={{ width: 24 }} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  anchor: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 8 },
  handle: { width: 32, height: 4, borderRadius: 2, alignSelf: 'center', opacity: 0.4, marginBottom: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 24, paddingVertical: 12 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 24, height: 56 },
});

/** A small heading over a group of rows, in a sheet or a settings list. */
export function SheetLabel({ children }: { children: string }) {
  const colors = useColors();
  return (
    <Text variant="titleSmall" color={colors.primary} style={labelStyle}>
      {children}
    </Text>
  );
}

const labelStyle = { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 4 };
