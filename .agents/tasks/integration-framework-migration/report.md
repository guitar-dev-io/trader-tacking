# Report: merge into feat/framework-migration

Final `feat/framework-migration`: **f3d6a1139731af446702a45169a3d8b613b42646** (pushed, fast-forward from 19e2bbd, no force).
Integration branch `integration/framework-migration-merge`: **f3d6a1139731af446702a45169a3d8b613b42646** (new on origin, same commit).
Worktree: `.worktrees/integration-framework-migration`. Source: `.agents/tasks/integration-framework-migration/status.md`.

## Merge order
The order matched the suggested order 1 to 7. No change, no reordering. All merges used `--no-ff`.

| # | Branch (origin SHA) | Merge commit |
|---|---|---|
| 1 | feat/offline-periodic-sync (63e07c2) | 2148fce |
| 2 | fix/ui-tests-smart-alerts (c7ded46) | f4dd7cb |
| 3 | feat/mt5-keep-running-on-quit (84455f1) | 5491e79 |
| 4 | feat/candlestick-patterns-ta-api (09eb06b) | 7d6881f |
| 5 | feat/mt5-panel-ui-polish (d4fc7d0) | 675d633 |
| 6 | feat/mt5-credit-bonus (dbcf6af) | 623052c |
| 7 | feat/drawings-to-mt5 (6591491) | f3d6a11 |

## Conflicts and resolutions
Merges 1 to 5: no conflicts (tests/ui/run.js in merge 3 and positions.css in merge 5 auto-merged).

**Merge 6, `src/ui/tabs/Positions.svelte` (pos-acct block, single-account view).** Kept the credit side (`creditOf`, floating P/L minus credit, `pos-credit` span) and applied branch 5's `eq(x, false)` (no sign) to the balance, equity and credit equivalents. Both features retained. `positions.css` auto-merged. EA became `#property version "1.06"`, hello build 106.

**Merge 7, `mt5/PriceTrackerBridge.mq5` (`#property description` and hello string).** Kept both features: credit fields (1.06) plus drawing handling and the "draw" capability. The EA was renumbered to version 1.07 / hello build 107, since drawings come after credit. To match, I updated the draw-ready gate (`>= 107`), comments, Settings text, `tests/unit/ea-update.test.js` and `tests/unit/mt5-drawings.test.js` to 107. `mt5-protocol.ts`, `main.ts`, `Settings.svelte` and `mt5.ts` auto-merged. These edits are part of merge commit f3d6a11 itself.

## Typecheck and unit tests per stage
Typecheck passed with 0 errors and 0 warnings at every stage.

| Stage | npm test |
|---|---|
| 1 | 146 pass, 0 fail |
| 2 | 146 pass, 0 fail |
| 3 | 147 pass, 0 fail |
| 4 | 177 pass, 0 fail |
| 5 | 177 pass, 0 fail |
| 6 | 180 pass, 0 fail |
| 7 | 191 pass, 0 fail |

Re-run at the final HEAD f3d6a11 before the push: typecheck 0 errors and 0 warnings, `npm test` 191 of 191.

## UI suite (`npm run test:ui` at f3d6a11)
190 of 191 passed, 1 failed. The failure is the known "pine: modal shows a v6 script ...; Copy puts it on the clipboard" (Electron not focused). `claude: perf measurement`, the known flaky test, passed in this run.
Against the 189/190 baseline with two known failures: status.md records only the pine Copy failure as failing, so the second known failure did not occur in this run. There were no new failures. I did not re-run the suite to see whether the second failure shows up intermittently.

## Cross-feature check (read at f3d6a11)
1. **EA** (read by hand, not compiled):
   - Braces balance (96/96) and there are no conflict markers.
   - There are no duplicate declarations, and forward declarations match definitions.
   - `#property version "1.07"` and hello `"build":107` agree.
   - `bundledBuild("1.07")` = 107 in `src/core/ea-version.ts`.
   - The draw-ready gate is `eaBuild >= 107`.
   - Hello caps include pos, deals, balance, acct and draw.
   - `ACCOUNT_CREDIT` is sent as `acct.credit`.
   - DEALS skips credit/bonus rows.
2. **MT5 panel credit:** `Positions.svelte` has `creditOf` and the `pos-credit` span with `eq(x, false)`. `positions.css` is identical to d4fc7d0, so the polish is intact. The UI test "credit: hidden when 0; with 300 shows ..." passed.
3. **Settings:** `DEFAULT_CLOSE_ON_QUIT=false`, the close-on-quit note is present, and the drawings toggle defaults to off. The UI test for the MT5 auto-launch toggles passed.
4. **Other:** Settings text and tests say EA 1.07, consistent with the EA.

The check found no unfixed blocking problem, and no merge stopped on an unresolved product judgment.

## Fix commits
None. Beyond the seven merge commits, no separate fix commits were made. The only hand edits are the conflict resolutions and the 106 to 107 renumbering inside merges 6 and 7.

## Push
`fetch origin` showed `feat/framework-migration` still at 19e2bbd, an ancestor of HEAD. The branch was pushed as a normal fast-forward, 19e2bbd to f3d6a1139731af446702a45169a3d8b613b42646, with no force. `integration/framework-migration-merge` was pushed as a new branch at the same commit. `ls-remote` confirms both point at f3d6a11.

## Not verified
- `mt5/PriceTrackerBridge.mq5` was reviewed by hand but never compiled or run on a real MT5. Behavior of credit/bonus fields and drawing commands in the EA is untested.
- App to MT5 drawings are `PTD_` chart objects in the desktop terminal. They almost certainly will not show on MT5 mobile. Settings text and the EA header already say so.
- The one UI failure (pine Copy to clipboard) is known and unrelated to this merge. It was not investigated.

## Not included in this merge
About 80 uncommitted files from the previous agent exist only on another machine, so the merged branch lacks them. They were not touched or recreated. They cover:
- countdown / bar-close
- MTF link, data trust and backtest stats
- ref-feed and news tab
- indicator UI
- Watchlist / side panel
