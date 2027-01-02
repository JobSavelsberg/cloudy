import { memo, useState } from 'react';
import { type ColorValue, Pressable, StyleSheet, View } from 'react-native';

import { fileColor, fileIcon, formatDate, formatSize } from '@/shared/format';
import type { Entry, ImageSource } from '@/api/types';
import type { Waiting } from '@/offline/itemStatus';
import { RemoteImage } from './RemoteImage';
import { IconButton } from '@/ui/buttons';
import { ProgressRing } from '@/ui/indicators';
import { Icon, Text } from '@/ui/Text';
import { type Colors, useColors } from '@/ui/theme';
import { LIST_PRESS_DELAY_MS, LONG_PRESS_MS } from '@/ui/press';

type Props = {
  entry: Entry;
  thumb: ImageSource | null;
  /** Download progress 0..1 while the file is being fetched for opening. */
  progress?: number;
  /** Set while the download can't go on: what it waits for. Its icon goes in the ring, its text in a row. */
  waiting?: Waiting;
  /** Kept on the phone with "Keep on this phone": a download-circle badge. */
  offline?: boolean;
  /** No connection, and not on the phone: greyed out. */
  unavailable?: boolean;
  /** Something to know about the item, which a row shows in place of its size and date. */
  note?: string;
  onPress: (entry: Entry) => void;
  onMenu?: (entry: Entry) => void;
  /** Long press: starts or changes a selection. Without it, a long press opens the menu. */
  onLongPress?: (entry: Entry) => void;
  /** Set while selecting: a check takes the menu button's place. */
  selected?: boolean;
  showColor?: boolean;
  showSize?: boolean;
  showModified?: boolean;
  /** Smaller rows and tiles; see the Compact layout setting. */
  compact?: boolean;
};

// Compact: 48dp rows still fit two lines of text and a full 48dp touch target for the menu button
const SIZES = {
  compact: {
    row: 48,
    thumb: 32,
    folderRadius: 9,
    fileRadius: 7,
    head: 36,
    pad: 4,
    tileRadius: 12,
    thumbRadius: 9,
    inset: 8,
    menu: 32,
    menuIcon: 18,
  },
  comfortable: {
    row: 60,
    thumb: 36,
    folderRadius: 10,
    fileRadius: 8,
    head: 44,
    pad: 8,
    tileRadius: 16,
    thumbRadius: 12,
    inset: 12,
    menu: 48,
    menuIcon: 20,
  },
};

function iconSize(thumbnailSize: number): number {
  if (thumbnailSize >= 80) return 40;
  return thumbnailSize <= 32 ? 20 : 24;
}

function iconColor(entry: Entry, colorized: boolean, colors: Colors): ColorValue {
  if (entry.isDir) return colors.onSecondaryContainer;
  return (colorized && fileColor(entry.name, entry.mime)) || colors.onSurfaceVariant;
}

export function FileThumbnail({
  entry,
  thumb,
  size,
  radius,
  colorized,
  progress,
  waiting,
  offline,
  onSelected,
}: {
  entry: Entry;
  thumb: ImageSource | null;
  size: number;
  radius: number;
  colorized: boolean;
  /** 0..1 while downloading: a ring over the thumbnail. */
  progress?: number;
  /** Set while the download can't go on, and what it waits for: its icon goes in the ring. */
  waiting?: Waiting;
  /** Kept on the phone: a download-circle badge in the corner (Material's "download for offline"). */
  offline?: boolean;
  /** On a selected item, whose background is the folder colour: folders switch to the file colour to stand out. */
  onSelected?: boolean;
}) {
  const colors = useColors();
  const folder = entry.isDir;
  const large = size >= 80;
  const imageKey = thumb ? (thumb.cacheKey ?? thumb.uri) : undefined;
  // The icon makes way for the image: it would show through a transparent one
  const [loadedKey, setLoadedKey] = useState<string>();
  const imageShows = !!imageKey && loadedKey === imageKey;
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
          backgroundColor: folder && !onSelected ? colors.secondaryContainer : colors.surfaceContainerHighest,
        }}
      >
        {imageShows ? null : (
          <Icon
            name={fileIcon(entry.name, entry.mime, entry.isDir)}
            size={iconSize(size)}
            color={iconColor(entry, colorized, colors)}
          />
        )}
        {thumb ? (
          <RemoteImage
            key={imageKey}
            onLoad={() => setLoadedKey(imageKey)}
            source={thumb}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={150}
          />
        ) : null}
        {progress !== undefined ? <DownloadOverlay progress={progress} waiting={waiting} large={large} /> : null}
      </View>
      {offline && progress === undefined ? <OfflineBadge large={large} /> : null}
    </View>
  );
}

