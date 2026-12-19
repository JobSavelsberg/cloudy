import { StyleSheet, View } from 'react-native';

import { fileIcon, formatDateTime, formatSize } from '@/lib/format';
import { parentPath } from '@/lib/paths';
import type { Drive, Entry } from '@/lib/types';
import { Sheet, SheetHeader, SheetItem, SheetToggle } from '@/ui/Sheet';
import { Icon, Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';

export type ItemAction = 'open' | 'share' | 'save' | 'offline' | 'rename' | 'move' | 'copy' | 'delete';

/** The ⋮ menu of one file or folder: its details, then what can be done with it. The menu closes before `onAction` runs. */
export function ItemMenu({
  entry,
  drive,
  offline,
  onClose,
  onAction,
}: {
  entry: Entry | null;
  drive: Drive;
  /** Whether the file is kept on the phone. */
  offline: boolean;
  onClose: () => void;
  onAction: (action: ItemAction, entry: Entry) => void;
}) {
  const colors = useColors();
  const act = (action: ItemAction) => () => {
    if (!entry) return;
    onClose();
    onAction(action, entry);
  };
  return (
    <Sheet visible={!!entry} onClose={onClose}>
      {entry ? (
        <>
          <SheetHeader leading={<Icon name={fileIcon(entry.name, entry.mime, entry.isDir)} color={colors.onSurfaceVariant} />} title={entry.name} />
          <Details
            rows={[
              ['Modified', formatDateTime(entry.modified)],
              ['Size', entry.isDir || entry.size < 1000 ? (entry.size ? formatSize(entry.size) : '') : `${formatSize(entry.size)} (${entry.size.toLocaleString('en')} bytes)`],
              ['Location', [drive.name, ...parentPath(entry.path).split('/').filter(Boolean)].join(' › ')],
            ]}
          />
          <SheetItem icon={entry.isDir ? 'folder-open-outline' : 'open-in-new'} label="Open" onPress={act('open')} />
          {!entry.isDir ? <SheetItem icon="share-variant-outline" label="Share file" onPress={act('share')} /> : null}
          {!entry.isDir ? <SheetItem icon="download-outline" label="Save to device" onPress={act('save')} /> : null}
          {!entry.isDir ? <SheetToggle icon="pin-outline" label="Available offline" value={offline} onPress={act('offline')} /> : null}
          <SheetItem icon="pencil-outline" label="Rename" onPress={act('rename')} />
          <SheetItem icon="folder-move-outline" label="Move to" onPress={act('move')} />
          <SheetItem icon="content-copy" label="Copy to" onPress={act('copy')} />
          <SheetItem icon="delete-outline" label="Delete" color={colors.error} onPress={act('delete')} />
        </>
      ) : null}
    </Sheet>
  );
}

/** Label/value lines under the menu's header; empty values are left out. */
function Details({ rows }: { rows: [string, string][] }) {
  const colors = useColors();
  return (
    <View style={[styles.details, { borderColor: colors.outlineVariant }]}>
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text variant="bodyMedium" color={colors.onSurfaceVariant} style={styles.label}>
              {label}
            </Text>
            <Text variant="bodyMedium" style={{ flex: 1 }}>
              {value}
            </Text>
          </View>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  details: { paddingHorizontal: 24, paddingBottom: 12, marginBottom: 4, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', gap: 16 },
  label: { width: 112 },
});
