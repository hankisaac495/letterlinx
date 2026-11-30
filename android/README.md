# LetterLinx for Android

The Google Play app is a Trusted Web Activity: a small Android wrapper that opens https://www.letterlinx.com/
full screen in Chrome, without the address bar. The game itself is the website, so **updating the site updates
the app**; a new Android build is only needed to change the app's name, icon, colours, package settings, or the
Android version it targets.

- Package name: `com.letterlinx.app` (permanent)
- Made with [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap) from `twa-manifest.json`
- Targets Android 16 (API 36), runs on Android 7 and later (API 24, the minimum for Play's automatic protection)

## Signing keys (never in Git)

- **Upload key**: `letterlinx-upload.keystore`, alias `upload`, with its password in `letterlinx-upload-key.txt`.
  Keep both in a password manager or another safe place, never in this repository. If it's lost, Google can
  reset it (Play Console → Test and release → App integrity), so it isn't a disaster, but it takes a few days.
- **App signing key**: held by Google (Play App Signing). Its SHA-256 fingerprint is in Play Console →
  Test and release → App integrity → App signing.

Both fingerprints must be in `/.well-known/assetlinks.json` on the website. That file is what lets the app open
without an address bar; if a fingerprint is missing, the app still works but shows a browser bar at the top.

## Building a new version

Needs a JDK (17 or later) and the Android SDK (`platforms;android-36`, `build-tools;36.0.0`).

1. Raise `versionCode` (by 1) and `versionName` in `app/build.gradle` (and the same in `twa-manifest.json`).
2. Build: `./gradlew bundleRelease assembleRelease` (set `sdk.dir` in `local.properties` first).
3. Sign the bundle for Play:
   `jarsigner -keystore letterlinx-upload.keystore -sigalg SHA256withRSA -digestalg SHA-256 app/build/outputs/bundle/release/app-release.aab upload`
4. Optional APK for installing on a phone directly:
   `zipalign -f -p 4 app-release-unsigned.apk aligned.apk` then
   `apksigner sign --ks letterlinx-upload.keystore --ks-key-alias upload --out letterlinx.apk aligned.apk`
5. Upload the `.aab` in Play Console.

Notes: the project uses Google's mirror of Maven Central first (`build.gradle`), because Maven Central itself was
unreliable from the build machine. If you regenerate the project with `bubblewrap update`, it rewrites the Gradle
files: put `targetSdkVersion 36` and the mirror back afterwards.