/** In the corner of what is kept on the phone (Material's "download for offline"). */
function OfflineBadge({ large }: { large: boolean }) {
  const colors = useColors();
  const size = large ? 24 : 16;
  const offset = large ? 6 : -5;
  return (
    <View
      style={[
        styles.badge,
        { width: size + 4, height: size + 4, borderRadius: size / 2 + 2, right: offset, bottom: offset },
        { backgroundColor: colors.surface },
      ]}
      accessibilityLabel="Kept on this phone"
      testID="offline-badge"
    >
      <Icon name="download-circle" size={size} color={colors.onSurfaceVariant} />
    </View>
  );
}

/** The ring over a thumbnail while its file or folder downloads, with an icon while it can't go on. */
function DownloadOverlay({ progress, waiting, large }: { progress: number; waiting?: Waiting; large: boolean }) {
  // Fixed dark scrim and white ring: they sit on photos as well as icons, in both themes
  return (
    <View style={[StyleSheet.absoluteFill, styles.scrim]} accessibilityLabel={waiting?.text}>
      <ProgressRing
        value={progress}
        size={large ? 56 : 26}
        stroke={large ? 4 : 2.5}
        color="#fff"
        trackColor="rgba(255,255,255,0.3)"
      />
      {waiting ? (
        <View style={[StyleSheet.absoluteFill, styles.pause]} testID="download-paused">
          <Icon name={waiting.icon} size={large ? 28 : 14} color="#fff" />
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

export const FileRow = memo(function FileRow({
  entry,
  thumb,
  progress,
  waiting,
  offline,
  unavailable,
  onPress,
  onMenu,
  onLongPress,
  selected,
  note,
  showColor = true,
  showSize = true,
  showModified = true,
  compact = false,
}: Props) {
  const colors = useColors();
  const sizes = SIZES[compact ? 'compact' : 'comfortable'];
  const longPress = onLongPress ?? onMenu;
  const details = waiting?.text ?? note ?? subtitle(entry, showSize, showModified);
  return (
    <View
      style={[
        styles.row,
        { minHeight: sizes.row },
        selected && { backgroundColor: colors.secondaryContainer },
        unavailable && styles.unavailable,
      ]}
    >
      <Pressable
        onPress={() => onPress(entry)}
        onLongPress={longPress && (() => longPress(entry))}
        delayLongPress={LONG_PRESS_MS}
        unstable_pressDelay={LIST_PRESS_DELAY_MS}
        android_ripple={{ color: colors.outlineVariant }}
        style={styles.rowPressable}
        accessibilityRole="button"
        accessibilityLabel={entry.name}
        accessibilityState={selected === undefined ? undefined : { selected }}
      >
        <FileThumbnail
          entry={entry}
          thumb={thumb}
          size={sizes.thumb}
          radius={entry.isDir ? sizes.folderRadius : sizes.fileRadius}
          colorized={showColor}
          progress={progress}
          waiting={waiting}
          offline={offline}
          onSelected={selected}
        />
        <View style={styles.rowText}>
          <Text variant="bodyLarge" numberOfLines={1}>
            {entry.name}
          </Text>
          {details ? (
            <Text variant="bodySmall" color={colors.onSurfaceVariant} numberOfLines={1} style={{ opacity: 0.7 }}>
              {details}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {selected !== undefined ? (
        // Same as tapping the row: while selecting, that toggles the item
        <Pressable
          onPress={() => onPress(entry)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: selected }}
          accessibilityLabel={entry.name}
        >
          <Check selected={selected} />
        </Pressable>
      ) : null}
      {onMenu && selected === undefined ? (
        <IconButton icon="dots-vertical" label={`More options for ${entry.name}`} onPress={() => onMenu(entry)} />
      ) : null}
    </View>
  );
});

/** The selection mark; the item around it handles the tap. */
function Check({ selected }: { selected: boolean }) {
  const colors = useColors();
  return (
    <View style={styles.check} pointerEvents="none">
      <Icon
        name={selected ? 'check-circle' : 'checkbox-blank-circle-outline'}
        color={selected ? colors.primary : colors.onSurfaceVariant}
      />
    </View>
  );
}

export const FileTile = memo(function FileTile({
  entry,
  thumb,
  progress,
  waiting,
  offline,
  unavailable,
  onPress,
  onMenu,
  onLongPress,
  selected,
  width,
  showColor = true,
  compact = false,
}: Props & { width: number }) {
  const colors = useColors();
  const sizes = SIZES[compact ? 'compact' : 'comfortable'];
  const longPress = onLongPress ?? onMenu;
  return (
    <View
      style={[
        styles.tile,
        {
          width,
          borderRadius: sizes.tileRadius,
          backgroundColor: selected ? colors.secondaryContainer : colors.surfaceContainerLow,
        },
        unavailable && styles.unavailable,
      ]}
    >
      <Pressable
        onPress={() => onPress(entry)}
        onLongPress={longPress && (() => longPress(entry))}
        delayLongPress={LONG_PRESS_MS}
        unstable_pressDelay={LIST_PRESS_DELAY_MS}
        android_ripple={{ color: colors.outlineVariant }}
        accessibilityRole="button"
        accessibilityLabel={entry.name}
        accessibilityState={selected === undefined ? undefined : { selected }}
      >
        <View style={[styles.tileHead, { height: sizes.head }]}>
          <Text
            variant="titleSmall"
            numberOfLines={1}
            style={{ flex: 1, marginLeft: sizes.inset, marginRight: onMenu ? sizes.menu : sizes.inset }}
          >
            {entry.name}
          </Text>
        </View>
        <View style={{ paddingHorizontal: sizes.pad, paddingBottom: sizes.pad }}>
          <FileThumbnail
            entry={entry}
            thumb={thumb}
            size={width - 2 * sizes.pad}
            radius={sizes.thumbRadius}
            colorized={showColor}
            progress={progress}
            waiting={waiting}
            offline={offline}
            onSelected={selected}
          />
        </View>
      </Pressable>
      {selected !== undefined ? (
        // The 48dp button is centred on the title bar and pushed past the edge, so its icon takes only `menu` of the bar
        <View
          style={[styles.tileMenuOverlay, { top: (sizes.head - 48) / 2, right: (sizes.menu - 48) / 2 }]}
          pointerEvents="none"
        >
          <Check selected={selected} />
        </View>
      ) : null}
      {onMenu && selected === undefined ? (
        // The 48dp button is centred on the title bar and pushed past the edge, so its icon takes only `menu` of the bar
        <View
          style={[styles.tileMenuOverlay, { top: (sizes.head - 48) / 2, right: (sizes.menu - 48) / 2 }]}
          pointerEvents="box-none"
        >
          <IconButton
            icon="dots-vertical"
            size={sizes.menuIcon}
            label={`More options for ${entry.name}`}
            onPress={() => onMenu(entry)}
          />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  unavailable: { opacity: 0.38 },
  badge: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  rowPressable: { flex: 1, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', paddingLeft: 16, gap: 12 },
  rowText: { flex: 1, justifyContent: 'center' },
  tile: { overflow: 'hidden' },
  tileHead: { flexDirection: 'row', alignItems: 'center' },
  tileMenuOverlay: { position: 'absolute' },
  pause: { alignItems: 'center', justifyContent: 'center' },
  scrim: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  check: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
