<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg" />
  <img src="docs/images/logo-light.svg" width="120" alt="Cloudy logo" />
</picture>

# Cloudy

[![CI](https://github.com/JobSavelsberg/cloudy/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/JobSavelsberg/cloudy/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/JobSavelsberg/cloudy)](https://github.com/JobSavelsberg/cloudy/releases/latest)
[![License: MIT](https://img.shields.io/github/license/JobSavelsberg/cloudy)](LICENSE)
![Android 7.0+](https://img.shields.io/badge/Android-7.0%2B-3DDC84?logo=android&logoColor=white)

An Android app for [OpenCloud](https://opencloud.eu): browse, search, open and edit your files,
and keep the ones you need on your phone.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots-dark.png" />
  <img src="docs/images/screenshots-light.png" alt="Folder list, photo grid, file details and spaces menu" />
</picture>

> Unofficial. Not affiliated with OpenCloud GmbH.

## Features

- Open files in any app on your phone. Edits saved there are uploaded when you return to
  Cloudy; if the file changed on the server in the meantime, your version is saved next to it.
- Keep files or folders on the phone to use offline; they are updated when they change. Folders
  you have opened before can also be browsed offline.
- Search the current folder or all spaces, including the text inside documents if the server
  has full-text search.
- Share photos, files, links or text to Cloudy from other apps to upload them.
- Your Personal space, project spaces and "Shared with me".
- List or grid view with thumbnails for photos and PDFs. Sort by name, date or size, and show
  only folders, images, media or documents.
- Upload, create folders, rename, move or copy (also between spaces), delete, and restore from
  the trash bin.
- Share a file to another app, or save a copy on the phone.
- Uses your wallpaper colours on Android 12+, in light or dark mode.

Planned, among others: [an image viewer](https://github.com/JobSavelsberg/cloudy/issues/3),
[Cloudy in Android's file picker](https://github.com/JobSavelsberg/cloudy/issues/7),
[uploads that continue in the background](https://github.com/JobSavelsberg/cloudy/issues/8),
[favourites and recent files](https://github.com/JobSavelsberg/cloudy/issues/4) and
[sharing with people](https://github.com/JobSavelsberg/cloudy/issues/15). See the
[issues](https://github.com/JobSavelsberg/cloudy/issues) for everything.

## Install

With [Obtainium](https://obtainium.imranr.dev), which installs from this repo's releases and
keeps the app up to date: tap *Add App* and paste `https://github.com/JobSavelsberg/cloudy`.

Or download `cloudy-vX.Y.Z.apk` from
[Releases](https://github.com/JobSavelsberg/cloudy/releases) on your phone and open it. Updates
install over the old version and keep you signed in.

Sign in with the address you use for OpenCloud in the browser, such as `cloud.example.com`.

### Sign-in and server setup

Cloudy uses the OIDC client that OpenCloud's built-in identity provider already registers for
the official Android app (`OpenCloudAndroid`, redirect `oc://android.opencloud.eu`), so no
server changes are needed.

- If the official OpenCloud app is installed too, Android asks which app should finish the
  login. Pick Cloudy.
- With an external identity provider (Keycloak, Authentik, …), add a public client with PKCE
  for that redirect URI, or register your own and change `src/shared/config.ts` (and `scheme`
  in `app.json` if the redirect scheme changes).

## Contributing

Bug reports and ideas are welcome in the [issues](https://github.com/JobSavelsberg/cloudy/issues).
To work on the code, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
