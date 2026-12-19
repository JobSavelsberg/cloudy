import { Image } from 'expo-image';
import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { fileColor, fileIcon, formatDate, formatSize } from '@/lib/format';
import type { Entry, ImageSource } from '@/lib/types';
import { IconButton } from '@/ui/buttons';
import { ProgressRing } from '@/ui/misc';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { LIST_PRESS_DELAY } from '@/ui/press';

type Props = {
  entry: Entry;
  thumb: ImageSource | null;
  /** Download progress 0..1 while the file is being fetched for opening. */
  progress?: number;
  /** Already downloaded to this device. */
  downloaded?: boolean;
  onPress: (entry: Entry) => void;
  onMenu?: (entry: Entry) => void;
  showColor?: boolean;
  showSize?: boolean;
  showModified?: boolean;
};

export function Thumb({
  entry,
  thumb,
  size,
  radius,
  colorized,
  progress,
  downloaded,
}: {
  entry: Entry;
  thumb: ImageSource | null;
  size: number;
  radius: number;
  colorized: boolean;
  /** 0..1 while downloading: a ring over the thumbnail. */
  progress?: number;
  /** Already on the device: a small check badge in the corner. */
  downloaded?: boolean;
}) {
  const colors = useColors();
  const [failed, setFailed] = useState(false);
  const folder = entry.isDir;
  const showImage = thumb && !failed;
  const iconColor = folder
    ? colors.onSecondaryContainer
    : colorized
      ? (fileColor(entry.name, entry.mime) ?? colors.onSurfaceVariant)
      : colors.onSurfaceVariant;
  const large = size >= 80;
  const badge = large ? 24 : 16;
  return (
    <View style={{ width: size, height: size }}>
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
          size={size >= 80 ? 40 : 20}
          color={iconColor}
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
        {progress !== undefined ? (
          // Fixed dark scrim and white ring: they sit on photos as well as icons, in both themes
          <View style={[StyleSheet.absoluteFill, styles.scrim]}>
            <ProgressRing value={progress} size={large ? 56 : 26} stroke={large ? 4 : 2.5} color="#fff" trackColor="rgba(255,255,255,0.3)" />
          </View>
        ) : null}
      </View>
      {downloaded && progress === undefined ? (
        <View
          style={[
            styles.badge,
            { width: badge + 4, height: badge + 4, borderRadius: badge / 2 + 2, backgroundColor: colors.surface },
            large ? { right: 6, bottom: 6 } : { right: -5, bottom: -5 },
          ]}
          accessibilityLabel="Downloaded"
        >
          <Icon name="check-circle" size={badge} color={colors.onSurfaceVariant} />
        </View>
      ) : null}
    </View>
  );
}

function subtitle(entry: Entry, showSize: boolean, showModified: boolean): string {
  const date = showModified ? formatDate(entry.modified) : '';
  if (entry.isDir) return date;
  if (!showSize) return date;
  return [formatSize(entry.size), date].filter(Boolean).join(' · ');
}

export const FileRow = memo(function FileRow({ entry, thumb, progress, downloaded, onPress, onMenu, showColor = true, showSize = true, showModified = true }: Props) {
  const colors = useColors();
  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => onPress(entry)}
        onLongPress={onMenu ? () => onMenu(entry) : undefined}
        unstable_pressDelay={LIST_PRESS_DELAY}
        android_ripple={{ color: colors.outlineVariant }}
        style={styles.rowPressable}
        accessibilityRole="button"
        accessibilityLabel={entry.name}
      >
        <Thumb entry={entry} thumb={thumb} size={32} radius={entry.isDir ? 9 : 7} colorized={showColor} progress={progress} downloaded={downloaded} />
        <View style={styles.rowText}>
          <Text variant="bodyLarge" numberOfLines={1}>
            {entry.name}
          </Text>
          {subtitle(entry, showSize, showModified) ? (
            <Text variant="bodySmall" color={colors.onSurfaceVariant} numberOfLines={1} style={{ opacity: 0.7 }}>
              {subtitle(entry, showSize, showModified)}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {onMenu ? <IconButton icon="dots-vertical" label={`More options for ${entry.name}`} onPress={() => onMenu(entry)} /> : null}
    </View>
  );
});

export const FileTile = memo(function FileTile({ entry, thumb, progress, downloaded, onPress, onMenu, width, showColor = true }: Props & { width: number }) {
  const colors = useColors();
  return (
    <View style={[styles.tile, { width, backgroundColor: colors.surfaceContainerLow }]}>
      <Pressable
        onPress={() => onPress(entry)}
        onLongPress={onMenu ? () => onMenu(entry) : undefined}
        unstable_pressDelay={LIST_PRESS_DELAY}
        android_ripple={{ color: colors.outlineVariant }}
        accessibilityRole="button"
        accessibilityLabel={entry.name}
      >
        <View style={styles.tileHead}>
          <Text variant="titleSmall" numberOfLines={1} style={{ flex: 1, marginLeft: 10, marginRight: onMenu ? 44 : 10 }}>
            {entry.name}
          </Text>
        </View>
        <View style={{ paddingHorizontal: 6, paddingBottom: 6 }}>
          <Thumb entry={entry} thumb={thumb} size={width - 12} radius={11} colorized={showColor} progress={progress} downloaded={downloaded} />
        </View>
      </Pressable>
      {onMenu ? (
        <View style={styles.tileMenuOverlay} pointerEvents="box-none">
          <IconButton icon="dots-vertical" size={20} label={`More options for ${entry.name}`} onPress={() => onMenu(entry)} />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  // 52dp: still two lines of text and a full 48dp touch target for the menu button
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingRight: 4 },
  rowPressable: { flex: 1, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', paddingLeft: 16, gap: 12 },
  rowText: { flex: 1, justifyContent: 'center' },
  tile: { borderRadius: 14, overflow: 'hidden' },
  tileHead: { flexDirection: 'row', alignItems: 'center', height: 40 },
  tileMenuOverlay: { position: 'absolute', top: 0, right: 0 },
  scrim: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  badge: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
});
