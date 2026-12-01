# Job A plan — features 1–4: candle countdown, data trust, MTF linking, honest back-test stats

Worktree: `/Users/anuwat.t/_private/trader-tacking/.worktrees/v3-fixes-port-a` (branch `port/v3-fixes-job-a`, base 774bc43).
Use absolute paths or `git -C <worktree>`; relative paths from the parent workspace land in the user's `main` checkout.
Commit locally after each item; never push. Jobs B and C run in parallel from the same base and are merged later (A → B → C).

## What the exploration found

- `git merge-base 774bc43 c868931` = 19e2bbd. 19e2bbd (indicator library), 4646aa0 (China/HK sessions) and 9d0161f (desktop without VCG, multi-account) are already ancestors of v3. 821ed4f (the earlier FF removal) is NOT in v3; v3 has 8b8c610 (FF opt-in) instead. So the real WIP diff is `git diff 821ed4f c868931`, and the 821ed4f commit itself must not be ported.
- `git merge-tree --write-tree --merge-base=821ed4f 774bc43 c868931` conflicts in only 7 files. Two of them are this job's: `scripts/build-core.mjs` (NODE_ONLY line) and `src/main/mt5.ts` (status line); `style.css` (append at end of file) and `tests/ui/run.js` are shared. Every other A file applies cleanly, because v3 did not change `chart.ts`, `mtf.ts`, `ChartBody.svelte`, `Pop.svelte`, `dashboard/index.ts`, `analysis.ts`, `bounce.ts`, `Analysis.svelte`, `Bounce.svelte` after 19e2bbd.
- The WIP's new core modules (bar-close, data-trust, mtf-link, backtest-stats) are complete and have unit tests. No TODOs are left in the WIP; what is "unfinished" is that it was never built, typechecked or run on v3.
- Countdown and trust are mostly independent of the weekday: a fresh tick means "open" (data-trust `marketState`, bar-close `barCountdown`). The gap-marker check in `tests/ui/trader-scenario.js` builds fixtures relative to `Date.now()`, so it has to be made date-independent (see A5). This follows the convention set in 774bc43 (`JOURNAL_AT`, `todayAgo` in run.js).

## Porting method

```
W=/Users/anuwat.t/_private/trader-tacking/.worktrees/v3-fixes-port-a
git -C $W checkout c868931 -- <new file paths>                     # whole new files
git -C $W diff 821ed4f c868931 -- <file> > /tmp/a.patch && git -C $W apply -3 /tmp/a.patch   # whole-file ports (A owns every hunk)
git -C $W diff 821ed4f c868931 -- <file>                            # split files: read the hunk and hand-apply only A's hunks
```

## Files shared with other jobs. Keep your edits there small

