/** The folders opened one after the other, the current one last. Never empty. */
export type PathStack = readonly string[];

export const enterFolder = (stack: PathStack, path: string): PathStack => [...stack, path];

/** Back to the folder this one was opened from; the first one stays. */
export const goUp = (stack: PathStack): PathStack => (stack.length > 1 ? stack.slice(0, -1) : stack);

/** To a folder higher up: back to it if it was opened on the way here, otherwise a fresh start there. */
export function jumpTo(stack: PathStack, path: string): PathStack {
  const i = stack.indexOf(path);
  return i >= 0 ? stack.slice(0, i + 1) : [path];
}
