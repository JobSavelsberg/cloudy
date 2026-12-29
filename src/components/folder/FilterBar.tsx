import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ViewOptions } from './ViewOptions';
import type { TypeFilter } from '@/files/arrange';
import { usePrefs } from '@/files/prefs';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

/**
 * Above the files: the search button, and the view options. Sorting and filters sit with search:
 * they all change which files you see and in what order.
 */
export function FilterBar({
  filter,
  onFilter,
  onSearch,
}: {
  filter: TypeFilter;
  onFilter: (filter: TypeFilter) => void;
  onSearch: () => void;
}) {
  const colors = useColors();
  const height = usePrefs().compact ? 40 : 48;
  const [optionsOpen, setOptionsOpen] = useState(false);
  const shape = { height, borderRadius: height / 2 };
  // Tinted while a filter hides files, so an emptier folder doesn't look like lost files
  const optionsColor = filter === 'all' ? colors.surfaceContainerHigh : colors.secondaryContainer;
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onSearch}
        style={[styles.search, shape, { backgroundColor: colors.surfaceContainerHigh }]}
        accessibilityRole="search"
        accessibilityLabel="Search"
      >
        <Icon name="magnify" size={20} color={colors.onSurfaceVariant} />
        {/* Just "Search": the folder's name is already in the title right above */}
        <Text variant="bodyLarge" color={colors.onSurfaceVariant}>
          Search
        </Text>
      </Pressable>
      <Pressable
        onPress={() => setOptionsOpen(true)}
        style={[styles.options, shape, { width: height, backgroundColor: optionsColor }]}
        android_ripple={{ color: colors.onSurfaceVariant, borderless: true, radius: height / 2 }}
        accessibilityRole="button"
        accessibilityLabel="View options"
      >
        <Icon name="tune-variant" size={22} color={colors.onSurfaceVariant} />
      </Pressable>
      <ViewOptions visible={optionsOpen} onClose={() => setOptionsOpen(false)} filter={filter} onFilter={onFilter} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, marginHorizontal: 16, marginBottom: 8 },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  options: { alignItems: 'center', justifyContent: 'center' },
});
