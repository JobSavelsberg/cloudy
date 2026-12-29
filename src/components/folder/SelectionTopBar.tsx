import { useState } from 'react';

import type { useSelection } from './useSelection';
import { selectionSummary } from '@/files/selection';
import { AppBar } from '@/ui/AppBar';
import { IconButton } from '@/ui/buttons';
import { Sheet, SheetItem } from '@/ui/Sheet';
import { useColors } from '@/ui/theme';

/** The app bar while items are selected: what is selected, and Select all / inverse behind ⋮. */
export function SelectionTopBar({ selection }: { selection: ReturnType<typeof useSelection> }) {
  const colors = useColors();
  const [menuOpen, setMenuOpen] = useState(false);
  const pick = (select: () => void) => () => {
    select();
    setMenuOpen(false);
  };
  return (
    <>
      <AppBar
        title={`${selection.selected.length} selected`}
        subtitle={selectionSummary(selection.selected)}
        onBack={selection.clear}
        backIcon="close"
        actions={
          <IconButton
            icon="dots-vertical"
            label="More selection options"
            onPress={() => setMenuOpen(true)}
            color={colors.onSurface}
          />
        }
      />
      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)}>
        <SheetItem icon="select-all" label="Select all" onPress={pick(selection.selectAll)} />
        <SheetItem icon="select-inverse" label="Select inverse" onPress={pick(selection.selectInverse)} />
      </Sheet>
    </>
  );
}
