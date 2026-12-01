# Final report: v3-fixes port

## Result

- **Pushed:** `origin/feat/v3-fixes` moved from 774bc43 to **6dfb195d032cb0a46c40f54893dda7ef28fd0b76** as a fast-forward. The push was plain: no `--force`, no `--force-with-lease`, no `--tags`.
- **Before the push:** `git fetch origin` showed `origin/feat/v3-fixes` still at 774bc43, so no rebase was needed. `git merge-base --is-ancestor origin/feat/v3-fixes HEAD` succeeded. After the push and a fresh fetch, `origin/feat/v3-fixes` equals HEAD (6dfb195).
- **Branch:** the source is `port/v3-fixes-integration` in `.worktrees/v3-fixes-port`. Its history is 16 linear commits on top of 774bc43, with no merge commits.
- **Not changed:** `main`, `feat/price-tracker-app`, `backup/*`, the tags, build.yml and LICENSE. Nothing was merged into any other branch. The user reviews before merging.
- **Reviews:** jobs A, B and C and the integration were all APPROVED with no findings (`review-job-*.json`, `review-integration.md`).

## Final verification (at 6dfb195)

| Command | Result | Log |
|---|---|---|
| `npm run typecheck` | clean, 0 errors and 0 warnings | `logs/int-typecheck-2.log` |
| `npm test` | 234/234 pass (201 at 774bc43, plus 27 from A, 2 from B, 4 from C) | `logs/int-unit-2.log` |
| `npm run test:ui` | 286/287 pass (208 checks at 774bc43) | `logs/int-ui-2.log` |

There was no rebase, so these results were not re-run after the push. The pushed commit is the one that was tested.

### Pre-existing failure, with evidence

`pine: modal shows a v6 script … Copy puts it on the clipboard` is the only UI failure.

- **At 774bc43:** it fails the same way in a detached baseline worktree at 774bc43: 207/208, only this check fails, copied=24 (`logs/int-baseline-774bc43-ui.log`). Each job also saw it fail at its base: `logs/job-a-base-ui-1.log`, `logs/job-b-base-774bc43-ui.log` and `logs/job-c-baseline-774bc43.log`.
- **Cause:** `navigator.clipboard` needs the test window to have focus. On this machine the macOS clipboard kept the user's own content (`pbpaste` matched `copied`). The check depends on the environment, not on the ported code. The test was left unchanged.
- **No blocker:** no leftover test process or lock blocked the UI suite, and no processes were killed.

## Features

### 1. Candle-close countdown: done
- **Commits:** 7df6168 (feature), 3148431 (fix: the dashboard widget detaches its countdown before its chart is removed).
- **Tests:** `tests/unit/bar-close.test.js`. In `tests/ui/run.js`, 5 checks: the label under the last price, no series re-send, "ตลาดปิด" in theme colours, the settings switch, following a timeframe change. One more UI check covers the countdown on dashboard widgets.
- **Dropped:** nothing. The timeframe-switch check uses 15m instead of the WIP's 5m, so it does not pollute the 5m cache that a journal check depends on.

### 2. Data trust indicators (spread, stale data, market closed): done
- **Commit:** 2cef890.
- **What it adds:** a chip that shows spread against the median, tick age, the market state (open, closed, weekend, holiday) and the data source. It also adds gap markers, and alerts say when prices are not live.
- **Tests:** `tests/unit/data-trust.test.js`. `tests/ui/trader-scenario.js` section 2 has 5 checks: chip, spread warning, stale, back to live, gap marker. The checks do not depend on the run day: the stale check sends session info, and the gap fixture skips holidays.
- **Dropped:** nothing. The Forex Factory opt-in code is untouched.

### 3. MTF linking: done
- **Commits:** e88b250 (link groups A/B/C share symbol, time range and crosshair across timeframes, on the main chart and dashboard widgets, plus a faded HTF zone overlay), 3148431 (fix: the mobile flag no longer depends on module order).
- **Tests:** `tests/unit/mtf-link.test.js`. `tests/ui/trader-scenario.js` section 1 has 6 checks: symbol follow, crosshair across 1H/4H, zoom follow, the widget HTF option, the main-chart HTF overlay, clean unlink.
- **Dropped:** nothing. On mobile the MTF, HTF and link buttons are hidden, as in the WIP.

### 4. Honest back-test stats: done
- **Commit:** 8564271.
- **What it adds:** n with a Wilson 95% CI and an n<30 flag; a separate 70/30 in-sample and out-of-sample split; costs deducted (spread, commission, slippage); an overfit flag. The API analysis push gains a `backtest` summary.
- **Behaviour change:** in `core/bounce.ts` the touch bar no longer counts as a win, so bounce win rates can drop slightly.
- **Tests:** `tests/unit/backtest-stats.test.js` (includes look-ahead checks). `tests/ui/trader-scenario.js` section 3 has 4 checks.
- **Dropped:** nothing.

