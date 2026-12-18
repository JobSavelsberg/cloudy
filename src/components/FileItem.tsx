import { Image } from 'expo-image';
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { fileIcon, formatDate, formatSize } from '@/lib/format';
import type { Entry, ImageSource } from '@/lib/types';
import { IconButton } from '@/ui/buttons';
import { ProgressBar } from '@/ui/misc';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

type Props = {
  entry: Entry;
  thumb: ImageSource | null;
  /** Download progress 0..1 while the file is being fetched for opening. */
  progress?: number;
  onPress: (entry: Entry) => void;
  onMenu?: (entry: Entry) => void;
};

function Thumb({ entry, thumb, size, radius }: { entry: Entry; thumb: ImageSource | null; size: number; radius: number }) {
  const colors = useColors();
  const [failed, setFailed] = useState(false);
  const folder = entry.isDir;
  const showImage = thumb && !failed;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: folder ? colors.secondaryContainer : colors.surfaceContainerHighest,
      }}
    >
      <Icon
        name={fileIcon(entry.name, entry.mime, entry.isDir)}
        size={size >= 80 ? 40 : 24}
        color={folder ? colors.onSecondaryContainer : colors.onSurfaceVariant}
      />
      {showImage ? (
        <Image
          source={thumb}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
          recyclingKey={entry.path}
          onError={() => setFailed(true)}
        />
      ) : null}
    </View>
  );
}

function subtitle(entry: Entry): string {
  const date = formatDate(entry.modified);
  if (entry.isDir) return date;
  return [formatSize(entry.size), date].filter(Boolean).join(' · ');
}

export const FileRow = memo(function FileRow({ entry, thumb, progress, onPress, onMenu }: Props) {
  const colors = useColors();
  return (
    <Pressable
      onPress={() => onPress(entry)}
      onLongPress={onMenu ? () => onMenu(entry) : undefined}
      android_ripple={{ color: colors.outlineVariant }}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={entry.name}
    >
      <Thumb entry={entry} thumb={thumb} size={40} radius={entry.isDir ? 12 : 8} />
      <View style={styles.rowText}>
        <Text variant="bodyLarge" numberOfLines={1}>
          {entry.name}
        </Text>
        {progress !== undefined ? (
          <ProgressBar value={progress} style={{ marginTop: 8, marginBottom: 4 }} />
        ) : (
          <Text variant="bodyMedium" color={colors.onSurfaceVariant} numberOfLines={1}>
            {subtitle(entry)}
          </Text>
        )}
      </View>
      {onMenu ? <IconButton icon="dots-vertical" label={`More options for ${entry.name}`} onPress={() => onMenu(entry)} /> : null}
    </Pressable>
  );
});

export const FileTile = memo(function FileTile({ entry, thumb, progress, onPress, onMenu, width }: Props & { width: number }) {
  const colors = useColors();
  return (
    <View style={[styles.tile, { width, backgroundColor: colors.surfaceContainerLow }]}>
      <Pressable
        onPress={() => onPress(entry)}
        onLongPress={onMenu ? () => onMenu(entry) : undefined}
        android_ripple={{ color: colors.outlineVariant }}
        accessibilityRole="button"
        accessibilityLabel={entry.name}
      >
        <View style={styles.tileHead}>
          <Text variant="titleSmall" numberOfLines={1} style={{ flex: 1, marginLeft: 12 }}>
            {entry.name}
          </Text>
          {onMenu ? <IconButton icon="dots-vertical" size={20} label={`More options for ${entry.name}`} onPress={() => onMenu(entry)} /> : null}
        </View>
        <View style={{ paddingHorizontal: 8, paddingBottom: 8 }}>
          <Thumb entry={entry} thumb={thumb} size={width - 16} radius={12} />
          {progress !== undefined ? <ProgressBar value={progress} style={{ marginTop: 8 }} /> : null}
        </View>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 72, paddingLeft: 16, paddingRight: 4, gap: 16 },
  rowText: { flex: 1, justifyContent: 'center' },
  tile: { borderRadius: 16, overflow: 'hidden' },
  tileHead: { flexDirection: 'row', alignItems: 'center', height: 44 },
});
