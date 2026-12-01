# Job B plan: features 5–7 (indicator picker, reference prices, side-panel polish)

Worktree: `/Users/anuwat.t/_private/trader-tacking/.worktrees/v3-fixes-port-b` (branch `port/v3-fixes-job-b`, base 774bc43).
- Use absolute paths or `git -C <worktree>`. A relative path run from the parent workspace lands in the user's `main` checkout.
- Commit locally after each item and never push.
- Jobs A and C run in parallel from the same base. Integration merges them in the order A → B → C.

## What the exploration found

- **What the real WIP diff is.** 19e2bbd (the indicator library: 105 defs, `get/label/normalize/compute/search/CATEGORIES/hasVolume/heikinAshi`), 4646aa0 and 9d0161f are already in v3. 821ed4f is not in v3, and v3 has its replacement 8b8c610. So the real WIP diff is `git diff 821ed4f c868931`. Do not port 821ed4f.
- **v3 still shows the old indicator list.** v3's `src/chart/chart.ts` still builds the old 11 built-ins from `IND.DEFS` in `src/chart/indicators.ts`. That covers the menu (`openIndicatorMenu`), the legend, `editIndicator`, `buildIndicators` and `updateIndicators`. The WIP moves all of this into `src/chart/ind-chart.ts` and `src/chart/ind-model.ts`, plus `IndicatorPicker.svelte` and `IndicatorSettings.svelte`.
- **WIP gap: indicators test not wired.** `tests/ui/indicators-scenario.js` exists in the WIP but is never required by `tests/ui/run.js`. It has to be wired.
- **WIP behavior change: per-symbol indicator lists.** The WIP keeps a separate list per symbol (`inds@<SYMBOL>`), with "save as default" (`inds.default`) and `ensureSymbol()` on every build. v3 keeps one list for all symbols (store key `'inds'`, `src/state.ts:67-78`). The brief only asks for the picker. This plan keeps one list for all symbols and drops per-symbol storage and "save as default". Reasons:
  - Existing behavior stays the same: an indicator added on XAUUSD still shows on EURUSD.
  - `tests/ui/upgrade-scenario.js` keeps passing unchanged. It expects 12 indicators with their saved ids, 6 panes, 22 series, none empty, and the same list after a restart and after a backup restore.
  - The `state.ts` cleanup of the old default list still works.
  - Kept from the WIP: per-indicator-type defaults (`inds.typeDefaults`, "บันทึกเป็นค่าเริ่มต้นของตัวนี้"), favourites (`inds.fav`) and recently used (`inds.recent`). These are additive and do not change what a chart shows.
- **Donchian gains a line.** The library's `donchian` has 3 outputs (`up`, `mid`, `lo`); the old built-in had 2 (`up`, `lo`). All other old ids have the same output keys. Without a fix, an upgraded chart would gain a Donchian middle line and the series count in upgrade-scenario would change. The migration must switch `mid` off (`off: { mid: true }`) for lists migrated from the old format, so upgraded charts look the same.
- **Side panel: what d4fc7d0 already covers.** d4fc7d0 (merged via 675d633) is CSS only, in `positions.css`. It restyled the MT5 orders card:
  - `.pos-h`, `.pos-h b`, `.pos-ro`/`.pos-acc` pills
  - the `.pos-acct` values, `.pos-cur`, the `.pos-risk` cards, the risk bar, `.pos-t td` padding
  - the positions of the toasts and the risk banner

  The WIP's `src/ui/tabs/side-panel.css` restyles the same `.pos-h b`, `.pos-acct` (a grid instead of the flex from d4fc7d0) and `.pos-risk` rules. Those are dropped so d4fc7d0's look stays.
  
  Not covered by d4fc7d0, so still to do:
  - watchlist (one row per broker symbol, no-data states, flash fade, sticky header)
  - alert form and list
  - orders empty-history state and options row
  - section header icons
  - news teaser clamp
  - footer
