import { Pressable, StyleSheet, View } from 'react-native';

import type { SortKey, TypeFilter } from '@/lib/arrange';
import type { IconName } from '@/lib/format';
import { setPref, usePrefs } from '@/lib/prefs';
import { Sheet, SheetLabel, SheetToggle } from '@/ui/Sheet';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

/** `order`: how each sort reads in its natural direction, then reversed. */
const SORTS: { key: SortKey; label: string; icon: IconName; order: [string, string] }[] = [
  { key: 'name', label: 'Name', icon: 'sort-alphabetical-ascending', order: ['A–Z', 'Z–A'] },
  { key: 'modified', label: 'Date modified', icon: 'clock-outline', order: ['Newest first', 'Oldest first'] },
  { key: 'size', label: 'Size', icon: 'sort-numeric-descending', order: ['Largest first', 'Smallest first'] },
];
const FILTERS: { key: TypeFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'folders', label: 'Folders' },
  { key: 'images', label: 'Images' },
  { key: 'media', label: 'Audio & video' },
  { key: 'documents', label: 'Documents' },
];

/** Sorting (saved) and the type filter (for this folder visit only), in a sheet. */
export function ViewOptions({
  visible,
  onClose,
  filter,
  onFilter,
}: {
  visible: boolean;
  onClose: () => void;
  filter: TypeFilter;
  onFilter: (f: TypeFilter) => void;
}) {
  const prefs = usePrefs();
  return (
    <Sheet visible={visible} onClose={onClose}>
      <SheetLabel>Sort by</SheetLabel>
      {SORTS.map((s) => {
        const active = prefs.sort === s.key;
        return (
          <SheetToggle
            key={s.key}
            icon={s.icon}
            label={s.label}
            value={active}
            // Tap the active sort again to flip its direction
            detail={active ? s.order[prefs.reverse ? 1 : 0] : undefined}
            checkIcon={prefs.reverse ? 'arrow-up' : 'arrow-down'}
            onPress={() => {
              if (active) setPref('reverse', !prefs.reverse);
              else {
                setPref('sort', s.key);
                setPref('reverse', false);
              }
            }}
          />
        );
      })}
      <SheetToggle icon="folder-outline" label="Folders first" value={prefs.foldersFirst} onPress={() => setPref('foldersFirst', !prefs.foldersFirst)} />
      <SheetLabel>Show</SheetLabel>
      <View style={styles.chips}>
        {FILTERS.map((x) => (
          <Chip key={x.key} label={x.label} selected={filter === x.key} onPress={() => onFilter(x.key)} />
        ))}
      </View>
    </Sheet>
  );
}

/** Material 3 filter chip. */
function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={[
        styles.chip,
        selected
          ? { backgroundColor: colors.secondaryContainer, borderColor: colors.secondaryContainer, paddingLeft: 8 }
          : { borderColor: colors.outlineVariant },
      ]}
    >
      {selected ? <Icon name="check" size={18} color={colors.onSecondaryContainer} /> : null}
      <Text variant="labelLarge" color={selected ? colors.onSecondaryContainer : colors.onSurfaceVariant}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 24, paddingTop: 8, paddingBottom: 24 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 32, paddingHorizontal: 16, borderRadius: 8, borderWidth: 1 },
});
