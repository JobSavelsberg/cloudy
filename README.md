<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg" />
  <img src="docs/images/logo-light.svg" width="120" alt="Cloudy logo" />
</picture>

# Cloudy

[![CI](https://github.com/JobSavelsberg/cloudy/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/JobSavelsberg/cloudy/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/JobSavelsberg/cloudy)](https://github.com/JobSavelsberg/cloudy/releases/latest)
[![License: MIT](https://img.shields.io/github/license/JobSavelsberg/cloudy)](LICENSE)
![Android 7.0+](https://img.shields.io/badge/Android-7.0%2B-3DDC84?logo=android&logoColor=white)

A modern Android client for [OpenCloud](https://opencloud.eu), built with Material You.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots-dark.png" />
  <img src="docs/images/screenshots-light.png" alt="Folder list, photo grid, file details and spaces menu" />
</picture>

> Unofficial. Not affiliated with OpenCloud GmbH.

## Features

- Opens straight into your Personal space; switch to project Spaces or "Shared with me"
  from the avatar menu
- Thumbnails for images and PDFs, list or grid view, breadcrumbs to jump up
- Sort by name, date or size and filter by type
- Search the current folder, or everything at once, including text inside documents
- Tap a file to open it in any app on your phone; edits saved there go back to the server. Share it or
  download a copy from the ⋮ menu
- **Keep on this phone**: files or whole folders open without internet, marked with an arrow in a circle, and stay up to date
- Without a connection, browse the folders you visited before and open what you keep on the phone
- Upload files, create folders, rename, move or copy (also between spaces), delete
- Trash bin: restore deleted files or delete them for good
- **Share to Cloudy** from any app (photos, files, even links and text) and pick the folder
- Follows your wallpaper colours on Android 12+; light or dark like your phone, or pick one

Not yet: public links, favourites. See the [issues](../../issues) for what's
planned.

## Install

**Recommended: [Obtainium](https://obtainium.imranr.dev).** It installs straight from this
repo's GitHub releases and tells you when there's an update. In Obtainium, tap *Add App*
and paste `https://github.com/JobSavelsberg/cloudy`.

**Or by hand:** download `cloudy-vX.Y.Z.apk` from [Releases](../../releases) on your phone
and open it. Android asks once to allow installing apps from your browser.

Newer releases install over older ones and keep you signed in. A development build
(`npx expo run:android`) is signed with a different key, so uninstall it first.

Sign in with the address you use for OpenCloud in the browser (e.g. `cloud.example.com`).
Type `demo` instead to look around with fake data.

### How sign-in works

Cloudy uses the OIDC client that OpenCloud's built-in identity provider already registers
for the official Android app (`OpenCloudAndroid`, redirect `oc://android.opencloud.eu`),
so **no server changes are needed**.

- If the official OpenCloud app is installed too, Android asks which app should finish the
  login. Pick Cloudy (or uninstall the official app).
- With an **external IdP** (Keycloak, Authentik, …), add a public client with PKCE for
  that redirect URI, or register your own and change `src/shared/config.ts` (and `scheme`
  in `app.json` if the redirect scheme changes).

## Contributing

Bug reports and ideas are welcome in the [issues](../../issues). To work on the code, see
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT
