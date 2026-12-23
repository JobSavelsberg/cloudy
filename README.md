<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg" />
  <img src="docs/images/logo-light.svg" width="120" alt="Cloudy logo" />
</picture>

# Cloudy

[![CI](https://github.com/JobSavelsberg/cloudy/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/JobSavelsberg/cloudy/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/JobSavelsberg/cloudy)](https://github.com/JobSavelsberg/cloudy/releases/latest)
[![License: MIT](https://img.shields.io/github/license/JobSavelsberg/cloudy)](LICENSE)
![Android 7.0+](https://img.shields.io/badge/Android-7.0%2B-3DDC84?logo=android&logoColor=white)

**Your [OpenCloud](https://opencloud.eu) files on Android, the way an Android app should feel.**
Browse, search, open, edit and keep your files on your phone, in a Material You app that takes
on your wallpaper's colours.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/screenshots-dark.png" />
  <img src="docs/images/screenshots-light.png" alt="Folder list, photo grid, file details and spaces menu" />
</picture>

> Unofficial. Not affiliated with OpenCloud GmbH.

**Try it in ten seconds:** install it and type `demo` as the server address. You get a pretend
cloud full of files to poke around in, no account needed.

## Why Cloudy

- ✏️ **Edit in any app, and it lands on the server.** Open a document in your favourite editor,
  save, come back: Cloudy sends it to OpenCloud. If someone changed the file meanwhile, you
  get both versions side by side. An edit is never silently lost.
- 🚆 **Works on the train.** Keep files or whole folders on your phone, and they stay up to
  date. Folders you've opened before can still be browsed without a connection.
- 🔎 **Finds the words inside your documents.** Search the folder you're in or all your
  spaces at once, including the text in PDFs and office files when your server has full-text
  search turned on.
- 📥 **Share to Cloudy from any app.** Photos, files, even links and text: pick a folder and
  they're uploaded.
- 🎨 **Feels at home on your phone.** Material You with your wallpaper's colours on
  Android 12+, light or dark.
- 🔓 **Nothing to set up.** It signs in to a standard OpenCloud server with no changes. No ads,
  no tracking, and open source.

## Everything else

- Your Personal space, project spaces and "Shared with me"
- List or grid, with thumbnails for photos and PDFs
- Sort by name, date or size; show only folders, images, media or documents
- Upload, create folders, rename, move or copy (also between spaces), delete
- A trash bin to restore from, or empty for good
- Share a file to another app, or save a copy to your phone

## Coming up

Some of what's planned next:
[an image viewer](https://github.com/JobSavelsberg/cloudy/issues/3),
[Cloudy in Android's file picker](https://github.com/JobSavelsberg/cloudy/issues/7),
[uploads that carry on when the app is closed](https://github.com/JobSavelsberg/cloudy/issues/8),
[favourites and recent files](https://github.com/JobSavelsberg/cloudy/issues/4) and
[sharing with people](https://github.com/JobSavelsberg/cloudy/issues/15).
The [issues](https://github.com/JobSavelsberg/cloudy/issues) have the full list, and ideas are welcome.

## Install

**Recommended: [Obtainium](https://obtainium.imranr.dev).** It installs straight from this
repo's GitHub releases and tells you when there's an update. In Obtainium, tap *Add App* and
paste `https://github.com/JobSavelsberg/cloudy`.

**Or by hand:** download `cloudy-vX.Y.Z.apk` from
[Releases](https://github.com/JobSavelsberg/cloudy/releases) on your phone and open it. Android
asks once to allow installing apps from your browser. Updates install over the old version
and keep you signed in.

Then sign in with the address you use for OpenCloud in the browser, like `cloud.example.com`.

### For server admins: how sign-in works

Cloudy uses the OIDC client that OpenCloud's built-in identity provider already registers for
the official Android app (`OpenCloudAndroid`, redirect `oc://android.opencloud.eu`), so **no
server changes are needed**.

- If the official OpenCloud app is installed too, Android asks which app should finish the
  login. Pick Cloudy (or uninstall the official app).
- With an **external IdP** (Keycloak, Authentik, …), add a public client with PKCE for that
  redirect URI, or register your own and change `src/shared/config.ts` (and `scheme` in
  `app.json` if the redirect scheme changes).

## Contributing

Bug reports and ideas are welcome in the [issues](https://github.com/JobSavelsberg/cloudy/issues).
To work on the code, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)
