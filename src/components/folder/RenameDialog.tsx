import { newNameValidator } from '@/files/names';
import { useClient } from '@/session/auth';
import { parentPath } from '@/shared/paths';
import { notifyChanged } from '@/store/data';
import type { Drive, Entry } from '@/api/types';
import { PromptDialog } from '@/ui/PromptDialog';

/** Renames `entry`, one of `entries`; closed while there is none. */
export function RenameDialog({
  drive,
  entry,
  entries,
  onClose,
}: {
  drive: Drive;
  entry: Entry | null;
  entries: Entry[] | undefined;
  onClose: () => void;
}) {
  const client = useClient();
  const rename = async (name: string) => {
    if (!entry) return;
    if (name !== entry.name) await client.rename(drive, entry, name);
    onClose();
    notifyChanged(client, drive, parentPath(entry.path));
  };
  return (
    <PromptDialog
      visible={!!entry}
      title="Rename"
      initialValue={entry?.name ?? ''}
      confirmLabel="Rename"
      validate={newNameValidator(entries, entry?.name)}
      onCancel={onClose}
      onConfirm={rename}
    />
  );
}
