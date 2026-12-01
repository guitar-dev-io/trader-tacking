# Report: upgrade path from price-tracker-app v2.16.3 to the framework-migration code

Branch `integration/upgrade-from-price-tracker-app` in `.worktrees/upgrade-from-price-tracker-app`, based on origin/feat/framework-migration (f3d6a11). Nothing pushed, no other branch touched. Sources: merge-notes.md, test-notes.md, review.md (APPROVED, no blockers), the commit log, and price-tracker-app-migration-report.md. No suite was re-run for this report.

## 1. Commits on the branch (origin/feat/framework-migration..HEAD)
| Commit | What |
|---|---|
| `c678cea`, `9cf79a4`, `0636500`, `098897e` | The 4 price-tracker-app-only commits (v2.16.1 to v2.16.3), brought in by the merge |
| `531eb24` | Merge of origin/feat/price-tracker-app (parents f3d6a11, c678cea), 9 conflicts resolved. No tests run on this commit |
| `88716da` | Provisional version 2.17.0 (package.json, package-lock.json). No tests run on this commit |
| `937b01b` | Refactor: `applySavedSettings` extracted from `loadSettings` into `src/main/settings-migrate.ts`, no behavior change |
| `dede702` | Upgrade tests (a) to (f) plus fixtures |

## 2. The 9 conflicts and how they were resolved
Every conflict took the framework side. `git ls-files -u` is empty, and `git diff f3d6a11 531eb24` is empty (confirmed in review).

| File | Type | Resolution |
|---|---|---|
| about.js | modify/delete | deleted (`git rm`) |
| main.js | modify/delete | deleted |
| settings.js | modify/delete | deleted |
| setup.js | modify/delete | deleted |
| index.html | content | framework side |
| site/index.html | content | framework side |
| site/privacy.html | add/add | framework side |
| tests/ui/run.js | content | framework side |
| package.json | content | framework side, then version set in the separate commit `88716da` |

Checks: no tracked root `*.js` remains; no reference to the deleted root files (package.json `main` is `gen/main/main.js`, unrelated). `site/terms.html` has 0 diff lines against origin/feat/framework-migration.

About text: the two index.html lines changed on price-tracker-app (the "ไม่เก็บข้อมูลของคุณ" bullet and the privacy/terms links) both exist in `src/ui/settings/Settings.svelte` (~457, ~460) and `src/ui/setup/Setup.svelte:67`. Nothing was lost, nothing restored. The framework side adds an MT5 multi-account bullet and hides the VCG bullet unless `HAS_VCG`.

## 3. Version: 2.17.0 is PROVISIONAL (2.17.0 vs 3.0.0 pending)
The user has not chosen the number. The framework branch had 2.16.0, below 2.16.3, so without a bump 2.16.3 users would not see an update.

**Where to change it (edit these):**
- `package.json` line 4 (source of truth)
- `package-lock.json` line 3 (top level) and line 9 (`packages[""]`)

**Places that show the version and need no edit (derived from package.json):**
- Android `versionName`: `android/app/build.gradle:11` reads env `VERSION_NAME`, set in `.github/workflows/build.yml:82` from package.json. `versionCode` = run_number.
- Electron: `app.getVersion()` in `src/main/main.ts` (lines 163, 872, About panel 966, log 969).
- Renderer: `__APP_VERSION__` from `vite.config.mjs:24` to `PT.BUILD.version` (`src/main.ts:9`); web build `version.js` sets `window.APP_VERSION` (`vite/app-plugin.mjs:50,64`).
- About text: `Settings.svelte` shows `เวอร์ชัน {ver.app}` (`st-about-ver`) and `Price Tracker v{ver.app}` (`st-ver`). No hardcoded number.
- Update checker: `src/app/extras.ts:254` compares the GitHub latest tag with this version.

**Tests that mention a version:** no test asserts the app version. `tests/unit/drawings-io.test.js:17` passes `app: '2.16.3'` as an input fixture (not tied to package.json). `tests/ui/run.js:56` mocks `version: 'test'`. `docs/MIGRATION.md` mentions v2.16.0 historically (left alone). The new fixtures under `tests/fixtures/v2.16.3/` describe v2.16.3 data and must stay at that number.

