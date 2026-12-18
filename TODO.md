# Cloudy — TODO

Items are roughly in priority order.

## Backlog

- [ ] Try restore and permanent delete from the trash bin on the real server (listing is verified; restore was only tested in demo mode and unit tests)
- [ ] Try Move to / Copy to between two spaces on the real server (done as COPY + DELETE)
- [ ] Settings screen (from the avatar sheet) — saved preferences that survive a restart: today the view options (grid/list, file colours, size, date) live in memory and reset when the app closes. Also: default sort and filter, default space to open, theme (system/light/dark, wallpaper colours on/off), thumbnails on mobile data, cache size and "Clear downloaded files", default upload folder for "Share to Cloudy", and an About section (version, server, licences)
- [ ] Show which files are downloaded — like the official OpenCloud app, mark files in the list that already have a local copy (the cache in `Paths.cache/files/{fileId}/{etag}`), so they open instantly; distinguish an outdated copy (older etag) and add a way to clear downloaded files
- [ ] Per-folder grid/list preference — currently grid vs list is a session-global setting; consider saving per drive+path
- [ ] Test real OIDC login against a real server — verify refresh_token is returned for offline_access scope
- [ ] Don't overwrite files on upload — send `If-None-Match: *` on PUT so a file created elsewhere mid-upload isn't replaced; verify the server answers 412 and pick a new name on conflict
- [ ] Thumbnails with expired token — cached listings render thumbnails with `currentToken()` before the listing refresh renews it; check if they reload after token refresh, else retry thumbnails once the token is fresh
- [ ] Restore scroll position when going back up a folder (each folder now starts at the top)
- [ ] Silence the dev-only "multiple URI schemes" warning from Expo Router (`cloudy` and `oc`), or move the `oc` scheme into a config plugin
- [ ] Extend tests to `useSearch` / data store and `OpenCloudClient` (needs a fetch mock)

## Web app features to bring over

From the OpenCloud web UI; most useful first.

- [ ] Download to device — save a file to Downloads (Storage Access Framework / MediaStore) instead of only opening or sharing it; folders as a zip via the server's archiver
- [ ] Multi-select — long-press to select, then bulk download, copy, move, favourite and delete; show a selection summary (files, folders, total size)
- [ ] Favourites — star files/folders (`oc:favorite` via `PROPPATCH`) and a Favourites view in the spaces sheet (`REPORT oc:filter-files`)
- [ ] Share links — create, copy and revoke public links for a file or folder (Graph `createLink` / permissions); optional password and expiry
- [ ] Share with people — invite users/groups to a file or folder (Graph `invite`) and see who it is shared with
- [ ] Shared by me — list what I've shared, next to "Shared with me"
- [ ] Details sheet — preview, last modified (with time), owner, size, and for folders the item count ("3 items: 2 files, 1 folder")
- [ ] Sorting, ordering and filtering — sort by name, modified, size or type, ascending/descending, with folders first as an option; remember the choice (per folder or globally, see grid/list); filter the list by kind (folders, documents, images, videos, audio) or by name as you type; the same filters on search results (kind, space, modified date)
- [ ] Folder summary footer — "22 items, 2.2 GB (4 files, 18 folders)" under the listing
- [ ] Project spaces show their own quota in the avatar sheet, like Personal does
- [ ] Activities — per-item timeline ("added X to Accounts") from the Graph activities API
- [ ] Tags — view and edit tags on a file or folder; search by tag
- [ ] New text file — create an empty `.txt`/`.md` from the "New" menu
- [ ] Notifications — show server notifications (e.g. a new share received)