- **EA tick volume.** v3's EA is 1.07, build 107 (caps include `"draw"`). The WIP added tick volume at 1.06, so it has to land as **1.08 / 108** on top of v3.
- **merge-tree conflicts this job resolves.** `git merge-tree --write-tree --merge-base=821ed4f 774bc43 c868931` conflicts in these B files: `mt5/PriceTrackerBridge.mq5`, `src/ui/tabs/Positions.svelte`, `tests/unit/ea-update.test.js` and `tests/ui/run.js`. All other B files apply cleanly.
- **Hosts the reference feed uses.** It calls the same Binance hosts as the Demo source. `data-api.binance.vision` is already in `FETCH_HOSTS` (`src/main/main.ts:894`), and `wss://data-stream.binance.vision` is already used by `src/app/extras.ts`. No main-process change is needed.
- **Icons.** All icon names B uses already exist in `src/app/icons.ts`, so B does not edit that file: wallet, clock, circle-dashed, copy, trash-2, arrow-up, arrow-down, triangle-alert, activity, list, bell, plug, star, search, rotate-ccw.

## Porting method

```
W=/Users/anuwat.t/_private/trader-tacking/.worktrees/v3-fixes-port-b
git -C $W checkout c868931 -- <new file paths>
git -C $W diff 821ed4f c868931 -- <file> > /tmp/b.patch && git -C $W apply -3 /tmp/b.patch   # whole-file ports
git -C $W diff 821ed4f c868931 -- <file>     # split files: read the hunk, hand-apply only B's hunks
```

## Files shared with other jobs: keep your edits there small

| File | Other job | Rule for B |
|---|---|---|
| `src/chart/chart.ts` | A adds countdown: new import statements after line 13, a `countdown` const after `displayData()`, detach/attach in `buildMain()`, an extra `def` line | Change only what the extraction needs: the `./custom` / `./indicators` import lines (6–7), add the `./ind-chart` import, the re-export lines, delete the `Ind`/`Script`/`IndSeries` types and the indicator block (lines 84–268 plus the `indSeries`/`customOut` declarations), and add `initIndicators({...})` before the `// tests / devtools` comment. **Do not** edit the `./hooks` import, the `../app/app-core` import line or the `def(...)` line. Leaving unused imports there is fine (no `noUnusedLocals`). |
| `src/app.ts` | A adds `./app/data-trust` after `./app/app-data`; C adds `./app/layout` after `./app/ui` | Add only `import './app/ref-feed';` after `import './app/extras';`. |
| `src/ui/registry.ts` | A adds `trust?` after `alerts?` | Add `ref?` after `headlines?`. |
| `src/app/app-analysis.ts` | A adds imports at the top and `dataTrust`/`backtest` in `pushAnalysis` | Only the `runAnalysis` line `if (!S.refShown) { pushAnalysis(); ui.bounce?.checkNewSignal(); ui.alerts?.onBar(); }` and its comment. |
| `src/app/app-bounce.ts` | A changes the title/body lines in `checkBounce` and the `text` line in `checkNewSignal` | Only `runBounce`'s `q` line (`!S.refShown`) and the first line of `checkBounce` (`|| S.refShown`). |
| `src/main/mt5.ts`, `src/main/types.ts` | A adds `offset` to `status()` / `Mt5Status` | Only `candlesOf` (volume) and `WireCandle.volume`. |
| `src/pages/dashboard/ChartBody.svelte` | A: countdown, link, HTF, `feedNow`, `shownTimes`, cleanup line; C: one import after line 5 and one line after `if (f && f.candles.length) update(f, true);` | Only: `refOn` in the `let msg…` state line, `const q = feed.src === 'ref' ? null : quote(o.symbol)` in `head()`, `refOn = feed.src === 'ref'` in `update()` (add it as its own statement before `msgHidden = true`), and the `wd-ref` badge appended to the markup line. |
| `index.html` | C adds a `<link>` after `text-tools.css` and a Layout dropdown before `#full` in `#tb-end` | Add the `side-panel.css` link after the `dashboard.css` line, plus the `#tab-market` header-icon and alert-input changes. Nothing else. |
| `tests/ui/run.js` | A: countdown block after line 191, a dashboard check after 748, a trader-scenario require after 772; C: a require between 417/418 and one after `A.w.destroy();` (1049) | Only: the `fetch-json` handler (line 72), and three requires (indicators, ref, side-panel) inserted together just before `check('desktop: no console errors'` (1048). Put the reference test in its own file (see item 2). |

## Items