## 4. Tests added: (a) to (f)
Fixtures are in `tests/fixtures/v2.16.3/` (`localStorage.json`, `settings.json`, `journal-BrexCapital-Server-321282c3cf.json`, `backup-schema3.json`, `ea-hello-103.json`, `custom.js`). `custom.js` is the v2.16.3 file copied verbatim from origin/feat/price-tracker-app and is the oracle for (e). The other fixtures were written to match what v2.16.3 code writes, not captured from a real install.

| | What it checks | File | Found a real problem |
|---|---|---|---|
| a | v2.16.3 localStorage (12 indicators, old drawing shapes, alerts, scripts, prefs, source `vcg`) boots in the UI harness. Indicators, drawings (normalized), 6 panes / 22 series, legend; source becomes mt5; the vcg-removed notice shows once and not on the second start; no console error | `tests/ui/upgrade-scenario.js` (8 checks) | no |
| b | v2.16.3 `settings.json`: `accounts[0]` = port 7788, source mt5, notices `['vcg-removed']`, user values kept, second load unchanged and byte-identical; also custom port, file already mt5, first run | `tests/unit/upgrade-v2.16.3.test.js` | no |
| c | Journal `v:1` file read by the new `createJournal`: same file name/hash, deals and snapshots intact, `acc` added on read, no rewrite on read, sync merges a new deal, file stays `v:1`, no second file | same unit file | no |
| d | Backup/restore of a `schema:3` file: file shape (unit) and restore through Settings `#st-file` (UI, 4 checks): saved keys back, stray key gone, source mt5, `set-settings` receives `backup.main` exactly. Pressing the Backup button is not covered (Blob download not capturable) | unit file + `upgrade-scenario.js` | no |
| e | Old scripts (`ta.sma/ema/rsi/atr/crossover/crossunder`) plus all v2.16.3 bundled EXAMPLES and TEMPLATE run on v2.16.3's `custom.js` and on `src/chart/custom.ts`; `deepEqual` on a 400-bar series; all 13 `ta.*` functions still exist | unit file | no |
| f | EA build 103 hello through the real `gen/main/mt5.js` bridge: connects, WATCH and POS sent, tick becomes a quote, DEALS answered, `drawSync`/`drawClear` rejected with "EA รุ่นเก่า", `connState` `ea-old`, `shouldUpdate` offers 103 to 107 | unit file | no |

Which found real problems: none. The tests confirm the migration report's claims (settings migration, renderer notice, journal, localStorage shapes, 13 `ta.*`, backup compatibility, EA 103).

One code change was needed to make (b) testable: `applySavedSettings` was extracted from `loadSettings` in `main.ts` (which imports electron) into `src/main/settings-migrate.ts`. The log line stays in `main.ts`. Review confirmed the logic and the `saveSettings` condition are unchanged.

Verification on `dede702`:
- `npm run typecheck`: 0 errors, 0 warnings.
- `npm test`: 197 tests, 197 pass (6 new).
- `npm run test:ui` run 1: 199/203. Failures: `claude: perf measurement` (known flaky), `news markers: tooltip…`, `dashboard: separate chart slots…`, `dashboard: chart widgets get their own candles`. The last three passed on re-run and run before the new scenario.
- `npm run test:ui` run 2: 202/203. Only failure: `pine: … Copy puts it on the clipboard` (known). All 12 new checks pass. Baseline f3d6a11 was 190/191; 203 = 191 + 12.
- `npm run build:core` and `npm run build:renderer` (desktop) succeed. No installer was built or published.

## 5. What broke in the upgrade
Nothing broke in the upgrade itself. The merge had only the 9 expected conflicts and no upgrade test failed. The only failures were in the UI suite: the known `perf` and pine `Copy` failures, and three extra failures in run 1 that did not repeat (probably focus/timing; the full suite needs the display awake and Electron focused).

