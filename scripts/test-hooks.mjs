// Lets `node --test` load the app's TypeScript sources, which import without an extension and
// use the `@/` alias for `src/` (see tsconfig.json), and swaps native modules for stand-ins.
import { registerHooks } from 'node:module';

const src = new URL('../src/', import.meta.url).href;

// Native modules can't load in Node: tests get small stand-ins instead (scripts/test-stubs/).
const stubs = {
  'react-native': new URL('./test-stubs/react-native.mjs', import.meta.url).href,
  expo: new URL('./test-stubs/expo.mjs', import.meta.url).href,
  'expo-file-system': new URL('./test-stubs/expo-file-system.mjs', import.meta.url).href,
};

registerHooks({
  resolve(specifier, context, next) {
    if (specifier in stubs) return { url: stubs[specifier], shortCircuit: true };
    if (specifier.startsWith('@/')) specifier = src + specifier.slice(2);
    if ((specifier.startsWith('.') || specifier.startsWith(src)) && !/\.[cm]?[jt]sx?$/.test(specifier)) {
      for (const ending of ['.ts', '/index.ts']) {
        try {
          return next(specifier + ending, context);
        } catch {}
      }
    }
    return next(specifier, context);
  },
});
