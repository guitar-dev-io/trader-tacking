# Integration: merge feature branches into feat/framework-migration

Verified origin SHAs:
- feat/framework-migration 19e2bbd
- feat/offline-periodic-sync 63e07c2
- fix/ui-tests-smart-alerts c7ded46
- feat/mt5-keep-running-on-quit 84455f1
- feat/candlestick-patterns-ta-api 09eb06b
- feat/mt5-panel-ui-polish d4fc7d0
- feat/mt5-credit-bonus dbcf6af
- feat/drawings-to-mt5 6591491

Worktree: .worktrees/integration-framework-migration (branch integration/framework-migration-merge)

## Merge 1/7: origin/feat/offline-periodic-sync (63e07c2)
- Conflicts: none (automatic merge, --no-ff)
- Resolutions: n/a
- npm run typecheck: pass (0 errors, 0 warnings)
- npm test: 146 pass, 0 fail
- Merge commit: 2148fceb9a53db80eb5e1456c04b1c88ada96c02
## Merge 2/7: origin/fix/ui-tests-smart-alerts (c7ded46)
- Conflicts: none (automatic merge, --no-ff)
- Resolutions: n/a
- npm run typecheck: pass (0 errors, 0 warnings)
- npm test: 146 pass, 0 fail
- Merge commit: f4dd7cb79d6fe8d415f29f4180d16a1a2952b06b
## Merge 3/7: origin/feat/mt5-keep-running-on-quit (84455f1)
- Conflicts: none (automatic merge, --no-ff; tests/ui/run.js auto-merged)
- Resolutions: n/a
- npm run typecheck: pass (0 errors, 0 warnings)
- npm test: 147 pass, 0 fail
- Merge commit: 5491e79111896006358fe76d34725f99dc4be367
## Merge 4/7: origin/feat/candlestick-patterns-ta-api (09eb06b)
- Conflicts: none (automatic merge, --no-ff)
- Resolutions: n/a
- npm run typecheck: pass (0 errors, 0 warnings)
- npm test: 177 pass, 0 fail
- Merge commit: 7d6881ff23e79542f544f9b379986a14bd90ffc9
## Merge 5/7: origin/feat/mt5-panel-ui-polish (d4fc7d0)
- Conflicts: none (automatic merge, --no-ff; positions.css only)
- Resolutions: n/a
- npm run typecheck: pass (0 errors, 0 warnings)
- npm test: 177 pass, 0 fail
- Merge commit: 675d63327e227d212b91afb0d14ffd0728b98d51
## Merge 6/7: origin/feat/mt5-credit-bonus (dbcf6af)
- Conflicts: src/ui/tabs/Positions.svelte (pos-acct block, single-account view)
- Resolution: kept credit side (creditOf, fl minus credit, pos-credit span) and applied branch 5's eq(x, false) (no sign) to balance/equity/credit equivalents. Both features retained. positions.css auto-merged.
- npm run typecheck: pass (0 errors, 0 warnings)
- npm test: 180 pass, 0 fail
- EA after merge: #property version "1.06", hello build 106
## Merge 7/7: origin/feat/drawings-to-mt5 (6591491)
- Conflicts: mt5/PriceTrackerBridge.mq5 (#property description; hello string). mt5-protocol.ts, main.ts, Settings.svelte auto-merged (mt5.ts auto-merged too).
- Resolutions: kept both features: credit fields (1.06) + drawing handling and "draw" cap. Renumbered EA to version 1.07 / hello build 107 (drawings after credit 106). Updated draw-ready gate (>= 107), comments, Settings text, tests/unit/ea-update.test.js and mt5-drawings.test.js to 107.
- Finding: drawings are PTD_ chart objects in the desktop terminal; almost certainly will not show on MT5 mobile.
- npm run typecheck: pass (0 errors, 0 warnings)
- npm test: 191 pass, 0 fail
- Merge commit: f3d6a1139731af446702a45169a3d8b613b42646

## UI suite (npm run test:ui, worktree at f3d6a11)
- Result: 190/191 passed, 1 failed.
- Failing: "pine: modal shows a v6 script ...; Copy puts it on the clipboard" (KNOWN, Electron not focused).
- `claude: perf measurement` passed this run (known flaky).
- No new failures; no fixes needed, no new commits.
## Cross-feature verification (worktree HEAD f3d6a11; no fixes, no new commits, so typecheck/test not rerun: last result 191 pass)
1. EA (mt5/PriceTrackerBridge.mq5, read by hand, NOT compiled): braces 96/96; no conflict markers; no duplicate function/global declarations; all forward declarations match definitions (Num is defined before first use); #property version "1.07" and hello "build":107 agree; src/core/ea-version.ts bundledBuild("1.07")=107 so shouldUpdate compares have(hello build) vs 107; src/app/mt5-drawings.ts draw-ready gate eaBuild>=107; hello caps include "pos","deals","balance","acct","draw". ACCOUNT_CREDIT sent as acct.credit in PositionsJson (line ~439); DEALS skips credit/bonus rows; drawing commands OBJ (n>=14, field indices 1..14 match), OBJSYNC, OBJCLR are dispatched in HandleCommand; objects only PTD_-prefixed. Only the duplicated `//+---` comment line (harmless) noted.
2. MT5 panel credit: Positions.svelte has creditOf/pos-credit span with eq(x,false) from branch 5; positions.css is byte-identical to d4fc7d0 (git diff empty), so polish intact; no .pos-credit rule exists in either branch (styled by .pos-acct span). UI test "credit: hidden when 0; with 300 shows ..." passed in the UI suite.
3. Settings: DEFAULT_CLOSE_ON_QUIT=false (mt5-auto.ts), Settings.svelte default closeQuit:false and note #st-mt5-closequit-note present; drawings toggle default drawon:false, normalizeDrawPrefs/DEFAULT_DRAW_PREFS on:false. UI test "settings: MT5 auto-launch toggles (... close-on-quit off by default + keep-running note)" passed.
4. Other: Settings text and tests say EA 1.07, consistent with EA. Drawings are PTD_ chart objects in the desktop terminal; not shown on MT5 mobile (already noted in Settings text and EA header). Unverified: EA compile and behavior on real MT5.
## Push (HEAD f3d6a11)
- Re-run at HEAD: npm run typecheck pass (0 errors, 0 warnings); npm test 191 pass, 0 fail.
- UI suite: only known pine Copy failure; no new failure. No unfixed blocking problem; no unresolved product judgment.
- fetch origin: feat/framework-migration still 19e2bbd (ancestor of HEAD).
- Pushed integration/framework-migration-merge (new branch) -> f3d6a11.
- Pushed fast-forward (normal push) to feat/framework-migration: 19e2bbd..f3d6a11.
- ls-remote: feat/framework-migration = integration/framework-migration-merge = f3d6a1139731af446702a45169a3d8b613b42646.
