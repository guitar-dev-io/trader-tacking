# Merge notes: origin/feat/price-tracker-app into framework-migration (trial integration)

Worktree: `.worktrees/upgrade-from-price-tracker-app`, branch `integration/upgrade-from-price-tracker-app` (base origin/feat/framework-migration f3d6a11).
Commits:
- `531eb24` merge commit (parents f3d6a11, c678cea), no squash
- `88716da` version change to 2.17.0 (PROVISIONAL; 2.17.0 vs 3.0.0 not chosen by the user)
No tests were run in these two commits (steps 3+ do that).

## Conflicts: 9, exactly the report's set, none beyond
| File | Type | Resolution |
|---|---|---|
| about.js | modify/delete | deleted (git rm) |
| main.js | modify/delete | deleted |
| settings.js | modify/delete | deleted |
| setup.js | modify/delete | deleted |
| index.html | content | framework side (`--ours`) |
| site/index.html | content | framework side |
| site/privacy.html | add/add | framework side |
| tests/ui/run.js | content | framework side |
| package.json | content | framework side, then version set to 2.17.0 in the separate commit |

Checks after resolution: `git ls-files -u` empty; no tracked root `*.js` files remain; `git grep` finds no reference to root about/main/settings/setup.js (package.json `main` is `gen/main/main.js`, unrelated). `site/terms.html` identical to origin/feat/framework-migration (0 diff lines). `site/privacy.html` is the framework version.

## About-text comparison (report's uncertainty)
The only index.html change on price-tracker-app since the merge base (171d0749) were two lines in the About section: the "ไม่เก็บข้อมูลของคุณ" bullet and the privacy/terms links paragraph. Both exist verbatim in the Svelte source `src/ui/settings/Settings.svelte` (lines ~457 and ~460, in the about section). `src/ui/setup/Setup.svelte:67` also has "ไม่เก็บข้อมูลของคุณ" plus the links. No content loss, no restore needed. Only difference: the framework side adds an MT5 multi-account bullet and hides the VCG bullet unless `HAS_VCG`.

## Version locations
Source of truth is `package.json` `version`. Set to 2.17.0 (was 2.16.0 on framework side; 2.16.3 on price-tracker-app):
- `package.json` line 4
- `package-lock.json` line 3 (top-level) and line 9 (`packages[""]`)
Derived at build time (no edit needed):
- Android `versionName`: `android/app/build.gradle:11` reads env `VERSION_NAME`, set in `.github/workflows/build.yml:82` from `package.json`. `versionCode` = run_number.
- Electron app version: `app.getVersion()` (`src/main/main.ts` lines 163, 872, 966 About panel, 969 log) reads package.json.
- Renderer: `__APP_VERSION__` from `vite.config.mjs:24` -> `PT.BUILD.version` (`src/main.ts:9`); web build `version.js` sets `window.APP_VERSION` (`vite/app-plugin.mjs:50,64`).
- About text: `Settings.svelte` shows `เวอร์ชัน {ver.app}` (`st-about-ver`) and `Price Tracker v{ver.app}` (`st-ver`); no hardcoded number.
- Update checker `src/app/extras.ts:254` compares the GitHub latest tag with this version.
Tests: no test asserts the app version. `tests/unit/drawings-io.test.js:17` passes `app: '2.16.3'` as an input fixture (not tied to package.json). `tests/ui/run.js:56` mocks `version: 'test'`. `docs/MIGRATION.md` mentions v2.16.0 historically (left alone).

## Surprises
- Merge was clean apart from the 9 expected conflicts. The framework branch's package.json was 2.16.0, below 2.16.3, so without the bump 2.16.3 users would not see an update.
- The merge diff against f3d6a11 is only the 9 resolved files' net effect: all took the framework side, so the tree equals f3d6a11 apart from nothing content-wise (the 4 root .js files were already absent there). Verify with `git diff f3d6a11 531eb24 --stat` (empty expected).
- `build.yml` triggers only on `feat/**` branches and `v*` tags, so pushing `integration/...` would not run it. The `!contains(github.ref_name,'framework')` guard on the site/release jobs (lines 134, 156) is untouched; it stops protecting anything once this code lands on `feat/price-tracker-app` (report decision 5.3 #4).
