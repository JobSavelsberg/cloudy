// Lets `node --test` load the app's TypeScript sources, which import without an extension and
// use the `@/` alias for `src/` (see tsconfig.json).
import { registerHooks } from 'node:module';

const src = new URL('../src/', import.meta.url).href;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('@/')) specifier = src + specifier.slice(2);
    if ((specifier.startsWith('.') || specifier.startsWith(src)) && !/\.[cm]?[jt]sx?$/.test(specifier)) {
      try {
        return next(`${specifier}.ts`, context);
      } catch {}
    }
    return next(specifier, context);
  },
});