| File | Other job | Rule for A |
|---|---|---|
| `scripts/build-core.mjs` | C adds `'layout'` | Append your 4 names to the end of v3's `NODE_ONLY` array (keep `'offline-sync', 'mt5-drawings'`). |
| `src/app.ts` | B adds `./app/ref-feed` after `./app/extras`; C adds `./app/layout` after `./app/ui` | Add only `import './app/data-trust';` right after `import './app/app-data';`. |
| `src/ui/registry.ts` | B adds `ref?` after `headlines?` | Add `trust?` right after the `alerts?` field, as in the WIP. |
| `src/chart/chart.ts` | B extracts the indicator code to `ind-chart.ts` (it changes the `./custom`/`./indicators` imports, deletes lines 20–24, 53–54 and the 84–268 block, and adds `initIndicators(...)` before the `// tests / devtools` comment) | Do not edit the import lines 6–9 or the existing `def(...)` line. Add your imports as new statements after `import type { Candle } ...` (line 13): `import { onChartEvent } from './hooks';`, `import { TZ } from '../app/app-core';`, `import { CandleCountdown, countdownOn } from './countdown';`. Add a separate `def({ countdown: [() => countdown] });` line after the existing def line. The integration step folds these into the existing import lines. |
| `src/app/app-analysis.ts` | B guards the `pushAnalysis(); ui.bounce…; ui.alerts…` line in `runAnalysis` with `!S.refShown` | Leave that line alone. Your hunks: the two imports and the `pushAnalysis` payload plus `trustPayload()`. |
| `src/app/app-bounce.ts` | B changes line 21 (`runBounce` q) and the first line of `checkBounce` (`|| S.refShown`) | Change only the title/body lines in `checkBounce` and the `text` line in `checkNewSignal`. |
| `src/main/mt5.ts`, `src/main/types.ts` | B changes `candlesOf` and `WireCandle` (tick volume) | Only the `offset` additions to `status()` and `Mt5Status`. |
| `src/pages/dashboard/ChartBody.svelte` | B: `refOn` state, `feed.src === 'ref'` in `head()`, the `wd-ref` badge at the end; C: one import after line 5 and one line after `if (f && f.candles.length) update(f, true);` | Apply A's hunks (countdown, link, HTF) and leave out the ref parts. Use a single `tfOf` import; the WIP imports it twice (`tfOf as linkTfOf` and `tfOf`). |
| `src/pages/dashboard/Widget.svelte` | C adds one new line before the `wd-set` button line | Edit only the long header line, the script block and the `bodyKeyL` key. |
| `src/pages/dashboard/icons.ts`, `src/app/icons.ts` | C adds icons (at the end of `IC`; after `'bell'` in icons.ts) | Add `link` at the top of `IC` and after `'upload'` in icons.ts, as in the WIP. |
| `style.css` | none (B and C use their own CSS files) | Append after v3's object-tree block at the end of the file. |
| `tests/ui/run.js` | B: the `fetch-json` handler (line 72) and three requires before `check('desktop: no console errors'` (line 1048); C: a require between lines 417/418 and one after `A.w.destroy();` (1049) | Only the three insertions listed in A1 and A5. Drop the WIP's other run.js hunks (see "Dropped"). |

## Items

- [ ] 1. **Candle-close countdown (feature 1).**
  - Bring in the new files `src/core/bar-close.ts`, `src/chart/countdown.ts` and `tests/unit/bar-close.test.js`, and add `'bar-close'` to `NODE_ONLY` in `scripts/build-core.mjs`.
  - `src/chart/chart.ts`, countdown hunks only:
    - Add the import statements as described in the table above.
    - Insert `export const countdown = new CandleCountdown({...}, 11, () => countdownOn() && !S.replay);` and the `onChartEvent('load'/'loaded', () => countdown.tick())` line after `displayData()`.
    - In `buildMain()`, call `main.detachPrimitive(countdown)` before `removeSeries`, and `attachPrimitive(countdown)` after `setData`.
    - Add the separate `def` line.
  - `src/chart/draw.ts`:
    - Add `countdown` to the `./chart` import.
    - Add `countdown: true` to the `S.chartCfg` defaults.
    - Add the `cs-countdown` checkbox item after `cs-grid`, plus its `onchange` handler. Keep v3's `cs-news` / `calendarFeatures` lines unchanged.
  - `src/pages/dashboard/ChartBody.svelte`:
    - Import `CandleCountdown`.
    - Add `feedNow`; `update()` sets `feedNow = feed`.
    - Call `ser.attachPrimitive(new CandleCountdown({...}, 10))`.
  - `src/main/mt5.ts`: resolve the conflict by keeping v3's return object (`drawSync, drawClear`) and adding `offset: st.info && typeof st.info.offset === 'number' ? st.info.offset : null` to `status()`.
  - `src/main/types.ts`: add `offset?: number | null` to `Mt5Status`.
  - `tests/ui/run.js`:
    - Insert the WIP countdown block (`git show c868931:tests/ui/run.js`, lines 179–207 there) after `await A.shot('analysis');` (v3 line 191).
    - Insert the `dashboard: chart widgets show the candle countdown too` check after `check('dashboard: chart widgets get their own candles', …)` (v3 line 748).
    - The countdown check compares `cl.dark.bg === '#232734'` and `cl.light.bg === '#d9dce3'` against `TC().border`. Read the v3 theme values (`src/state.ts` THEME) and use those.

  Files: `scripts/build-core.mjs`, `src/core/bar-close.ts`, `src/chart/countdown.ts`, `src/chart/chart.ts`, `src/chart/draw.ts`, `src/pages/dashboard/ChartBody.svelte`, `src/main/mt5.ts`, `src/main/types.ts`, `tests/unit/bar-close.test.js`, `tests/ui/run.js`.

  Verify: `npm test` (201 + the bar-close tests, all pass) and `npm run typecheck` clean. Commit `feat(chart): candle-close countdown under the last-price label (main chart + dashboard widgets)`.

