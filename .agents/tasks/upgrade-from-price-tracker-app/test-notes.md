# Test notes: upgrade from price-tracker-app v2.16.3 (steps 3 and 4)
Worktree `.worktrees/upgrade-from-price-tracker-app`, branch `integration/upgrade-from-price-tracker-app`. Nothing pushed; other branches untouched.
Commits on top of the merge notes' `88716da`:
- `937b01b` refactor: `applySavedSettings` extracted from `loadSettings` into `src/main/settings-migrate.ts` (pure, no behavior change; the log line stays in `main.ts`)
- `dede702` test: fixtures + unit test + UI scenario
`node_modules` in the worktree is a symlink to `../framework-migration/node_modules` (the lockfile differs only in the version line; untracked, ignored by `.gitignore`). No disk used.

## Tests (a) to (f)
Fixtures: `tests/fixtures/v2.16.3/` (`localStorage.json`, `settings.json`, `journal-BrexCapital-Server-321282c3cf.json`, `backup-schema3.json`, `ea-hello-103.json`, `custom.js`). `custom.js` is the v2.16.3 file copied verbatim from `origin/feat/price-tracker-app` and used as the oracle for (e). The other fixtures were written to match what v2.16.3 code writes (old `main.js` settings object, old `journal-store.js` shape and key hash, old `settings.js` `backup()`, old EA source hello).
| | What | File | Status | Found a real problem |
|---|---|---|---|---|
| a | v2.16.3 localStorage (12 inds = the 11 table ids + 1 script indicator, `drawings:XAUUSD` in `{type,p1,p2}` / `hline.price` shapes, alerts, scripts, an, prefs, source `vcg`) loaded in the UI harness. Asserts: inds/scripts/alerts/an/prefs present; drawings normalized (trend, hline 3450, fib, rect); 6 panes, 22 series, none empty, legend renders; source mt5 + vcg-removed notice shown once; click OK stores `vcgNoticeShown`; second start no notice; no console error in two starts | `tests/ui/upgrade-scenario.js` (called from `tests/ui/run.js` after the accounts scenario) | done (8 checks) | no |
| b | v2.16.3 `settings.json` (no accounts, source `vcg`, `mt5.port` 7788, `closeOnQuit:true`): `accounts[0]` = `{a1, port 7788, eaSeen…}`, source mt5, notices `['vcg-removed']`, user values kept, second load `changed:false` and byte-identical JSON. Also: custom port, file already mt5, first run | `tests/unit/upgrade-v2.16.3.test.js` (3 of 6 tests are (b)/(c)); needed the extraction `src/main/settings-migrate.ts` (loadSettings lived in `main.ts`, which imports electron). The test bundles the TS file with esbuild on the fly, as `indicators.test.js` does for `custom.ts`, so `build-core.mjs` is unchanged | done | no (see "observations": closeOnQuit default) |
| c | journal file `v:1` read by the new `createJournal`: same file name/hash as v2.16.3, deals + snapshots intact, `acc` added on read, reading does not rewrite the file, sync merges a new deal, file stays `v:1`, no second file | same unit file | done | no |
| d | backup/restore round trip of a `schema:3` file. Unit part checks the file shape. UI part (same scenario file) opens Settings, feeds the backup to `#st-file`, waits for the reload: all saved keys back with their values, a junk key not in the backup is gone, source ends as mt5, 12 inds / 4 drawings / 1 script load, `set-settings` receives `backup.main` exactly, no console error | unit file + `tests/ui/upgrade-scenario.js` | done. Not covered: pressing the Backup button (a Blob download is not capturable in the harness) | no |
| e | old scripts (`ta.sma/ema/rsi/atr/crossover/crossunder`) plus all of v2.16.3's bundled EXAMPLES and TEMPLATE run on v2.16.3's `custom.js` and on `src/chart/custom.ts`: `deepEqual` results (plots, hlines, markers, inputs, error) on a 400-bar series; all 13 `ta.*` functions still exist; saved params path and the error message are equal | unit file | done | no |
| f | EA build 103 hello (`v:3`, caps `pos,deals,balance`, no company/currency/port) through the real `gen/main/mt5.js` bridge: connects, `WATCH` sent, `POS|1` sent, tick becomes a quote, old-style `pos` message reaches the hook, `DEALS` request answered, `drawSync` / `drawClear` reject with "EA รุ่นเก่า" and send nothing, `connState` is `ea-old`, `shouldUpdate` offers 103 → 107 | unit file | done. The renderer-side gating (`app/mt5-drawings.ts`: `ready` needs `eaBuild >= 107`) is not exercised in the UI harness | no |

