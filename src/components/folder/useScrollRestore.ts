import { useCallback, useRef, useState } from 'react';
import type { FlatList, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

import type { Entry } from '@/lib/types';

/**
 * Where each folder up the stack was scrolled to, so going back up returns to the same spot.
 * Call `leave` before opening a folder and `restore` before going back to one; spread `listProps`
 * on the folder's FlatList. `perRow`: items per row (grid columns); `screenHeight` sizes the first draw.
 */
export function useScrollRestore(path: string, screenHeight: number, perRow: number) {
  // The live position is a ref (it changes every frame); it's copied into state when leaving a folder.
  const scrollY = useRef(0);
  // Set when going back up; cleared once the list has actually scrolled there (rows are drawn in batches)
  const restoreTo = useRef(0);
  const list = useRef<FlatList<Entry>>(null);
  const [offsets, setOffsets] = useState<Record<string, number>>({});

  /** Remembers this folder's position before opening `target`, which starts at the top. */
  const leave = useCallback(
    (target: string) => {
      setOffsets((o) => {
        const { [target]: _, ...rest } = o;
        return { ...rest, [path]: scrollY.current };
      });
      scrollY.current = 0;
      restoreTo.current = 0;
    },
    [path],
  );

  /** Going back to `target`: its list scrolls to where it was once it is drawn. */
  const restore = (target: string) => {
    scrollY.current = restoreTo.current = offsets[target] ?? 0;
  };

  const saved = offsets[path];
  const listProps = {
    ref: list,
    // Going back: draw enough rows up front to reach the saved spot (rows are at least 48dp)
    initialNumToRender: saved ? Math.ceil((saved + screenHeight) / 48) * perRow : undefined,
    onContentSizeChange: () => {
      // Retried as each batch of rows arrives, until the scroll reaches the spot
      if (restoreTo.current) list.current?.scrollToOffset({ offset: restoreTo.current, animated: false });
    },
    onScrollBeginDrag: () => {
      restoreTo.current = 0; // the user took over
    },
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollY.current = e.nativeEvent.contentOffset.y;
      if (Math.abs(scrollY.current - restoreTo.current) < 2) restoreTo.current = 0;
    },
    scrollEventThrottle: 100,
  };

  return { leave, restore, listProps };
}