- [ ] 2. **Data trust indicators (feature 2): spread, stale data, market closed.** Depends on 1 (draw.ts is already edited there).
  - Bring in the new files `src/core/data-trust.ts`, `src/app/data-trust.ts` and `tests/unit/data-trust.test.js`, and add `'data-trust'` to `NODE_ONLY`.
  - `src/app.ts`: add `import './app/data-trust';` after `./app/app-data`.
  - `src/ui/registry.ts`: add the `trust?` field.
  - `src/chart/draw.ts`: add `if (ui.trust) ui.trust.draw(W, H);` after the `ui.mtf` line in `redraw()`.
  - `src/app/app-bounce.ts`: add the trust note to the `checkBounce` title/body and to the `checkNewSignal` text.
  - `src/app/smart-alerts.ts`: add the `deliver()` hunk. Check that it applies on top of v3's 8b8c610 changes, and keep the FF opt-in code untouched.
  - `src/app/app-analysis.ts`: add `trustPayload()` and `dataTrust: trustPayload()` in `pushAnalysis`.
  - `src/ui/tabs/Analysis.svelte` and `src/ui/tabs/Bounce.svelte`: only the `note: ui.trust?.note()` field, the `ui` import and the two `.trust-note` blocks. The CI and back-test parts come in item 3.
  - `style.css`: append the `.trust-chip` and `.trust-note` rules.
  - Keep `S.refShown ? 'ref' : S.source` in `sourceInput()`. `S` is `Record<string, any>`, so this works before Job B lands and means B never has to edit `data-trust.ts`.

  Files: `scripts/build-core.mjs`, `src/core/data-trust.ts`, `src/app/data-trust.ts`, `src/app.ts`, `src/ui/registry.ts`, `src/chart/draw.ts`, `src/app/app-bounce.ts`, `src/app/smart-alerts.ts`, `src/app/app-analysis.ts`, `src/ui/tabs/Analysis.svelte`, `src/ui/tabs/Bounce.svelte`, `style.css`, `tests/unit/data-trust.test.js`.

  Verify: `npm test` (data-trust tests pass) and `npm run typecheck` clean. Commit `feat: data trust chip (spread vs median, tick age, market open/closed/weekend/holiday, source), gap markers, alerts say when prices are not live`.

- [ ] 3. **Honest back-test stats (feature 4): Wilson 95% CI, separate out-of-sample split, costs deducted.** Depends on 2 (`costs.ts` reads `ui.trust.medianSpread`).
  - Bring in the new files `src/core/backtest-stats.ts`, `src/ui/backtest/BacktestStats.svelte`, `src/ui/backtest/costs.ts` and `tests/unit/backtest-stats.test.js`, and add `'backtest-stats'` to `NODE_ONLY`.
  - Whole-file ports:
    - `src/core/analysis.ts`: the `basis`/`zoneConf` fields on `Signal`.
    - `src/core/bounce.ts`: `trades` on `BounceResult`, and the touch bar no longer counts as a win.
  - `src/ui/tabs/Analysis.svelte`: the `BT` import, the CI cells in the `row` snippet, the `data-prior` text, the footnote, and `<BacktestStats …>`.
  - `src/ui/tabs/Bounce.svelte`: the `BT` import, `wrText` in the card, the CI table, the note, and `<BacktestStats …>`.
  - `src/app/app-analysis.ts`: the `BT` and `resolveCosts` imports and the `backtest:` field in `pushAnalysis`.
  - `style.css`: append the `.bt*` and `.wr-ci` rules.
  - Behavior change to note: bounce win rates drop slightly, because the touch bar is no longer counted as a win. This is part of the "honest" feature.
  - Check that `tests/unit/analysis.test.js` and the bounce tests still pass. If a test pins an old win rate, update it only where the conservative touch-bar rule explains the difference, and say so in the commit message.

  Files: `scripts/build-core.mjs`, `src/core/backtest-stats.ts`, `src/core/analysis.ts`, `src/core/bounce.ts`, `src/ui/backtest/*`, `src/ui/tabs/Analysis.svelte`, `src/ui/tabs/Bounce.svelte`, `src/app/app-analysis.ts`, `style.css`, `tests/unit/backtest-stats.test.js`.

  Verify: `npm test` all pass, including the look-ahead tests in backtest-stats.test.js, and `npm run typecheck` clean. Commit `feat(analysis): honest back-test stats — n + Wilson 95% CI, in-sample / out-of-sample split, costs deducted, overfit flag`.

