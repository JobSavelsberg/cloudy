// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const sonarjs = require('eslint-plugin-sonarjs');

/**
 * Layers, lowest first: each may only import from the layers before it (see AGENTS.md).
 * `ui` is generic UI and only builds on `shared`.
 */
const LAYERS = ['shared', 'api', 'store', 'offline', 'files', 'session', 'components', 'app'];

const zones = [
  ...LAYERS.map((layer, i) => ({
    target: `./src/${layer}`,
    from: LAYERS.slice(i + 1).map((above) => `./src/${above}`),
    message: `"${layer}" may only import from lower layers: ${LAYERS.slice(0, i).join(', ') || 'none'}.`,
  })).filter((zone) => zone.from.length),
  {
    target: './src/ui',
    from: LAYERS.filter((l) => l !== 'shared').map((l) => `./src/${l}`),
    message: '"ui" is generic: it may only import from shared.',
  },
  {
    target: LAYERS.slice(0, LAYERS.indexOf('components')).map((l) => `./src/${l}`),
    from: './src/ui',
    message: 'Logic layers may not import UI.',
  },
];

module.exports = defineConfig([
  expoConfig,
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'import/no-restricted-paths': ['error', { zones }],
      'import/no-cycle': ['error', { ignoreExternal: true }],
    },
  },
  {
    // SonarSource's rules for readability and likely bugs, such as a cognitive complexity of at most 15.
    // What was there before is listed in eslint-suppressions.json; see CONTRIBUTING.md.
    ...sonarjs.configs.recommended,
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: __dirname } },
    rules: {
      ...sonarjs.configs.recommended.rules,
      'sonarjs/prefer-read-only-props': 'off',
      'sonarjs/no-unused-vars': 'off', // typescript-eslint already checks this
      'sonarjs/void-use': 'off', // marks promises left to run on purpose
      // Await a promise, or mark it with `void` if nothing needs to wait for it
      '@typescript-eslint/no-floating-promises': [
        'error',
        { allowForKnownSafeCalls: [{ from: 'package', name: ['test', 'describe'], package: 'node:test' }] },
      ],
    },
  },
  {
    files: ['src/**/*.test.ts'],
    rules: { 'sonarjs/no-clear-text-protocols': 'off' },
  },
  {
    ignores: ['dist/*'],
  },
]);
