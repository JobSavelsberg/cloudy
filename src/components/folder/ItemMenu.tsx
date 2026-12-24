import { StyleSheet, View } from 'react-native';

import { fileIcon, formatDateTime, formatSize } from '@/shared/format';
import { parentPath } from '@/shared/paths';
import type { OfflineState } from '@/offline/offline';
import type { Drive, Entry } from '@/api/types';
import { pickedFolderName } from '@/files/actions';
import { usePrefs } from '@/files/prefs';
import { Sheet, SheetDivider, SheetHeader, SheetItem, SheetToggle } from '@/ui/Sheet';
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
  /** Whether it is kept on the phone, and why. */
  offline?: OfflineState;
  onClose: () => void;
  onAction: (action: ItemAction, entry: Entry) => void;
}) {
  const colors = useColors();
  const { saveFolder } = usePrefs();
  const handleAction = (action: ItemAction) => () => {
    if (!entry) return;
    onClose();
    onAction(action, entry);
  };
  return (
    <Sheet visible={!!entry} onClose={onClose}>
      {entry ? (
        <>
          <SheetHeader
            leading={<Icon name={fileIcon(entry.name, entry.mime, entry.isDir)} color={colors.onSurfaceVariant} />}
            title={entry.name}
          />
          <Details
            rows={[
              ['Modified', formatDateTime(entry.modified)],
              [
                'Size',
                entry.isDir || entry.size < 1000
                  ? entry.size
                    ? formatSize(entry.size)
                    : ''
                  : `${formatSize(entry.size)} (${entry.size.toLocaleString('en')} bytes)`,
              ],
              ['Location', [drive.name, ...parentPath(entry.path).split('/').filter(Boolean)].join(' › ')],
            ]}
          />
          <SheetItem
            icon={entry.isDir ? 'folder-open-outline' : 'open-in-new'}
            label="Open"
            onPress={handleAction('open')}
          />
          {!entry.isDir ? (
            <SheetItem icon="share-variant-outline" label="Share file" onPress={handleAction('share')} />
          ) : null}
          {/* Two ways to have a file on the phone, kept apart so they aren't mixed up:
              a one-off copy for other apps, or one kept inside Cloudy and up to date */}
          {!entry.isDir ? (
            <SheetItem
              icon="download-outline"
              label="Download a copy"
              description={`To ${saveFolder ? pickedFolderName(saveFolder) : 'a folder you pick'} · won't update`}
              onPress={handleAction('save')}
            />
          ) : null}
          <SheetDivider />
          <SheetToggle
            icon="download-circle-outline"
            label="Keep on this phone"
            description={
              offline?.keptByFolder && !offline.isKeptDirectly
                ? `Kept with the folder “${offline.keptByFolder}”`
                : entry.isDir
                  ? 'Everything in it opens without internet · stays up to date'
                  : 'Opens without internet · stays up to date'
            }
            value={!!offline?.isKept}
            onPress={handleAction('offline')}
          />
          <SheetDivider />
          <SheetItem icon="pencil-outline" label="Rename" onPress={handleAction('rename')} />
          <SheetItem icon="folder-move-outline" label="Move to" onPress={handleAction('move')} />
          <SheetItem icon="content-copy" label="Copy to" onPress={handleAction('copy')} />
          <SheetItem icon="delete-outline" label="Delete" color={colors.error} onPress={handleAction('delete')} />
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
  details: {
    paddingHorizontal: 24,
    paddingBottom: 12,
    marginBottom: 4,
    gap: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: 'row', gap: 16 },
  label: { width: 112 },
});