## Verification (on `dede702`)
| Command | Result |
|---|---|
| `npm run typecheck` | tsc x2 clean, `svelte-check found 0 errors and 0 warnings` |
| `npm test` | 197 tests, 197 pass, 0 fail (6 of them are new) |
| `caffeinate -d -i npm run test:ui`, run 1 | 199/203. FAIL: `claude: perf measurement` (known flaky), `news markers: tooltip shows time, title, forecast/previous`, `dashboard: separate chart slots for several symbols`, `dashboard: chart widgets get their own candles`. The three non-known failures are in `run.js` lines 490-731, before the new scenario runs, and they passed on re-run (looks like focus/timing flakiness; not caused by the new scenario, which runs afterwards in its own windows) |
| same, run 2 | 202/203. Only FAIL: `pine: modal shows a v6 script … Copy puts it on the clipboard` (known). All 12 new checks pass. The `perf` check passed this time |
| baseline f3d6a11 | 190/191 per the task; now 203 checks = 191 + 12 new |
| `npm run build:core` then `npm run build:renderer` (`vite build --mode desktop`; this is what `prebuild:mac` / `prebuild:win` run, `build:core` is part of `pretest`/`prestart`) | both succeed; `gen/main/main.js` and `dist-renderer/index.html` exist; `package.json` version 2.17.0, `main` = `gen/main/main.js`. No installer was built or published |
`test:ui` also runs `build:www` (Android/web bundle) first; it succeeded in both runs.

## Real upgrade bugs
None found. The report's claims checked against the code and now covered by tests: settings migration (3.3 #1, #2), renderer notice (#3), journal `v:1` (#4), localStorage keys and shapes (3.2), 13 `ta.*` functions (3.2), backup compatibility (3.2), EA 103 (4.4 / 3.4 #5).

## Observations (not bugs, no change made)
- `closeOnQuit` (report 3.4 #3, confirmed): the default changed `true` → `false` (`mt5-auto.ts:18`). A v2.16.3 `settings.json` always contains the key, because v2.16.3 writes the whole object, so those users keep their saved value (test (b) asserts `true` stays `true`). Only a file lacking the key gets `false` (asserted too). So in practice the change should reach almost nobody. If the user wants it, restoring `true` is a one-line default change; it is a product decision and was not made.
- On start the app adds default fields to some stored objects (for example `mtf`), so after a restore the stored value is a superset of the backup value. The UI test compares with "saved fields unchanged", not byte equality.
- The restore button handler is a delegated Svelte `change` handler: a synthetic event needs `bubbles: true` (only matters for tests).
- Hidden dependency of the UI flaky failures: the full suite needs the display awake and Electron focused; run 1 had three extra failures that did not repeat.

## What the two deferred items would take
### settings.json backup-on-migrate (report 3.4 #2: rollback to an older build finds `source:'mt5'` and an `accounts` array it ignores)
Not implemented, as requested. Size: small.
1. In `loadSettings` (`src/main/main.ts`), when `r.changed && s` and before `saveSettings()`, copy the file once: `fs.copyFileSync(settingsFile(), settingsFile() + '.pre-migration.bak')` inside try/catch, and skip it when the `.bak` already exists so a second migration cannot overwrite the original v2.16.3 copy. Optionally log it. About 5 lines. `applySavedSettings` stays pure; the copy belongs in `main.ts` next to the other fs call.
2. A test: the pure function cannot test the copy. Either extract a tiny `backupBeforeMigrate(file)` helper (fs only, testable with a temp dir) or accept that it is checked by hand.
3. Decisions the user owns: file name and whether to keep one copy or one per version, whether the in-app "restore" or the About text should mention it, and whether the old build actually works after rollback (it ignores `accounts` and `notices`, so it would read `source:'vcg'` from the copy only if the user restores the copy by hand). The copy only helps if documented in release notes.
### `.github/workflows/build.yml` guard (report 5.3 #4)
Not touched. Lines 134 (`site` job) and 156 (`release` job) have `if: ${{ !contains(github.ref_name, 'framework') }}`. The guard exists so that framework branches do not publish the download page or a release. Once this code lands on `feat/price-tracker-app` (or a `v*` tag), `ref_name` has no "framework" in it, so the guard stops protecting anything, and the code on that branch will publish the site (gh-pages force push) and a pre-release/release with desktop installers that no longer include VCG. The workflow triggers only on `feat/**` branches and `v*` tags (line 8-9), so the `integration/...` branch does not run it.
What a change takes (the user's decision, a few lines):
1. Decide what should be allowed to publish: only `v*` tags (`if: startsWith(github.ref, 'refs/tags/v')`), or tags plus the single app branch (`github.ref == 'refs/heads/feat/price-tracker-app' || startsWith(github.ref, 'refs/tags/v')`). Apply it to both jobs (lines 134 and 156) and update the two comments.
2. Decide whether the old "framework" rule must stay for `feat/framework-migration` (keep it as an extra `&&` or drop it).
3. Check that the `site` job's `build-site.js` still works with the framework build (web app at `/app/`) before it can publish; this was not tested here (only the desktop build and `build:www` were run).
4. Test by a `workflow_dispatch` run on a throwaway `feat/…` branch, then read which jobs ran. Not possible locally.
Whether to publish 2.17.0 vs 3.0.0 (provisional version) is still open and decides what tag the release job would create.