- [ ] 1. **Indicator picker UI for the library (feature 5).**
  - New files: `src/chart/ind-chart.ts`, `src/chart/ind-model.ts`, `src/chart/ind.css`, `src/ui/indicators/IndicatorPicker.svelte`, `src/ui/indicators/IndicatorSettings.svelte`, `tests/unit/pine-indicators.test.js`.
  - Whole-file ports: `src/chart/indicators.ts` (keeps only `heikinAshi`, now from the library), `src/chart/analysis-overlay.ts` (draws markers and profiles through `indOverlay()`), `src/chart/drawings-transfer.ts` (Pine export of chart indicators), `src/core/pine-export.ts`, `src/main/api.ts` (`indicator` in the endpoint list), `src/mcp/price-tracker-mcp.ts` (`get_indicator`), `tests/unit/mcp.test.js`.
  - Split ports:
    - `src/chart/chart.ts`: see the table.
    - `src/app/claude-bridge.ts`: the `indicatorValues` import, `indicatorsOnChart` in `analysis()`, the `indicator:` command. Not the `S.refShown` candles note, which is item 2.
    - `src/app/app-data.ts`: the `toCandle` volume hunk only.
  - Adaptations to v3:
    - **One list for all symbols.** In `ind-model.ts`:
      - `loadFor(store)` returns `migrateList(store.get('inds', []))`.
      - The one-time migration step runs when `inds.v < 2`. It migrates the old list in place, applies the `OLD_OUTPUTS` fix below, saves `'inds'`, and sets `inds.v = 2`.
      - `saveFor(store, list)` writes `'inds'`.
      - Remove `saveDefault`, `KEY`, and the `'inds.default'` handling.

      In `ind-chart.ts`:
      - Remove `loadedSymbol` / `ensureSymbol()` and the `onChartEvent('load', …loadedSymbol…)` rebuild.
      - Load the list once in `initIndicators()`.
      - The pane-size key becomes the constant `'inds.panes'`.
      - Remove `saveDefault` / `loadDefault` from the picker API.

      In `IndicatorPicker.svelte`, remove the `[data-act=save-default]` / load-default buttons.

      Keep `saveTypeDefault`, `touchRecent`, `toggleFav` and the settings button "บันทึกเป็นค่าเริ่มต้นของตัวนี้".
    - **Keep the look of migrated lists.** Add `OLD_OUTPUTS: Record<string, string[]> = { donchian: ['up', 'lo'] }` to `ind-model.ts`. When migrating the old v2.16 shape (only in the `inds.v < 2` step), set `off[key] = true` for every library output that is not in the old list. This keeps the Donchian middle line off. The WIP's `OLD_PARAMS` Keltner mapping stays.
    - Check that `src/state.ts` lines 67–68 (dropping the old `ema 50 / sma 200` default) still run before `ind-model` reads `'inds'`. They run when state.ts is evaluated, so they do.
    - **Tick volume end to end.** The volume indicators need it. Apply each step:
      - `mt5/PriceTrackerBridge.mq5`: resolve the conflict to `#property version "1.08"` (comment `1.08 -> 108`). Keep v3's description ("…Never trades. Can draw the app's lines as PTD_ chart objects."). The hello gets `"build":108` and keeps `"draw"` in caps. Apply the `BarJson` 6th field `(long)r.tick_volume`.
      - `src/core/mt5-protocol.ts`: `WireBar` gets the optional 6th element.
      - `src/main/mt5.ts`: `candlesOf` passes `volume: b[5]`.
      - `src/main/types.ts`: add `WireCandle.volume?`.
      - `tests/unit/ea-update.test.js`: resolve to `assert.equal(b, 108)` and add the `tick_volume` assert.
      - Check `tests/unit/mt5-drawings.test.js` / `mt5-auto.test.js` for a pinned build 107 and update them the same way if needed.
      - EA self-update on real terminals is out of scope. List it as untested.
  - UI test:
    - Port `tests/ui/indicators-scenario.js`.
    - Replace the two checks `indicators: saved per symbol…` and `"save as default" seeds new symbols` with one check: `indicators: one list for all symbols — switching symbol keeps the same indicators`.
    - Keep the migration check, but feed the old list through `PT.store.set('inds', …); PT.store.set('inds.v', 0)` plus a re-init hook, e.g. `PT.IND_CHART.reload()` added to the `def`. Assert that Donchian `mid` is off.
    - Add `await require('./indicators-scenario')({ A, ipcMain, check, sleep });` just before `check('desktop: no console errors'` (run.js line 1048).
    - Make sure the existing mobile checks at run.js lines 1095–1096 (`#msheet #ind-menu`, back returns it to `.dropdown #ind-menu`) still pass, and that `tests/ui/upgrade-scenario.js` passes **unchanged**.

  Files: the paths listed above plus `src/app/app-data.ts`, `src/app/claude-bridge.ts`, `src/chart/chart.ts`, `tests/ui/run.js`.

  Verify: `npm test` passes (pine-indicators, mcp and ea-update included). `npm run typecheck` is clean. `npm run test:ui` shows the indicators-scenario checks, the upgrade-scenario checks and `desktop: no console errors` all ok. Commit: `feat(indicators): picker, settings dialog, panes and legend for the 105-indicator library; one list for all symbols as before; EA 1.08 sends tick volume; get_indicator for Claude`.

