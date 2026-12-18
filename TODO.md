# Cloudy — TODO

Items are roughly in priority order.

## Backlog

- [ ] Redesign app icon — more minimal, no colour; inspiration: OpenCloud's geometric isometric logo but shaped as an actual cloud
- [ ] UI compactness pass — tighten row heights, spacing, and typography to feel more like Google Drive; needs screenshot comparison to iterate
- [ ] Test real OIDC login against a real server — verify refresh_token is returned for offline_access scope
- [ ] Test downloads (File.createDownloadTask) and opening files on a real device
- [ ] Test uploads — PUT with content:// URI fallback to cache copy
- [ ] Thumbnails with expired token (check if they reload after token refresh)
- [ ] Check whether /graph/v1.0/me/drives lists the virtual "Shares" drive on the real server
- [ ] If official OpenCloud app is installed, Android shows oc:// chooser on login — document workaround in README