### 5. Indicator picker UI for the indicator library: done
- **Commit:** a73c5f3.
- **Count:** the library has 105 indicators. The brief said 104.
- **What it adds:** a picker with Thai and English search, categories, favourites and recently used. The settings dialog covers inputs, colour, width, levels and pane, and can save the settings as this indicator's default. Panes can be shared, reordered, hidden and resized.
- **Also ported:** the legend, Pine export of chart indicators, the Claude `indicator` command and the MCP `get_indicator` tool. EA 1.08 (build 108) sends tick volume.
- **Kept from v3:** one indicator list for all symbols. Old lists are migrated in memory and written in the new format only on the first change. This keeps the backup-restore upgrade check passing.
- **Tests:** `tests/ui/indicators-scenario.js`, now wired into run.js. Unit: `pine-indicators.test.js`, `mcp.test.js`, and the ea-update and mt5-drawings tests for build 108 and tick_volume.
- **Dropped:** per-symbol indicator lists (`inds@<SYMBOL>`), "save as default list" and the per-symbol pane-size key. They would change v3 behaviour and the brief did not ask for them.

### 6. Reference prices when MT5 is closed: done
- **Commit:** baeedec.
- **What it adds:** a Settings toggle "แสดงราคาอ้างอิงเมื่อ MT5 ปิด", opt-in and off by default.
- **Coverage:** Binance, crypto only. Gold and forex show "ไม่มีราคาอ้างอิง".
- **Where it shows:** on the main chart and dashboard widgets, with a badge.
- **Limits:** it is chart-only. It writes no quotes, cache or API/Claude data, and fires no alerts. The orders panel shows that its data is stale.
- **Privacy text:** updated in the app and in `site/privacy.html`.
- **Tests:** `tests/ui/ref-scenario.js`. The Binance WebSocket is stubbed and the klines come from a fixture.
- **Dropped:** nothing.

### 7. Right-hand side panel polish: done (only what d4fc7d0 had not covered)
- **Commits:** 77a2028 (feature), e01e23a (the job B scenarios restore the window state they changed).
- **What it adds:**
  - Watchlist: one row per broker symbol, a merge button, "ไม่มีในโบรกเกอร์" and "รอข้อมูล…" states instead of dashes, a bid flash that fades, and a sticky header.
  - Alert form and list: validation, distance and delete.
  - Orders: an empty-history state.
  - Section icons, the news teaser clamp and the footer.
- **Tests:** `tests/ui/side-panel-scenario.js`. It asserts the d4fc7d0 account row layout (`flex`) and writes `tests/ui/out/side-panel.png` in the worktree.
- **Dropped:** WIP CSS that d4fc7d0 (merged via 675d633) already covers with a different design: `.pos-h`, `.pos-h b`, the `.pos-acct` grid and its children, and `.pos-risk`. d4fc7d0's toast and risk-banner rules are untouched.

### 8. Layout button: done
- **Commits:** e79fada (fit math and chart fit helper), e7d231f (Layout menu: fit, focus, panel modes, reset, refit, persistence), c70818f (phone ⋯ sheet and the dashboard widget fit), 26adb01 (separate icon for focus), 581b707 (UI scenario and screenshots), 6dfb195 (drag and mobile screenshots).
- **Placement:** `#layout-btn` sits right before the fullscreen button.
- **"พอดีหน้าจอ":** Alt/Option+R, matched by `e.code` and ignored while typing in a field. It shows about 8 px per bar (at least 20 bars) with 5 bars of right margin, auto-scales the price axis and scrolls to the latest bar.
- **"โฟกัสกราฟ":** hides the right panel, the drawing toolbar and the bottom bar. Esc or the "ออกจากโฟกัส" button restores them; Android back also leaves focus.
- **Panel modes:** default; auto-hide, where the chart is full width and a 6 px hot zone at the right edge slides the panel out; wide (520 px).
- **Panel width:** dragging the panel edge sets the width, which is remembered.
- **Reset:** restores the defaults and fits.
- **Behaviour:** the layout persists (store `layout`, or `layout.m` on a phone). The chart refits after every change.
- **Mobile:** the ⋯ sheet has fit and focus. Dashboard chart widgets get a `.wd-fit` button.
- **Tests:** `tests/unit/layout.test.js` (4 tests) and `tests/ui/layout-scenario.js` (22 checks, desktop and phone).
- **Dropped:** nothing.

## Screenshots

The UI harness captures screenshots with `webContents.capturePage()`. They are under `.agents/tasks/v3-fixes-port/screenshots/`:

| What | File |
|---|---|
| Layout menu open | `layout-menu.png` |
| Default (after reset) | `layout-default.png` |
| Focus chart | `layout-focus.png` |
| Auto-hidden panel | `layout-auto.png` |
| Auto-hidden panel, slid out | `layout-auto-peek.png` |
| Wide panel | `layout-wide.png` |
| Dragged custom width | `layout-drag.png` |
| Mobile default | `layout-mobile.png` |
| Mobile focus | `layout-mobile-focus.png` |
| Job A | `job-a/countdown.png`, `job-a/mtf-link-dashboard.png`, `job-a/mtf-htf-overlay.png`, `job-a/trust-stale.png`, `job-a/trust-gap.png`, `job-a/backtest-honest.png` |

## Constraints kept

- Forex Factory stays opt-in and off by default (`calendarFeatures`). The `__calFetches` checks pass.
- LICENSE is unchanged (all rights reserved).
- The object tree ✕ fixes and the date-independent UI tests are kept.
- No tags were pushed and build.yml is unchanged.

## Untested (needs real hardware)

- MT5 auto-launch
- EA self-update (including the EA 1.08 / build 108 update on real terminals, and real broker tick volume)
- Multiple accounts on Mac
- Windows build
- Android (phone layout was tested only in an Electron phone-sized window; the Android back button only by simulation)
- These were also only exercised with fixtures, not a live MT5 or network:
  - The EA-reported server offset and session info
  - The Binance REST API and stream