- [ ] 4. **MTF linking (feature 3): link groups A/B/C plus the HTF overlay.**
  - Bring in the new files `src/core/mtf-link.ts`, `src/chart/link.ts` and `tests/unit/mtf-link.test.js`, and add `'mtf-link'` to `NODE_ONLY`.
  - Whole-file ports: `src/chart/mtf.ts`, `src/pages/dashboard/Pop.svelte`, `src/pages/dashboard/index.ts`, `src/pages/dashboard/dashboard.css`.
  - `src/pages/dashboard/Widget.svelte`: imports, `bodyKeyL`, `cycleLink`, and the link chip and HTF tag on the header line. The file auto-merges with v3's 6-line change. Check that v3's edits stay.
  - `src/pages/dashboard/ChartBody.svelte`: the `linkChart(...)` call, `shownTimes`, the HTF price lines, `release(w.id + ':htf')` and `link.dispose()` in cleanup. Leave out B's `refOn` and `feed.src === 'ref'` parts.
  - `src/pages/dashboard/icons.ts`: add the `link` entry.
  - `src/app/icons.ts`: add `'link'` after `'upload'`.
  - `style.css`: append `#htf-btn.active` and the `.link-chip` rules.
  - The HTF overlay borrows dashboard feed slots (`acquire(..., 'main-htf'+k)`; `MAX = 6` in `model.svelte.ts`). Keep the WIP's warning log when the slots are full.
  - Mobile keeps hiding `#mtf-btn`, `#htf-btn` and `#link-btn` (`isMobile()` branch in mtf.ts).

  Files: as listed above.

  Verify: `npm test` (mtf-link tests pass) and `npm run typecheck` clean (svelte-check with `--fail-on-warnings`). Commit `feat(chart): link groups A/B/C (symbol, time range, crosshair across timeframes; main chart + dashboard widgets) and faded HTF zones overlay`.

- [ ] 5. **UI scenario for features 2–4, and full verification.**
  - Bring in `tests/ui/trader-scenario.js` (`git checkout c868931 -- tests/ui/trader-scenario.js`).
  - Insert `await require('./trader-scenario')({ A, check, sleep, reqs, walk, candles });` with the WIP comment line after the dashboard block's closing `}` (v3 line 772), before the accounts-scenario comment (773).
  - Make the gap-marker check (`data trust: 3 missing weekday bars …`) and any other fixture in trader-scenario that builds bar times from `Date.now()` independent of the run day. Anchor the fixture's last bar on a pinned weekday time (a Wednesday 12:00 UTC, like `JOURNAL_AT` in run.js), or compute the gap inside the last Monday–Thursday window. The test must pass on a Saturday, a Monday 00:30 and the 1st of a month. If the code path reads `Date.now()` for the weekend check (`findGaps` → `scheduledOpen`), pass the pinned time through the fixture's candles rather than mocking the clock.
  - Run the UI suite. If an unrelated v3 check fails, re-run 774bc43's suite in a scratch worktree to show whether the failure is pre-existing before touching anything. If a leftover Electron/test process or lock blocks the run, stop and report it. Do not kill processes you did not start.

  Files: `tests/ui/trader-scenario.js`, `tests/ui/run.js`.

  Verify, all from `$W`: `npm run typecheck` clean; `npm test` all pass; `npm run test:ui` passes with 0 FAIL and `desktop: no console errors` ok. The counts must be 208 + new checks; note them. Commit `test(ui): countdown, data trust, link groups, honest back-test scenarios`.

## Dropped from the WIP (do not port in Job A)

- `tests/ui/run.js` WIP hunks that only reflect the old base: moving the `layout: toolbar does not overlap side panel` block, moving the `accounts-scenario` require, and the `tools section` check text (v3 already has `!d.querySelector('#show-trader')`).
- `src/main/ipc.ts` / `src/main/preload.ts`: the WIP only reorders the `save-file` / `open-file` entries. That is a no-op.
- `src/pages/journal/*`: switching the journal money formatter to `fmtMoney`/`usdEq`. It is not one of the 8 features and changes journal display.
- Everything listed in Job B (indicators, reference prices, side panel, EA tick volume).