- [ ] 2. **Reference prices when MT5 is closed (feature 6).** This is opt-in and off by default.
  - New files: `src/app/ref-feed.ts`, `src/ui/settings/RefPriceToggle.svelte`.
  - Split ports:
    - `src/app.ts`: the import after `./app/extras`.
    - `src/ui/registry.ts`: `ref?`.
    - `src/app/app-data.ts`: `chartReq` and its use in `loadChart` / `loadMore`, plus the `pushChartData` guard.
    - `src/app/app-analysis.ts` and `src/app/app-bounce.ts`: the `S.refShown` guards (see the table).
    - `src/app/claude-bridge.ts`: the candles note.
    - `src/pages/dashboard/feeds.ts`: whole file.
    - `src/pages/dashboard/ChartBody.svelte`: the ref parts only.
    - `src/ui/settings/Settings.svelte`: the import plus `{#if caps.mt5}<RefPriceToggle />{/if}` after the `ea-auto-note` paragraph. It auto-merges with v3's +36 lines; check the placement.
    - `src/ui/tabs/Positions.svelte`: resolve the conflict. Keep v3's import line (`fmtMoney, creditOf, realEquity, usdEquivalent, fmtPct, signCls`), then add `import { conn } from '../../state';`. Place the `pos-stale` `{#if $conn.mt5 && $conn.mt5.connected === false}…{/if}` block **after** v3's two `{@const cr …}` / `{@const fl …}` lines. Keep v3's `pos-acct` markup (credit, `eq(…, false)`).
  - **Privacy text.** The app now calls Binance while MT5 is closed if the user opts in. Update the Demo line in `src/ui/legal/content.ts` (section 3) and `site/privacy.html:108` to `ราคา Demo และราคาอ้างอิงเมื่อ MT5 ปิด (เฉพาะเมื่อคุณเปิดเอง ค่าเริ่มต้นปิด): Binance public market data (data-api.binance.vision)`. Also add a bullet to section 4 (ฟีเจอร์ที่คุณเปิดเองเท่านั้น) in both files.
  - UI test:
    - Change run.js line 72's `fetch-json` handler to the WIP version: return `globalThis.__klines` for `binance.vision/api/v3/klines` and record `__refUrl`. Keep v3's `__calFetches` counting exactly as it is, because the FF opt-in tests rely on it.
    - Move the WIP's reference block into a new `tests/ui/ref-scenario.js`. Export `async ({ A, send, check, sleep, reqs })`, using the desktop window `A`, which must still be open.
    - The WIP placed this block after the mobile block, where `A` is already destroyed (`A.w.destroy()` at 1049). That is a WIP bug, because the block uses `js`/`send` of `A`. Instead, require it just before `check('desktop: no console errors'` (1048), right after the indicators require. Then the one-line insertion point near 1135 from the table is not needed.
    - At the end, restore the state the next checks expect: `PT.REF.set(false)`, symbol `XAUUSD`, and a status with MT5 connected, as the WIP block does.

  Files: `src/app/ref-feed.ts`, `src/ui/settings/RefPriceToggle.svelte`, `src/ui/settings/Settings.svelte`, `src/app.ts`, `src/ui/registry.ts`, `src/app/app-data.ts`, `src/app/app-analysis.ts`, `src/app/app-bounce.ts`, `src/app/claude-bridge.ts`, `src/pages/dashboard/feeds.ts`, `src/pages/dashboard/ChartBody.svelte`, `src/ui/tabs/Positions.svelte`, `src/ui/legal/content.ts`, `site/privacy.html`, `tests/ui/ref-scenario.js`, `tests/ui/run.js`.

  Verify: `npm run typecheck` is clean. `npm run test:ui` passes all `reference:` checks: off by default, gold/forex show "ไม่มีราคาอ้างอิง", BTC shows Binance candles with the badge, quotes are never written, and MT5 coming back reloads the broker candles. The FF opt-in checks (`__calFetches`) are still ok. Commit: `feat: reference prices (Binance, crypto only) on the chart while MT5 is closed — opt-in, badged, chart-only; privacy text`.

