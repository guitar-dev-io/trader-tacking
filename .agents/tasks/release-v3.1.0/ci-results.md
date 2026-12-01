# CI results for v3.1.0 (commit be26f0a)

Repo: https://github.com/guitar-dev-io/trader-tacking. All three runs are workflow "Build apps", event push, and finished `success`. Nothing was re-run or changed.

| Trigger | Run id | URL |
|---|---|---|
| feat/v3-fixes | 46674783451 | https://github.com/guitar-dev-io/trader-tacking/actions/runs/46674783451 |
| feat/price-tracker-app | 46674791089 | https://github.com/guitar-dev-io/trader-tacking/actions/runs/46674791089 |
| tag v3.1.0 | 46674796249 | https://github.com/guitar-dev-io/trader-tacking/actions/runs/46674796249 |

## Jobs (job id: conclusion)
- feat/v3-fixes: test 142739511052 success; android 142743246360 success; windows 142743246436 success; mac 142743246721 success; site 142743250726 skipped; release 142747843113 success.
- feat/price-tracker-app: test 142739538380 success; windows 142743178318 success; android 142743178332 success; mac 142743178436 success; site 142743182112 skipped; release 142746592222 success.
- v3.1.0 tag: test 142739556910 success; mac 142743097914 success; site 142743097989 success; windows 142743098008 success; android 142743098028 success; release 142751366595 success.

No failed jobs.

## Releases
- Release v3.1.0 (Latest, not pre-release): https://github.com/guitar-dev-io/trader-tacking/releases/tag/v3.1.0
- Pre-release build-132 (feat branch builds, target be26f0a): https://github.com/guitar-dev-io/trader-tacking/releases/tag/build-132
- Pre-release build-133 (feat branch builds, target be26f0a): https://github.com/guitar-dev-io/trader-tacking/releases/tag/build-133
- Assets, identical in all three: Price-Tracker-3.1.0-win-x64.zip, Price-Tracker-android-3.1.0.apk, Price-Tracker-mac-arm64.zip, Price-Tracker-mac-x64.zip, Price-Tracker-portable-3.1.0.exe, Price-Tracker-Setup-3.1.0.exe.
- I did not map build-132 and build-133 to specific branches. Both target be26f0a.

## gh-pages deploy
The `site` job of the tag run (142743097989), step "Publish to gh-pages branch", succeeded. It force-pushes a fresh gh-pages branch from the workflow itself. The site job was skipped on both branch runs. gh-pages now points to f5cde9f4831e93f5484f69b9fb53dc028e790306, commit "site: be26f0a", dated 2026-12-01T15:10:22Z.

## APK signing: debug key, not the release key
All three android jobs fell back to the debug key. This is the same failure as v3.0.0.

Evidence, identical in each android job's "Signing key (optional, from secrets)" step:
```
##[warning]Can't add secret mask for empty string in ##[add-mask] command.
##[warning]Cannot open the keystore with ANDROID_KEYSTORE_PASSWORD (keytool error: java.io.IOException: keystore password was incorrect). Building with the debug key instead — fix the secret to sign with your key.
```
- The step never printed "Using release key".
- The log has no apksigner or jarsigner verification output, so I did not inspect the signature of the APK itself.
- The step's env shows `KS_B64: ***` but `KS_PW:` blank. The empty-string mask warning confirms the password reaching the job was empty.
- This points to ANDROID_KEYSTORE_PASSWORD being empty or unset in the repo secrets, not only wrong. I cannot read secret values to confirm.
- Certainty: high that the debug key was used. This rests on the workflow's own fallback warning and the missing "Using release key" line. The explanation that the secret is empty is likely, not proven.
