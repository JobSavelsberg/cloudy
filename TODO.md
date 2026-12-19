# Cloudy — TODO

Items are roughly in priority order.

## Backlog

- [ ] Try restore and permanent delete from the trash bin on the real server (listing is verified; restore was only tested in demo mode and unit tests)
- [ ] Try Move to / Copy to between two spaces on the real server (done as COPY + DELETE)
- [ ] Settings screen: more options. Done: the screen (avatar menu), saved file colours/size/date and sort order. Still to add: grid/list (still per session), default space to open, wallpaper colours on/off, thumbnails on mobile data, cache size and "Clear downloaded files", default upload folder for "Share to Cloudy", and an About section (version, server, licences)
- [ ] Per-folder grid/list preference — currently grid vs list is a session-global setting; consider saving per drive+path
- [ ] Check token refresh on a real server — verify refresh_token is returned for offline_access scope
- [ ] Check on a real server that an upload answers 412 when the name was taken meanwhile (uploads send `If-None-Match: *` and then retry under a free name)
- [ ] Thumbnails with expired token — cached listings render thumbnails with `currentToken()` before the listing refresh renews it; check if they reload after token refresh, else retry thumbnails once the token is fresh
- [ ] Restore scroll position when going back up a folder (each folder now starts at the top)
- [ ] Silence the dev-only "multiple URI schemes" warning from Expo Router (`cloudy` and `oc`), or move the `oc` scheme into a config plugin
- [ ] Extend tests to `useSearch` / data store and `OpenCloudClient` (needs a fetch mock)
- [ ] Slightly more compact layout, especially the list view (smaller rows and padding, more items per screen)
- [ ] Coloured folders — pick a colour per folder (OpenCloud has no folder colours, so save them on the device per drive+path, or as a tag so they sync)
- [ ] Move files and folders by dragging them onto a folder (or a breadcrumb), as a quicker way than Move to

## Brainstorm (Dec 2026)

- [ ] Home screen as the start page — Favourites, Recent files, Spaces (Personal, Shared with me, projects) and a link to the storage overview, instead of opening straight into Personal
- [ ] Show up in Android's file picker (a `DocumentsProvider`), so other apps can open and save files in Cloudy directly
- [ ] Uploads keep going when the app is closed (background work), with an upload queue screen to retry failed ones
- [ ] Image viewer in the app — swipe through a folder's photos, pinch to zoom. Images only: PDF, video, audio and text keep going to other apps (no app-within-an-app)
- [ ] Recent files — recently opened (kept on the device) and recently changed (from the server)
- [ ] Storage overview — largest files and folders per space
- [ ] Version history — list and restore older versions of a file (OpenCloud keeps them)
- [ ] App lock with fingerprint or face
- Decided against for now: photo backup (Immich does it), several accounts, document scanner (scanner apps can send to Cloudy through the share sheet)

## Web app features to bring over

From the OpenCloud web UI; most useful first.

- [ ] Save to device, more: folders as a zip via the server's archiver; maybe straight into Download via MediaStore (Android won't let apps pick Download itself, so people pick a folder inside it). Done: "Save to device" for files, into a folder picked once (Settings can change it)
- [ ] Multi-select — long-press to select (checkboxes on every item), with "Select all" and "Select inverse"; then bulk download, copy, move, rename (one item), favourite and delete; show a selection summary (files, folders, total size)
- [ ] Available offline (replaces the "downloaded" badge) — three separate ideas, so the UI stops mixing them:
  - **Tap = open.** Downloads into the cache behind the scenes; no badge, since Android may clear the cache any time. Remove the current checkmark for cached files
  - **Available offline** — menu action on a file or folder. Copies go to app-private storage (not the cache), get a pin badge and are refreshed when the server etag changes
  - **Save to device = export** — a one-off copy out of the app; maybe rename to "Save a copy"
  - **One-way only, server → phone.** Removing a local copy (turning offline off, clearing storage, uninstalling) never touches the server. Never upload automatically: a file edited in another app is uploaded only with `If-Match` on the etag it was downloaded at; on 412, upload as "name (conflict).ext" instead. A file deleted on the server goes to its trash, and the phone copy follows
  - **Browse offline** — save folder listings to disk. Without a connection show visited folders and offline files, grey out the rest, with an "Offline" banner
- [ ] Add to Home screen — pin a folder or file as a launcher shortcut that opens it in Cloudy (Android pinned shortcuts, via the `cloudy://` link)
- [ ] Favourites = bookmarks — star files/folders (`oc:favorite` via `PROPPATCH`, so they match the web UI) and list them on the Home screen (`REPORT oc:filter-files`)
- [ ] Share links — create, copy and revoke public links for a file or folder (Graph `createLink` / permissions); optional password and expiry
- [ ] Share with people — invite users/groups to a file or folder (Graph `invite`) and see who it is shared with
- [ ] Shared by me — list what I've shared, next to "Shared with me"
- [ ] Details sheet — preview, last modified (with time), owner, size, and for folders the item count ("3 items: 2 files, 1 folder")
- [ ] Sort by type, and filters on search results (kind, space, modified date). Done: sort by name/modified/size, reverse, folders first, filter by kind, saved across launches
- [ ] Folder summary footer — "22 items, 2.2 GB (4 files, 18 folders)" under the listing
- [ ] Project spaces show their own quota in the avatar sheet, like Personal does
- [ ] Activities — per-item timeline ("added X to Accounts") from the Graph activities API
- [ ] Tags — view and edit tags on a file or folder; search by tag
- [ ] New text file — create an empty `.txt`/`.md` from the "New" menu
- [ ] Notifications — show server notifications (e.g. a new share received)
