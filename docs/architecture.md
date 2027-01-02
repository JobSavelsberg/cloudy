# Architecture

## Project layout

```
src/
  app/          screens (Expo Router): login, home (index), browse, search,
                save (share target), trash, settings, viewer (photos, videos, audio)
  components/   app-specific UI: the folder view, file rows/tiles, folder picker,
                move/copy dialog, upload progress bar
  session/      sign-in: OIDC, token storage and refresh, the server address
  files/        file actions, sorting and filtering, selection, search, uploads,
                trash, settings, sharing into the app, edits made in other apps
  offline/      files and folders kept on the phone, and the service that keeps them up to date
  store/        cached spaces, listings and trash (saved on the phone), and
                whether the server can be reached
  api/          the `Client` interface: OpenCloud (Graph + WebDAV) and the demo server
  shared/       small helpers: formatting, paths, storage, network, config
  ui/           small Material 3 component kit and theme (dynamic colours)
modules/        our own native code: file-access (lasting access to picked files), upload-service
                (keeps uploading in the background, with a notification)
plugins/        config plugins that change the generated Android project
```

The folders are layers, listed from top to bottom: each may only import from the ones below it,
and `ui` only from `shared`. `npm run check` enforces this (`eslint.config.js`), along with no
circular imports. If code needs something from a higher layer, move that piece down or pass it
in, rather than loosening the rule. No index (barrel) files.
Unit tests (`*.test.ts`, run with `node --test`) sit next to what they test. Native modules can't
load in Node, so tests get small stand-ins for `react-native` and `expo-file-system`
(`scripts/test-stubs/`). Logic inside a hook is easiest to test as a plain function the hook calls
(see `startSearch` in `src/files/search.ts`).

## Talking to the server

- `GET /graph/v1.0/me/drives`: list spaces; each has a `root.webDavUrl`
- WebDAV on that URL: `PROPFIND` (list), `GET` (download, `?preview=1` for thumbnails),
  `PUT` (upload; `If-None-Match: *` so it never overwrites, or `If-Match` on the opened version
  to send back an edit made in another app), `MKCOL`, `MOVE`, `COPY`, `DELETE`. The server refuses `MOVE` between
  spaces, so that is a `COPY` and a `DELETE`.
- `REPORT /dav/spaces` with `oc:search-files`: search across all spaces
- `/dav/spaces/trash-bin/{id}`: `PROPFIND` lists the trash bin, `MOVE` restores,
  `DELETE` purges

Files over 4 MB are uploaded in parts with tus, so they can go on where they stopped; smaller
ones in a single `PUT`. The server doesn't protect parts against getting mixed up, so every
upload in parts has the checksum of the whole file (see `src/api/tus.ts`).
