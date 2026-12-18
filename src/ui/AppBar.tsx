import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton } from './buttons';
import { Text } from './Text';
import { useColors } from './theme';

/** Material 3 small top app bar, drawn under the status bar. */
export function AppBar({
  title,
  subtitle,
  onBack,
  actions,
  backIcon = 'arrow-left',
}: {
  /** Text, or a component such as breadcrumbs that draws its own titleLarge text. */
  title: string | ReactNode;
  subtitle?: ReactNode;
  onBack?: () => void;
  actions?: ReactNode;
  backIcon?: 'arrow-left' | 'close';
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top, backgroundColor: colors.surface }]}>
      <View style={styles.row}>
        {onBack ? (
          <IconButton icon={backIcon} label="Back" onPress={onBack} color={colors.onSurface} />
        ) : (
          <View style={{ width: 8 }} />
        )}
        <View style={styles.titles}>
          {typeof title === 'string' ? (
            <Text variant="titleLarge" numberOfLines={1}>
              {title}
            </Text>
          ) : (
            title
          )}
          {subtitle ? (
            typeof subtitle === 'string' ? (
              <Text variant="bodyMedium" color={colors.onSurfaceVariant} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : (
              <View style={styles.subtitleRow}>{subtitle}</View>
            )
          ) : null}
        </View>
        <View style={styles.actions}>{actions}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { zIndex: 1 },
  row: { height: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  titles: { flex: 1, marginLeft: 4, justifyContent: 'center' },
  subtitleRow: { flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  actions: { flexDirection: 'row', alignItems: 'center' },
});
