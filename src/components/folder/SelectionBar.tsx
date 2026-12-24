import { type ColorValue, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { IconName } from '@/shared/format';
import type { Entry } from '@/api/types';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

export type SelectionAction = 'save' | 'copy' | 'move' | 'rename' | 'delete';

/** The bar of actions at the bottom while items are selected. Rename only for a single item. */
export function SelectionBar({
  selected,
  onAction,
}: {
  selected: Entry[];
  onAction: (action: SelectionAction) => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom + 8, backgroundColor: colors.surfaceContainer }]}>
      <BarAction
        icon="download-outline"
        label="Download"
        disabled={!selected.some((e) => !e.isDir)}
        onPress={() => onAction('save')}
      />
      <BarAction icon="content-copy" label="Copy" onPress={() => onAction('copy')} />
      <BarAction icon="folder-move-outline" label="Move" onPress={() => onAction('move')} />
      {selected.length === 1 ? (
        <BarAction icon="pencil-outline" label="Rename" onPress={() => onAction('rename')} />
      ) : null}
      <BarAction icon="delete-outline" label="Delete" color={colors.error} onPress={() => onAction('delete')} />
    </View>
  );
}

/** An icon with a label under it. */
function BarAction({
  icon,
  label,
  onPress,
  disabled,
  color,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: ColorValue;
}) {
  const colors = useColors();
  const foregroundColor = color ?? colors.onSurface;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      android_ripple={{ color: colors.outlineVariant, borderless: true }}
      style={[styles.action, disabled && { opacity: 0.38 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
    >
      <Icon name={icon} color={foregroundColor} />
      <Text variant="labelMedium" color={foregroundColor}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    paddingTop: 8,
    paddingHorizontal: 8,
  },
  action: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: 8, borderRadius: 16 },
});
