import { useCallback, useState } from 'react';

import { useScrollRestore } from './useScrollRestore';
import { enterFolder, goUp, jumpTo, type PathStack } from '@/files/pathStack';

/**
 * Which folder is on screen. Going into a folder stays on the same screen, so this keeps its own
 * history, with the scroll position of each folder. `perRow` and `screenHeight`: see useScrollRestore.
 */
export function useFolderNavigation(initialPath: string, screenHeight: number, perRow: number) {
  const [stack, setStack] = useState<PathStack>([initialPath]);
  const path = stack[stack.length - 1];
  const { leave, restore, listProps } = useScrollRestore(path, screenHeight, perRow);

  const enter = useCallback(
    (target: string) => {
      leave(target);
      setStack((s) => enterFolder(s, target));
    },
    [leave],
  );
  const up = () => {
    restore(stack[stack.length - 2]);
    setStack(goUp);
  };
  /** To a folder above this one, from the breadcrumbs. */
  const jump = (target: string) => {
    restore(target);
    setStack((s) => jumpTo(s, target));
  };
  /** To a folder anywhere, e.g. from a search result, with no way back to where it came from. */
  const startAt = (target: string) => setStack([target]);

  return { path, isRoot: path === '/', canGoUp: stack.length > 1, enter, up, jump, startAt, listProps };
}
