import { useState } from 'react';

import { pickFiles } from '@/files/actions';
import { newNameValidator } from '@/files/names';
import { useUploads } from '@/files/uploads';
import { useClient } from '@/session/auth';
import { joinPath } from '@/shared/paths';
import { notifyChanged } from '@/store/data';
import type { Drive, Entry } from '@/api/types';
import { Fab } from '@/ui/buttons';
import { PromptDialog } from '@/ui/PromptDialog';
import { Sheet, SheetItem } from '@/ui/Sheet';

/** The New button: uploads files to this folder, or makes a folder in it. */
export function AddButton({ drive, path, entries }: { drive: Drive; path: string; entries: Entry[] | undefined }) {
  const client = useClient();
  const uploads = useUploads();
  const [menuOpen, setMenuOpen] = useState(false);
  const [naming, setNaming] = useState(false);

  const upload = async () => {
    setMenuOpen(false);
    uploads.enqueue(client, drive, path, await pickFiles());
  };
  const createFolder = async (name: string) => {
    await client.mkdir(drive, joinPath(path, name));
    setNaming(false);
    notifyChanged(client, drive, path);
  };

  return (
    <>
      <Fab icon="plus" label="New" onPress={() => setMenuOpen(true)} />
      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)}>
        <SheetItem icon="upload-outline" label="Upload files" onPress={upload} />
        <SheetItem
          icon="folder-plus-outline"
          label="New folder"
          onPress={() => {
            setMenuOpen(false);
            setNaming(true);
          }}
        />
      </Sheet>
      <PromptDialog
        visible={naming}
        title="New folder"
        confirmLabel="Create"
        validate={newNameValidator(entries)}
        onCancel={() => setNaming(false)}
        onConfirm={createFolder}
      />
    </>
  );
}
