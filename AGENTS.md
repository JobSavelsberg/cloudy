# Cloudy: notes for coding agents

Unofficial Android client for OpenCloud, in Expo/React Native. See README.md for features and layout.

## Code

- Screens live in `src/app/` (Expo Router), generic UI in `src/ui/`. The rest is in layers, lowest
  first: `shared` → `api` → `store` → `offline` → `files` → `session` → `components` → `app`. A
  layer only imports from lower ones, `ui` only from `shared`, and nothing imports in a circle;
  lint enforces both (`eslint.config.js`). If code needs something from a higher layer, move that
  piece down or pass it in, rather than loosening the rule. No index/barrel files.
- All server access goes through the `Client` interface (`src/api/types.ts`). Keep `DemoClient`
  in sync when adding methods, so `demo` sign-in keeps working.
- Colours come from `useColors()` (`src/ui/theme.ts`). On Android these are `PlatformColor`s, so
  never do string/alpha maths on them.
- The React Compiler and its lint rules are on: no ref reads/writes during render, and no
  setState directly in an effect body (only in async callbacks). To reset state when a value
  changes, derive it in render instead.
- Search is a WebDAV `REPORT` to `/dav/spaces` across all spaces; see `searchBody` and
  `parseSearchResults` in `src/api/webdav.ts`. Full-text search works because the server runs Tika.
- Run `npm run check` (types, lint, unit tests) before calling anything done.

## Expo

- Expo changes every SDK release: check the docs for the SDK in `package.json`
  (`https://docs.expo.dev/versions/v<major>.0.0/`, index at https://docs.expo.dev/llms.txt)
  rather than going by memory. Prefer Expo modules over third-party libraries.
- Add packages with `npx expo install`, which needs api.expo.dev; offline, use
  `EXPO_OFFLINE=1 npx expo install`.
- `android/` is generated (`npx expo prebuild`) and ignored: configure native behaviour in
  `app.json` and config plugins. A package with native code needs a new dev build.

## Workflow

- Planned work lives in GitHub issues, labelled `feat`, `fix` or `chore` like the commit types,
  plus `priority: high|medium|low` and an `area: …` label. Work on the current milestone first,
  then highest priority. Give new issues a type, a priority and an area. There is no TODO file.
- Work on a branch and open a pull request; don't push to `main`. Branch names: `feat/…`,
  `fix/…`, `chore/…`.
- Commits and PR titles use Conventional Commits with three types: `feat:` (user-facing feature
  or improvement), `fix:` (bug fix), `chore:` (tests, CI, docs, refactors, release bumps).
- PRs are squash-merged, so the PR title becomes the commit on `main`. Put `Fixes #n` in the PR
  body, and give the PR the label matching its type: release notes are grouped by label.
- Found something to do later? Open an issue instead of leaving a TODO comment.
