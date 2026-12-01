# Job A notes: features 1–4

Branch `port/v3-fixes-job-a` in `.worktrees/v3-fixes-port-a`, based on 774bc43. Not pushed.
Tip: 5ba6dcb.

Verification at the tip, run on Tue 2026-12-01 (the 1st of a month):
- `npm run typecheck`: clean (0 errors, 0 warnings).
- `npm test`: 228/228 pass (201 at 774bc43 plus 27 new).
- `npm run test:ui`: 229/229 pass (208 at 774bc43 plus 21 new). Log: `logs/job-a-ui-8.log`.

## 1. Candle-close countdown: done
- Commits: 010b5f4 (feature), 69c79e7 (fix: the dashboard widget detaches its countdown before its chart is removed; without that the shared timer threw "Object is disposed").
- Tests added:
  - `tests/unit/bar-close.test.js`.
  - UI checks in `tests/ui/run.js` (5): label under the last price, no series re-send, "ตลาดปิด" in theme colors, the settings switch, following a timeframe change.
  - UI check: dashboard widgets show the countdown.
- The timeframe-switch check uses 15m instead of the WIP's 5m. The WIP's 5m load put 5m bars in the chart cache, and the journal's "timeframe still loading" check later expects an empty uncached 5m chart.
- Mt5Status gains `offset`, which is used for the D1/W1/MN boundary.

## 2. Data trust indicators (spread, stale data, market closed): done
- Commit: c8fba3a.
- Tests added:
  - `tests/unit/data-trust.test.js`.
  - `tests/ui/trader-scenario.js` section 2 (5 checks): chip, spread warning, stale, back to live, gap marker.
- Changes so the UI tests do not depend on the run day:
  - The stale check sends the EA's session info (market open), so a Saturday or holiday run does not infer "weekend" or "holiday".
  - The gap fixture skips market holidays (12-25, 01-01).
- The Forex Factory opt-in code in `smart-alerts.ts` is untouched. Only the `deliver()` note was added.
- `sourceInput()` keeps `S.refShown ? 'ref' : S.source` for Job B.

## 3. MTF linking (link groups A/B/C + HTF overlay): done
- Commits: 53004c5 (feature), 69c79e7 (fix).
  - The fix: `chart/mtf.ts` now imports the dashboard feeds, so `pages/dashboard/model.svelte.ts` is evaluated before `app/ui.ts` sets `body.mobile`. On phones the dashboard was then never attached to the page. The `mobile` flag now uses the same rule as `app/ui.ts`.
- Tests added:
  - `tests/unit/mtf-link.test.js`.
  - `tests/ui/trader-scenario.js` section 1 (6 checks): symbol follow, crosshair across 1H/4H, zoom follow, widget HTF option, main-chart HTF overlay, clean unlink.
- On mobile, the MTF, HTF and link buttons are hidden, as in the WIP.

## 4. Honest back-test stats: done
- Commit: b4d159b.
- Contents: Wilson 95% CI, n<30 flag, in-sample vs out-of-sample split (30% out-of-sample), costs deducted (spread from the live median or set by hand, plus commission and slippage), overfit flag. The analysis push to the API gains a `backtest` summary.
- Behavior change: in `core/bounce.ts` the touch bar no longer counts as a win. Bounce win rates can drop slightly. No existing test pinned the old rates.
- Tests added:
  - `tests/unit/backtest-stats.test.js`, which includes the look-ahead checks.
  - `tests/ui/trader-scenario.js` section 3 (4 checks).

## Test harness change (shared file `tests/ui/run.js`)
- Added `disable-backgrounding-occluded-windows` and `disable-renderer-backgrounding`.
- Reason: when the Job B and Job C suites ran at the same time, or the IDE covered the window, Chromium stopped animation frames in the hidden test window. As a result:
  - Lazy dashboard widgets never mounted.
  - The "claude perf", "news markers" and "dashboard slots" checks failed at random.
- With the switches, the suite passed 229/229.

## Flaky check seen, not caused by Job A
- `pine: ... Copy puts it on the clipboard` reads the system clipboard. It failed in some runs while other suites ran in parallel.
- It also failed at 774bc43 under the same conditions: 207/208, log `logs/job-a-base-ui-1.log`, scratch worktree since removed.
- It passed in the final run.

## Dropped from the WIP (as planned)
- run.js hunks that only reflect the WIP's old base: the layout-overlap block move, the accounts-scenario move and the tools-section text.
- ipc.ts / preload.ts reorder: no effect.
- Journal money formatter: not one of the 8 features.
- Job B parts in shared files: ref feed, `refOn` / `wd-ref`, the `!S.refShown` guards in app-analysis and app-bounce, tick volume, `index.html` side-panel changes.

## Screenshots
`screenshots/job-a/`: countdown, mtf-link-dashboard, mtf-htf-overlay, trust-stale, trust-gap, backtest-honest.

## Untested (needs real hardware)
- The EA-reported server offset (`offset` in the hello) on a live MT5.
- EA session info (`q.session`) from a real EA. The current EA does not send it, so the trust chip infers the market state.
