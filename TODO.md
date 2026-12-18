# Cloudy — TODO

Items are roughly in priority order.

## Backlog

- [ ] Rethink the home screen — with only a Personal space it is an extra tap on every launch; consider opening Personal directly and moving spaces/shared/account elsewhere
- [ ] Per-folder grid/list preference — currently grid vs list is a session-global setting; consider saving per drive+path
- [ ] Test real OIDC login against a real server — verify refresh_token is returned for offline_access scope
- [ ] Test downloads (File.createDownloadTask) and opening files on a real device
- [ ] Test uploads — PUT with content:// URI fallback to cache copy
- [ ] Don't overwrite files on upload — send `If-None-Match: *` on PUT so a file created elsewhere mid-upload isn't replaced; verify the server answers 412 and pick a new name on conflict
- [ ] Thumbnails with expired token — cached listings render thumbnails with `currentToken()` before the listing refresh renews it; check if they reload after token refresh, else retry thumbnails once the token is fresh
- [ ] Restore scroll position when going back up a folder (each folder now starts at the top)
- [ ] Check whether /graph/v1.0/me/drives lists the virtual "Shares" drive on the real server
- [ ] If official OpenCloud app is installed, Android shows oc:// chooser on login — document workaround in README
- [ ] Extend tests to `useSearch` / data store and `OpenCloudClient` (needs a fetch mock)
