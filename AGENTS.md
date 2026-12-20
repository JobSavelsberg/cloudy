# Cloudy: notes for coding agents

Unofficial Android client for OpenCloud. See README.md for features and layout.

- Screens live in `src/app/`, generic UI in `src/ui/`. The rest is in layers, lowest first:
  `shared` → `api` → `store` → `offline` → `files` → `session` → `components` → `app`. A
  layer only imports from lower ones, `ui` only from `shared`, and nothing imports in a circle;
  lint enforces both (`eslint.config.js`). If code needs something from a higher layer, move
  that piece down or pass it in, rather than loosening the rule. No index/barrel files.
- All server access goes through the `Client` interface (`src/api/types.ts`). Keep
  `DemoClient` in sync when adding methods, so `demo` sign-in keeps working.
- Colours come from `useColors()` (`src/ui/theme.ts`). On Android these are
  `PlatformColor`s, so never do string/alpha maths on them.
- The React Compiler and its lint rules are on: no setState directly in effects, no
  ref reads/writes during render.
- `npx expo install` needs api.expo.dev; offline, use `EXPO_OFFLINE=1 npx expo install`.
- Run `npm run check` before calling anything done.

## Workflow

- Planned work lives in GitHub issues, labelled `feat`, `fix` or `chore` like the commit types,
  plus `priority: high|medium|low` and an `area: …` label. Work on the current milestone first,
  then highest priority. Give new issues a type, a priority and an area. There is no TODO file.
- Work on a branch and open a pull request; don't push to `main`. Branch names: `feat/…`,
  `fix/…`, `chore/…`.
- Commits and PR titles use Conventional Commits with three types: `feat:` (user-facing
  feature or improvement), `fix:` (bug fix), `chore:` (tests, CI, docs, refactors, release
  bumps). Example: `feat: favourites on the home screen`.
- PRs are squash-merged, so the PR title becomes the commit on `main`. Put `Fixes #n` in the
  PR body, and give the PR the label matching its type: release notes are grouped by label.
- Found something to do later? Open an issue instead of leaving a TODO comment.

This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## OpenCloud search API

Search uses a WebDAV `REPORT` to `{server}/dav/spaces` (global, all spaces at once):

```
REPORT /dav/spaces   Content-Type: application/xml
<oc:search-files xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
  <d:prop>...</d:prop>
  <oc:search>
    <oc:pattern>(name:"*query*" OR content:"query")</oc:pattern>
    <oc:limit>50</oc:limit>
  </oc:search>
</oc:search-files>
```

Response is 207 Multi-Status with the same structure as a PROPFIND listing. Each `d:href` is
`/dav/spaces/{driveId}/path/to/file` — the driveId segment matches `Drive.id` from the Graph API.
Full-text search (content:) works because the server runs Apache Tika for extraction.
See `src/api/webdav.ts` (`searchBody`, `parseSearchResults`) and `src/api/types.ts` (`SearchResult`).

## React Compiler setState rule

`setState` calls inside `useEffect` bodies are flagged by the lint rule `react-hooks/set-state-in-effect`.
Only call setState inside async callbacks (setTimeout, Promise.then) — never synchronously in the
effect body itself. If you need to "reset" state when a dependency changes, derive it in render from
the dependency value directly instead of resetting via setState.

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