- [ ] 3. **Right-hand side panel polish (feature 7): only what d4fc7d0 did not do.**
  - New files: `src/ui/tabs/side-panel.css`, `src/ui/tabs/wl-symbols.ts`, `tests/ui/side-panel-scenario.js`.
  - Whole-file ports: `src/ui/tabs/Watchlist.svelte`, `src/ui/tabs/Alerts.svelte`, `src/ui/tabs/market-view.ts`.
  - Split ports:
    - `index.html`: the stylesheet link, the `list` / `bell` / `plug` header icons, and the alert-input placeholder / `autocomplete` / `aria-label`.
    - `src/ui/tabs/Positions.svelte`: the `wallet` icon in `.pos-h`, and the `pos-hempty` history empty state.
    - `src/app/app-data.ts`: the `wlStatus` / `duplicateOf` / `sameAs` imports, the add-form duplicate check, `wlStatus(st)` in `onStatus`, the `sameAs` guard on the MT5 alt-name switch, and `renderAlerts()` passing all alerts.
  - **Trim `side-panel.css`.** Delete these rules, because d4fc7d0's `positions.css` (lines 100–131) already styles them:
    - `#positions-panel .pos-h b { font-size: 12.5px }`
    - the `#positions-panel .pos-acct { display: grid … }` block
    - `.pos-acct > span`, `.pos-acct b`, `.pos-acct .pos-cur`
    - `#positions-panel .pos-risk { … }`

    In the shared header rule, also remove `#positions-panel .pos-h` from the selector list `#tab-market .panel-h, #positions-panel .pos-h { display:flex … }`, so d4fc7d0's header border and padding stay.

    Keep `#positions-panel .pos-h > .ic` (the new icon), `.pos-t td { border-top-color }`, `.pos-opts`, `.pos-hist`, `.pos-sum`, `.pos-empty`, `.pos-hempty*` and every non-positions rule.
  - Check that the toast and risk-banner rules from d4fc7d0 (`positions.css` lines 133–142) are unchanged.
  - UI test: add `await require('./side-panel-scenario')({ A, ipcMain, check, sleep });` right after the indicators and ref requires, before `check('desktop: no console errors'`.
    - Its `orders:` check must assert d4fc7d0's look stays. Add a check that `getComputedStyle(.pos-acct).display` is `flex` (positions.css) rather than `grid`.
    - Take a screenshot `side-panel` to `tests/ui/out/`.

  Files: `index.html`, `src/ui/tabs/side-panel.css`, `src/ui/tabs/wl-symbols.ts`, `src/ui/tabs/Watchlist.svelte`, `src/ui/tabs/Alerts.svelte`, `src/ui/tabs/market-view.ts`, `src/ui/tabs/Positions.svelte`, `src/app/app-data.ts`, `tests/ui/side-panel-scenario.js`, `tests/ui/run.js`.

  Verify: `npm run typecheck` is clean. `npm run test:ui` passes the side-panel checks. The existing `icons:` check (no unknown `[data-icon]`) and the `layout: toolbar does not overlap side panel` check are still ok. Commit: `feat(side panel): one watchlist row per broker symbol, no-data states, calm bid flash, alert form/list, orders empty state — on top of the d4fc7d0 card styling`.

- [ ] 4. **Full verification.** Run all three commands in `$W`: `npm run typecheck`, `npm test` and `npm run test:ui`.
  - If a check fails that this job did not touch, run the same suite at 774bc43 in a scratch worktree, then record whether the failure is pre-existing, with the failing line.
  - If a leftover Electron or test process or a lock blocks the run, stop and report it. Do not kill it.
  - Record the pass counts in the last commit message or in the job's report.

## Dropped from the WIP, and why

