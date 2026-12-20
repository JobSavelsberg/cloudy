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
      {options.map((o, i) => {
        const selected = o.key === value;
        const fg = selected ? colors.onSecondaryContainer : colors.onSurface;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            android_ripple={{ color: colors.outlineVariant }}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={[
              styles.segment,
              i > 0 && { borderLeftWidth: 1, borderColor: colors.outline },
              selected && { backgroundColor: colors.secondaryContainer },
            ]}
          >
            {/* The check stands in for the icon, as in Material 3 */}
            <Icon name={selected ? 'check' : o.icon} size={18} color={fg} />
            <Text variant="labelLarge" color={fg} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', height: 40, borderRadius: 20, borderWidth: 1, overflow: 'hidden' },
  segment: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
});
