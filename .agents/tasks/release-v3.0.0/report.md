# Release v3.0.0 report

Checked 2026-12-01 08:27–08:37 UTC. All monitoring was read-only. No re-runs, retags, tag deletions or force-pushes.

## Ref check (git ls-remote origin, before watching)
- `refs/heads/feat/price-tracker-app` = `6dfb195d032cb0a46c40f54893dda7ef28fd0b76` ✔
- `refs/tags/v3.0.0` = tag object `3edd736333b78b0aa0de17f4a6279874d4e83a18`, peels (`^{}`) to `6dfb195d032cb0a46c40f54893dda7ef28fd0b76` ✔
- Worktree `.worktrees/release-v3` did not exist, so there was nothing to remove. The main checkout is still on `main` at dce4573.

## Old tip and rollback (from push-log.md)
- Old tip of feat/price-tracker-app: `ac79d884b7c103f2eb6afaa89e094db96ec0732e`
- Rollback is a non-fast-forward push and **needs the user's explicit approval**:
  ```
  git -C /Users/anuwat.t/_private/trader-tacking push --force-with-lease=feat/price-tracker-app:6dfb195d032cb0a46c40f54893dda7ef28fd0b76 origin ac79d884b7c103f2eb6afaa89e094db96ec0732e:refs/heads/feat/price-tracker-app
  ```
  Rolling back would not remove tag v3.0.0, release v3.0.0, pre-release build-128 or the gh-pages deploy. Each of those would need its own decision.

## Push results
- Branch push at 2026-12-01T08:26:03Z: `ac79d88..6dfb195` fast-forward, not forced.
- Tag push at 2026-12-01T08:26:13Z: `* [new tag] v3.0.0 -> v3.0.0`.

## CI runs (workflow "Build apps")

### Run 46606899632: push to feat/price-tracker-app, result **success**
https://github.com/guitar-dev-io/trader-tacking/actions/runs/46606899632

| job | result |
|---|---|
| test | success |
| mac | success |
| android | success (signed with debug key, see below) |
| windows | success |
| site | skipped (expected on branch push) |
| release | success |

The run created **pre-release build-128**, "Test build #128 (v3.0.0, feat/price-tracker-app)", on target 6dfb195:
https://github.com/guitar-dev-io/trader-tacking/releases/tag/build-128

Assets (bytes):
- Price-Tracker-3.0.0-win-x64.zip 133522066
- Price-Tracker-android-3.0.0.apk 4080552
- Price-Tracker-mac-arm64.zip 109894751
- Price-Tracker-mac-x64.zip 118058038
- Price-Tracker-portable-3.0.0.exe 94896341
- Price-Tracker-Setup-3.0.0.exe 103486285

### Run 46606923404: push of tag v3.0.0, result **success**
https://github.com/guitar-dev-io/trader-tacking/actions/runs/46606923404

| job | result |
|---|---|
| test | success |
| site | success |
| android | success (signed with debug key, see below) |
| mac | success |
| windows | success |
| release | success |

- The site job pushed to gh-pages: commit `eb73e940f0dff2a38cf30461fe565488a177a62d` "site: 6dfb195" at 2026-12-01T08:31:03Z.
- The run also created **release "Price Tracker v3.0.0"**, marked Latest and not a pre-release:
  https://github.com/guitar-dev-io/trader-tacking/releases/tag/v3.0.0
  Its `targetCommitish` field says `main`, but the release is attached to the existing tag v3.0.0, which points to 6dfb195. The field is metadata only and the release contents come from 6dfb195.

  Assets (bytes):
  - Price-Tracker-3.0.0-win-x64.zip 133522066
  - Price-Tracker-android-3.0.0.apk 4080552
  - Price-Tracker-mac-arm64.zip 109894751
  - Price-Tracker-mac-x64.zip 118058038
  - Price-Tracker-portable-3.0.0.exe 94896342
  - Price-Tracker-Setup-3.0.0.exe 103486214

### Earlier run at the same SHA (context only)
Run 46605733267 was the push to feat/v3-fixes at 08:18Z. It failed only in android > Gradle assembleRelease:
```
FAILURE: Build failed with an exception.
   > Could not find com.google.errorprone:error_prone_annotations:2.3.1.
BUILD FAILED in 10s
```
The same commit's android job passed in both release runs above. This points to a temporary Maven fetch error, not a code problem. Nothing was re-run.

## Needs the user's action
1. **Android signing secret:** both android jobs reported: "Cannot open the keystore with ANDROID_KEYSTORE_PASSWORD (keytool error: keystore password was incorrect). Building with the debug key instead." So `Price-Tracker-android-3.0.0.apk` in v3.0.0 and build-128 is **signed with the debug key**. It cannot install as an update over an APK signed with the release key. To fix it, correct the `ANDROID_KEYSTORE_PASSWORD` repository secret. Rebuilding or re-publishing the APK after that is your call.
2. Optional, non-blocking: GitHub warns that the Node.js 20 actions (checkout/setup-node/upload-artifact/download-artifact/cache @v4) and setup-java@v4 are deprecated.
3. Rollback (above) only if you want it. It is a force push and needs explicit approval.
