<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg" />
  <img src="docs/images/logo-light.svg" width="120" alt="Cloudy logo" />
</picture>

# Cloudy

[![CI](https://github.com/JobSavelsberg/cloudy/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/JobSavelsberg/cloudy/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/JobSavelsberg/cloudy)](https://github.com/JobSavelsberg/cloudy/releases/latest)
[![License: MIT](https://img.shields.io/github/license/JobSavelsberg/cloudy)](LICENSE)
![Android 7.0+](https://img.shields.io/badge/Android-7.0%2B-3DDC84?logo=android&logoColor=white)

An open source [OpenCloud](https://opencloud.eu) client for Android 7.0+: browse, search, open
and edit your files, and keep the ones you need on your phone.

[<img alt="Get it on Obtainium" src="https://raw.githubusercontent.com/ImranR98/Obtainium/main/assets/graphics/badge_obtainium.png" height="54">](https://apps.obtainium.imranr.dev/redirect?r=obtainium://add/https://github.com/JobSavelsberg/cloudy)
[<img alt="Get it on GitHub" src="https://raw.githubusercontent.com/Kunzisoft/Github-badge/main/get-it-on-github.png" height="54">](https://github.com/JobSavelsberg/cloudy/releases/latest)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots-dark.png" />
  <img src="docs/images/screenshots-light.png" alt="Folder list, photo grid, file details and spaces menu" />
</picture>

> Unofficial. Not affiliated with OpenCloud GmbH.

## Features

- **Edit in other apps:** open a file in any app on your phone; your edits are uploaded when you
  return to Cloudy. If the file changed on the server in the meantime, your version is saved
  next to it.
- **Viewer:** swipe through a folder's photos, videos and audio. Videos and audio play without
  downloading them first.
- **Offline:** keep files or whole folders on the phone, updated when they change. Folders you
  have opened before can be browsed without a connection.
- **Search:** in the current folder or across all spaces, including the text inside documents
  if the server has full-text search.
- **Share to Cloudy:** upload photos, files, links or text from any app.
- **Spaces:** your Personal space, project spaces and "Shared with me".
- **Browsing:** list or grid, thumbnails for photos and PDFs, sort by name, date or size, and
  filter by type.
- **File management:** upload, create folders, rename, move or copy (also between spaces),
  delete, and restore from the trash bin.
- **Themes:** your wallpaper colours on Android 12+, light or dark.
- **Open source:** MIT licensed, no ads, no tracking.

Planned, among others: [Cloudy in Android's file picker](https://github.com/JobSavelsberg/cloudy/issues/7),
[uploads that continue in the background](https://github.com/JobSavelsberg/cloudy/issues/8),
[favourites and recent files](https://github.com/JobSavelsberg/cloudy/issues/4),
[creating new documents](https://github.com/JobSavelsberg/cloudy/issues/24) and
[sharing with people](https://github.com/JobSavelsberg/cloudy/issues/15). See the
[issues](https://github.com/JobSavelsberg/cloudy/issues) for everything.

## Server compatibility

Cloudy works with any OpenCloud server: it signs in the same way as the official OpenCloud
Android app. If your server uses a separate login service such as Keycloak or Authentik, that
service needs the official app's client (`OpenCloudAndroid`, redirect
`oc://android.opencloud.eu`). OpenCloud's own Keycloak setup already includes it.

## Verification

Releases are signed with this certificate. To check an APK before installing it, compare its
fingerprint (for example with [AppVerifier](https://github.com/soupslurpr/AppVerifier)):

```
SHA-256: F1:CD:BC:5F:AA:65:71:73:1E:B4:05:20:91:B8:EF:A4:11:67:AE:1E:AF:8D:64:3F:74:17:F4:FE:57:ED:58:7D
```

## Contributing

Bug reports and ideas are welcome in the [issues](https://github.com/JobSavelsberg/cloudy/issues).
To work on the code, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
