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

Or download the APK from [Releases](https://github.com/JobSavelsberg/cloudy/releases); updates install
over it and keep you signed in.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots-dark.png" />
  <img src="docs/images/screenshots-light.png" alt="Folder list, photo grid, file details and spaces menu" />
</picture>

> Unofficial. Not affiliated with OpenCloud GmbH.

## Features

- **Edit in other apps:** open a file in any app on your phone; your edits are uploaded when you
  return to Cloudy. If the file changed on the server in the meantime, your version is saved
  next to it.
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

Planned, among others: [an image viewer](https://github.com/JobSavelsberg/cloudy/issues/3),
[Cloudy in Android's file picker](https://github.com/JobSavelsberg/cloudy/issues/7),
[uploads that continue in the background](https://github.com/JobSavelsberg/cloudy/issues/8),
[favourites and recent files](https://github.com/JobSavelsberg/cloudy/issues/4) and
[sharing with people](https://github.com/JobSavelsberg/cloudy/issues/15). See the
[issues](https://github.com/JobSavelsberg/cloudy/issues) for everything.

## Signing in

Use the address you open OpenCloud at in your browser.

Cloudy signs in the same way as the official OpenCloud Android app, so it works with any
OpenCloud server as it is.

If your server uses a separate login service such as Keycloak or Authentik, that service needs
to know the official app: a public client `OpenCloudAndroid` with the redirect address
`oc://android.opencloud.eu`. OpenCloud's own Keycloak setup already includes it.

## Contributing

Bug reports and ideas are welcome in the [issues](https://github.com/JobSavelsberg/cloudy/issues).
To work on the code, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
