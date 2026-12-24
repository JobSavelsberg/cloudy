import { Pressable, StyleSheet, View } from 'react-native';

import type { IconName } from '@/shared/format';

import { Icon, Text } from './Text';
import { useColors } from './theme';

/** Material 3 segmented button: one choice out of a few, shown side by side. */
export function SegmentedButtons<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string; icon: IconName }[];
  value: K;
  onChange: (key: K) => void;
}) {
  const colors = useColors();
  return (
    <View style={[styles.group, { borderColor: colors.outline }]} accessibilityRole="radiogroup">
      {options.map((option, index) => {
        const selected = option.key === value;
        const foregroundColor = selected ? colors.onSecondaryContainer : colors.onSurface;
        return (
          <Pressable
            key={option.key}
            onPress={() => onChange(option.key)}
            android_ripple={{ color: colors.outlineVariant }}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={[
              styles.segment,
              index > 0 && { borderLeftWidth: 1, borderColor: colors.outline },
              selected && { backgroundColor: colors.secondaryContainer },
            ]}
          >
            {/* The check stands in for the icon, as in Material 3 */}
            <Icon name={selected ? 'check' : option.icon} size={18} color={foregroundColor} />
            <Text variant="labelLarge" color={foregroundColor} numberOfLines={1}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', height: 40, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
});