## Digest

- **Build and test commands.** `npm run typecheck` = `tsc -p tsconfig.json && tsc -p tsconfig.tools.json && svelte-check --fail-on-warnings`. `npm test` = `pretest: build:core` (esbuild `src/core/*.ts` → `gen/*.js`, the module list is in `scripts/build-core.mjs`), then `node --test tests/unit/*.test.js`. `npm run test:ui` = `build:renderer` (vite desktop) + `build:www` + `electron --no-sandbox tests/ui/run.js`; screenshots go to `tests/ui/out/` (gitignored).
- **Verified at 774bc43** in the integration worktree: `npm test` 201/201 pass and `npm run typecheck` clean (0 errors, 0 warnings). UI 208/208 per the brief; I did not re-run it.
- **Unit tests** load CommonJS from `gen/<name>.js` (for example `require('../../gen/pine-export.js')`), so every new core module must be in `NODE_ONLY`.
- **`scripts/build-core.mjs` line 13:** `export const NODE_ONLY = ['ea-version', 'mt5-protocol', 'drawings-io', 'pine-export', 'money', 'journal-insights', 'alert-rules', 'risk-rules', 'offline-sync', 'mt5-drawings'];` Append `'bar-close', 'data-trust', 'backtest-stats', 'mtf-link'`.
- **`src/chart/chart.ts`:**
  - Imports: lines 6–13 (`./custom`, `./indicators`, `./hooks` `{ chartHooks }`, `../app/icons`, `../app/app-core` without TZ, `type Candle`).
  - `displayData()` ends around line 61, followed by `buildMain()`: `if (main) { chart.removeSeries(main); … }` … `(main as LwSeries).setData(displayData()); refreshPriceLines();`.
  - The last line is `def({ main: [() => main], chart: [() => chart] });`.
  - Coverage: the countdown block in run.js and `bar-close.test.js`.
- **`src/chart/draw.ts`:**
  - Line 10: `import { buildIndicators, buildMain, chart, main } from './chart';`.
  - `redraw()` contains `if (ui.mtf) ui.mtf.drawOnMain(W);` followed by `drawAnalysis(W, H);`.
  - Line 475: `S.chartCfg = { up: '#26a69a', down: '#ef5350', grid: true, news: false, ...store.get('chartCfg', {}) };`.
  - The `cs-menu` markup has `cs-grid` followed by `cs-sess` and `cs-news` (calendarFeatures).
  - The keydown handler returns early on `altKey`.
- **`src/main/mt5.ts` around line 263:** v3's `status()` ends with `company: … || null });` and returns `{ id, start, stop, request, positions, deals, drawSync, drawClear, watch, … }`. Accounts get the status through `accountStatuses()` in main.ts (line 438 spreads `.status()`), so `offset` reaches `status.accounts[]` too.
- **`src/pages/dashboard/ChartBody.svelte`:**
  - Lines 1–10 are imports: `onMount` on line 5, then `chartThemeOptions`, feeds, and `MAX, guessDigits, quote, type WidgetCfg`.
  - `onMount` creates `ch`/`ser`; `update()` at around line 33; `const f = acquire(...)`; `if (!f) msg = …`; `if (f && f.candles.length) update(f, true);`; `let first`; `theme.subscribe`; and the `return () => {…}` cleanup.
- **`src/pages/dashboard/model.svelte.ts`:** `WidgetCfg.opts` is `Record<string, any>` (so `link`/`htf` need no type change), and `MAX = 6` feed slots.
- **`tests/ui/run.js` anchors** (v3 line numbers):
  - 191: `await A.shot('analysis');`
  - 748: `check('dashboard: chart widgets get their own candles', …)`
  - 772: `}` (end of the dashboard block)
  - 774: accounts-scenario require
  - 1048: `check('desktop: no console errors', …)`
- **Ports:** `accounts-scenario` uses random ports 21000–23000, so parallel runs of the three jobs normally do not collide. Each run uses its own temporary `userData`.