Behavior changes that are not bugs, left as is:
- `closeOnQuit` default changed from `true` to `false` (`mt5-auto.ts:18`). v2.16.3 writes the whole settings object, so existing users keep their saved value (test (b) asserts `true` stays `true`). Only a file without the key gets `false`. Restoring `true` is a one-line change and a product decision.
- On start the app adds default fields to some stored objects (for example `mtf`), so after a restore the stored value is a superset of the backup value.
- VCG is removed on desktop (`HAS_VCG` false); VCG-only users get the vcg-removed notice and need MT5 + EA for live prices. Android is unchanged and keeps VCG.
- EA 103 to 107 auto-update needs a MetaEditor compile; on failure the user gets a toast and manual buttons.

## 6. Unverified
- No hands-on test on Mac or Windows with a real v2.16.3 userData folder. Fixtures were written from the v2.16.3 code, not captured from a real install.
- The EA (MQL) was not compiled; only the JS side of the 103 to 107 path was tested.
- The renderer-side EA gating (`app/mt5-drawings.ts`, `ready` needs `eaBuild >= 107`) is not exercised in the UI harness.
- The Backup button (download) is not exercised.
- No installer built; the update check from a real 2.16.3 install and the GitHub release flow are untested.
- The `site` job (`build-site.js` with the framework build, web app at `/app/`) was not tested; only the desktop build and `build:www` ran.
- Exact userData folder name per OS (migration report marked this uncertain).

## 7. Deferred ideas (neither implemented)
### settings.json backup on migrate (migration report 3.4 #2: an older build after rollback finds `source:'mt5'` and ignores `accounts`)
Size: small, about 5 lines.
1. In `loadSettings` (`src/main/main.ts`), when `r.changed && s` and before `saveSettings()`, copy the file once with `fs.copyFileSync(settingsFile(), settingsFile() + '.pre-migration.bak')` in try/catch, skipping if the `.bak` already exists so the original v2.16.3 copy is never overwritten. `applySavedSettings` stays pure.
2. Testing: extract a small `backupBeforeMigrate(file)` helper to test with a temp dir, or check by hand.
3. User decisions: file name (the migration report proposed `settings.json.v2.16.bak`), one copy or one per version, whether to mention it in the app or release notes. An old build would only read `source:'vcg'` if the user restores the copy by hand, so it helps only if documented.

### `.github/workflows/build.yml` guard (migration report 5.3 #4)
Lines 134 (`site` job) and 156 (`release` job) have `if: ${{ !contains(github.ref_name, 'framework') }}`. Once this code lands on `feat/price-tracker-app` or a `v*` tag, the guard protects nothing, and that code would publish the site (gh-pages force push) and a release with installers without VCG. The workflow triggers only on `feat/**` and `v*` (lines 8-9), so the integration branch does not run it. A change takes a few lines:
1. Choose what may publish: only `v*` tags (`startsWith(github.ref, 'refs/tags/v')`), or tags plus the single app branch. Apply to both jobs and update the two comments.
2. Decide whether the "framework" rule stays for `feat/framework-migration` (extra `&&`) or is dropped.
3. Check `build-site.js` against the framework build before it can publish (not tested).
4. Test with a `workflow_dispatch` run on a throwaway `feat/…` branch and read which jobs ran. Not possible locally.
The migration report recommends removing the guard together with the first intended tag, not at merge time. The final version number decides what tag the release job would create.

## 8. Decisions left for the user
1. Final version number: 2.17.0 or 3.0.0 (change in package.json and package-lock.json, see section 3), and the tag name.
2. Confirm VCG removal on desktop (forces VCG users to MT5; undoing it means bringing the feature back).
3. When to change the build.yml guard (with the first intended tag, per the migration report, or at merge).
4. Order of publishing: site (new privacy/terms) before, with or after the app.
5. Whether to add the settings.json backup on migrate (and the rollback policy).
6. Scope of hands-on testing before release: Mac and Windows by hand with real v2.16.3 userData, or rely on CI only.

Also open from the migration report, not asked in this task: default `closeOnQuit` (section 5), how to notify old users beyond the existing modal, and whether to ship PWA/Android together.