- Per-symbol indicator lists and the "save as default list" (`inds@<SYMBOL>`, `inds.default`). They change existing v3 behavior (one list for all symbols), and the brief does not ask for them.
- The `side-panel.css` rules for `.pos-h b`, `.pos-acct` and `.pos-risk`, because d4fc7d0 already covers them with a different design.
- The `src/main/ipc.ts` / `preload.ts` reorder, which is a no-op.
- The `src/pages/journal/*` money formatter change, which is not one of the 8 features.
- The WIP's placement of the reference test after `A.w.destroy()`, which was a bug.
- The WIP's run.js hunks that only reflect the old base: the moved layout block, the moved accounts-scenario require, and the tools-section text.

## Digest

- **Commands.**
  - `npm run typecheck` runs tsc (two projects) plus `svelte-check --fail-on-warnings`.
  - `npm test` runs `build:core` (`gen/`) and then `node --test tests/unit/*.test.js`.
  - `npm run test:ui` runs `build:renderer`, `build:www` and `electron tests/ui/run.js`. Screenshots go to `tests/ui/out/`.
  - Verified at 774bc43: `npm test` 201/201 and `npm run typecheck` clean. UI 208/208 is from the brief.
- **`gen/indicators.js` facts, read with node.**
  - The library has 105 defs (`ALL.length`).
  - Outputs: `sma`/`ema`/`wma`/`rsi`/`atr`/`cci` have `v`; `bb`/`keltner` have `up`/`mid`/`lo`; `donchian` has `up`/`mid`/`lo`, where the old built-in had `up`/`lo`; `macd` has `macd`/`sig`/`hist`; `stoch` has `k`/`d`.
  - Placement: `rsi`/`macd`/`stoch`/`atr`/`cci` are `pane`; the others are `overlay`.
  - Exports: `ALL`, `BY_ID`, `CATEGORIES`, `byCategory`, `compute`, `count`, `defaults`, `get`, `hasVolume`, `heikinAshi`, `label`, `normalize`, `offsetOf`, `search`, `valuesAt`.
- **`src/chart/chart.ts` (v3).**
  - Line 7 is `import { IND, type IndicatorDef, type Point } from './indicators';`.
  - Lines 20–24 hold the `Ind`/`Script`/`IndSeries` types.
  - Lines 53–54 hold `indSeries` and `customOut`.
  - Lines 84–268 hold indName, runCustom, buildIndicators, updateIndicators, setSeries, renderLegend, the legend click, editIndicator, addIndicator, openIndicatorMenu, closeMenus, the `ind-btn` onclick and the document click.
  - Line 312 is in `sc-save`: `store.set('inds', S.inds)`. This stays valid with the single `'inds'` key.
  - `mobile.ts` imports `openIndicatorMenu` from `../chart/chart`; keep the re-export.
- **`src/state.ts:67-78`.** `inds` is read from `store.get('inds', [])`, and the old `ema50/sma200` default list is dropped.
- **`tests/ui/upgrade-scenario.js:33-47`.**
  - It expects 12 inds as `type:id` with the order `sma,ema,wma,bb,donchian,keltner,rsi,macd,stoch,atr,cci,custom…`.
  - It expects 6 panes, 22 series, `empty === 0` and `legend > 20`.
  - After a restart it expects 12 again; after the backup restore it expects 12.
- **`mt5/PriceTrackerBridge.mq5` (v3).** Line 28 is `#property version "1.07"`. The hello at line 201 has `"build":107,"caps":[…,"draw"]`. `BarJson` returns 5 fields.
- **`tests/unit/ea-update.test.js:8`** has `assert.equal(b, 107);`.
- **`src/ui/tabs/Positions.svelte` (v3).**
  - Line 8 imports `creditOf, realEquity`.
  - The non-"all" branch starts with `{@const cr = creditOf(a)}{@const fl = …}`, then the `pos-acct` row with a credit span.
- **`positions.css` lines 100–142** are d4fc7d0's rules. See the list in "What the exploration found".
- **`tests/ui/run.js` (v3).**
  - Line 72 is the `fetch-json` handler, which counts `__calFetches` for the faireconomy URL.
  - Line 1046 closes the Pine block, line 1048 is `check('desktop: no console errors'`, line 1049 is `A.w.destroy()`, and lines 1095–1096 are the mobile indicator-sheet checks.
- **`src/main/main.ts:894`.** `FETCH_HOSTS` includes `data-api.binance.vision`.
- **`src/ui/legal/content.ts:36` and `site/privacy.html:108`.** Both have the Demo/Binance line.
