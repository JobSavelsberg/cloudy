# Releasing

In GitHub: **Actions → Release → Run workflow**, and pick `minor` (or `patch`, `major`). Or
from a terminal: `gh workflow run release.yml -f bump=minor`. It takes the last `v*` tag, bumps
it, makes sure the UI tests passed for that commit (reusing the run after the merge to main, or
running them), builds and signs the APK, and creates a **draft** release with the APK and
notes grouped by PR label. Open the draft (linked on the run's summary page), check the notes
and click **Publish release**: that creates the tag. (The workflow can't create the tag itself:
GitHub doesn't let the Actions token create tags that bring in workflow file changes.)

The version only goes into the build (`versionCode` is derived from it: 0.4.0 → 400), so the
version in `app.json` stays `0.0.0` and there are no version-bump commits.

Without signing secrets the APK is signed with a throwaway debug key, so a new build
won't install over an older one. To sign with your own key, create one once:

```sh
keytool -genkeypair -v -keystore release.jks -alias cloudy -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 release.jks   # paste as the KEYSTORE_BASE64 secret
```

and add the repository secrets `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`
and `KEY_PASSWORD`. Keep `release.jks` safe and out of git. Only the job that signs the APK gets
them, on a machine where no npm package or Gradle plugin has run.
