/** Lines of the stack to share: the first ones say where it went wrong. */
const STACK_LINES = 15;

/** What someone can share about a crash, for a bug report. */
export function errorReport(error: Error, version: string): string {
  const title = `${error.name}: ${error.message}`;
  const stack = (error.stack ?? '').split('\n');
  // Some engines repeat the message above the stack
  const lines = stack[0]?.includes(error.message) ? stack.slice(1) : stack;
  return [version, title, ...lines.slice(0, STACK_LINES)].join('\n').trim();
}
