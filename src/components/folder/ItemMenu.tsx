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
              ['Size', sizeDetails(entry)],
              ['Location', [drive.name, ...parentPath(entry.path).split('/').filter(Boolean)].join(' › ')],
            ]}
          />
          <SheetItem
            icon={entry.isDir ? 'folder-open-outline' : 'open-in-new'}
            label="Open"
            onPress={handleAction('open')}
          />
          {entry.isDir ? null : (
            <>
              <SheetItem icon="share-variant-outline" label="Share file" onPress={handleAction('share')} />
              {/* Two ways to have a file on the phone, kept apart so they aren't mixed up:
              a one-off copy for other apps, or one kept inside Cloudy and up to date */}
              <SheetItem
                icon="download-outline"
                label="Download a copy"
                description={`To ${saveFolder ? pickedFolderName(saveFolder) : 'a folder you pick'} · won't update`}
                onPress={handleAction('save')}
              />
            </>
          )}
          <SheetDivider />
          <SheetToggle
            icon="download-circle-outline"
            label="Keep on this phone"
            description={offlineDescription(entry, offline)}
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

/** "2.5 MB (2,501,337 bytes)"; only the short form for folders and small files, nothing if unknown. */
function sizeDetails({ size, isDir }: Entry): string {
  if (!size) return '';
  const short = formatSize(size);
  return isDir || size < 1000 ? short : `${short} (${size.toLocaleString('en')} bytes)`;
}

function offlineDescription(entry: Entry, offline: OfflineState | undefined): string {
  if (offline?.keptByFolder && !offline.isKeptDirectly) return `Kept with the folder “${offline.keptByFolder}”`;
  const what = entry.isDir ? 'Everything in it opens' : 'Opens';
  return `${what} without internet · stays up to date`;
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
