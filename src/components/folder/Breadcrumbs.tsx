import { type ComponentRef, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import type { Drive } from '@/api/types';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

/**
 * The app bar title: the path from the drive root to this folder, at title size.
 * Folders above this one are dimmed and tappable; long paths scroll to keep this folder in view.
 */
export function Breadcrumbs({
  drive,
  path,
  onNavigate,
}: {
  drive: Drive;
  path: string;
  onNavigate: (p: string) => void;
}) {
  const colors = useColors();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const segments = path.split('/').filter(Boolean);
  const crumbs = [
    { label: drive.name, targetPath: '/' },
    ...segments.map((seg, i) => ({ label: seg, targetPath: '/' + segments.slice(0, i + 1).join('/') })),
  ];

  return (
    <ScrollView
      // A fresh view per folder: a reused one kept its old content width and stopped short of the end
      key={path}
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.content}
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
    >
      {crumbs.map(({ label, targetPath }, i) => {
        const current = i === crumbs.length - 1;
        return (
          <View key={targetPath} style={styles.segment}>
            {i > 0 ? <Icon name="chevron-right" size={20} color={colors.outline} /> : null}
            {current ? (
              <Text variant="titleLarge" accessibilityRole="header">
                {label}
              </Text>
            ) : (
              <Pressable onPress={() => onNavigate(targetPath)} hitSlop={12}>
                <Text variant="titleLarge" color={colors.onSurfaceVariant}>
                  {label}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  content: { flexDirection: 'row', alignItems: 'center' },
  segment: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
