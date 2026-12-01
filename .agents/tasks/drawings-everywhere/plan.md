# Implementation Plan: drawings everywhere

Worktree: `/Users/anuwat.t/_private/trader-tacking/.worktrees/drawings-everywhere` (branch `feat/drawings-everywhere`, base 6dfb195 = origin/feat/v3-fixes). Every path below is relative to that worktree. Run git as `git -C <worktree>`. The worktree has no `node_modules`, so run `npm ci` in it once before anything else.

Commands: `npm run typecheck` (tsc ×2 + `svelte-check --fail-on-warnings`), `npm test` (pretest = `build:core`, then `node --test tests/unit/*.test.js`), `npm run test:ui` (vite build + www build + Electron `tests/ui/run.js`; screenshots go to `tests/ui/out/`). The UI check `pine: Copy …` (the clipboard check around run.js:1080) is known to fail on this machine and also fails at 6dfb195. That failure is acceptable.

## What already exists

- **2a, the eye icon** (`#t-hide`, `src/chart/draw.ts` `buildToolbar`): it does hide/show all drawings, but only on the main chart. It flips `S.hidden` (always `false` at start, never stored), clears the selection, swaps the icon to `eyeOff` and adds class `on`. `redraw()` skips drawings and `hitTest()` returns null while it is set. Its tooltip is a fixed "ซ่อน/แสดงรูปวาด". Widgets don't draw any drawings. Nothing else on screen says that drawings are hidden.
- **2b**: there is no per-drawing hide. The object tree (`renderLayers`) only has a colour picker and a delete button. The delete button respects the lock.
- **3b, "แก้ไขเลย์เอาต์"** (`src/pages/dashboard/Dashboard.svelte`): this exists and works. It toggles `dash.editing`. In edit mode the `.wd-drag` grip (drag to reorder) and the `.wd-rs` corner (resize, desktop only) appear. Phones get ↑/↓ buttons instead. Reordering has a UI test (run.js "dashboard: drag & drop reorders…"). Resizing has no test. The button has no tooltip, and nothing explains the grip and corner, which stay hidden until you enter edit mode.
- **Drawing store**: `drawings:<symbol>` in localStorage. There is one list per symbol shared by every timeframe. Point times are chart times (UTC + TZ), the same time space as the dashboard feed candles (`toCandle` adds TZ in both).

## Decisions

- **MT5 sync (open point): keep the current behaviour unchanged.** `mapDrawings` ignores the new `hidden` flag, so hidden drawings are still sent and stay on MT5. Hiding one drawing or all of them never deletes anything there, and because `signature()` is built from the mapped objects only, toggling hidden does not trigger a re-send. Pushing still covers only the main chart's symbol, as today. A unit test pins this behaviour.
- **Sync model**: one in-memory change bus in `src/chart/drawings.ts` (`saveDrawingsFor(sym, list, from)` writes the store and notifies). The main chart and every widget layer reload that symbol's list when another chart saves it. Changes sync when they are committed (drop after a drag, add, delete, hide, colour). Positions don't stream while the mouse is still moving. When an external change reaches the main chart, it pushes an undo snapshot first, so Ctrl/⌘+Z on the main chart can revert a change made on a widget.
- **Hide-all state** stays session-only, as today (`S.hidden`, not persisted). It is now shared by the main chart and all widgets through `setAllHidden()`. Per-drawing `hidden: true` is stored on the drawing, so it persists and syncs.
- **Lock**: the global `S.locked` applies on widgets too. Selecting and hiding are allowed while locked. Moving, deleting and editing are not.
- **Widget rendering** reuses the main chart's `renderDrawing`, `hitTest` and drag code by putting overlay.ts behind a swappable "overlay context" (`withOverlay(ctx, fn)`). Widgets reach draw.ts only through `chartHooks` (src/chart/hooks.ts), the existing pattern that avoids import cycles. Copying the renderer for 15 drawing types was rejected.
- **Creating drawings on a widget** works for the click tools taken from the left toolbar: hline, vline, trend, ray, channel, fib, fibext, rect, long, short, arrowUp, arrowDown. Text, callout, brush, measure and alert stay main-chart only. On a widget they show the Thai hint "เครื่องมือนี้ใช้ได้บนกราฟหลัก — กดชื่อ symbol เพื่อเปิด". The report lists this as partial for "added on any chart".
- **BTCUSD zero bars**: every price that becomes a candle must be finite and > 0. History is already filtered by `valid()`. The paths with no guard are the forming candle built from the live quote (dashboard `tickFeeds` and main `tickToCandle`): a quote with `bid` 0 or missing creates bars at 0 and pulls `last.low` to 0. The shared feed cache and `ser.setData` / `ser.update` also have no final guard. Reproduction comes first (item 1). No outlier or price-jump rule is added.

## Steps

- [ ] 1. Reproduce the BTCUSD 1H zero-bar bug before changing code.
      Run `npm ci`, then add `tests/ui/zero-bars-scenario.js` (called from run.js right after `trader-scenario`) that:
      - adds a `BTCUSD` 1H chart widget and answers its `w*` request with `walk(400, 3600, …)` candles ending at 96,800;
      - sends `quotes` for BTCUSD with `bid: 0` (and once with `bid: null`) at the current time, then a valid 96,800 quote;
      - also answers a history that contains a few rows with 0 or "" prices;
      - checks that every bar in the widget's data is > 0 and that the price axis minimum is above 80,000.
      Extend `PT.DASH.feeds()` (pages/dashboard/index.ts) with `min` (lowest low) for the check. Run it against unfixed code, confirm which input reproduces the screenshot, and record it in FEAT-001 `findings`. The expected culprit is the quote-built forming candle in `tickFeeds`.
      Files: tests/ui/zero-bars-scenario.js, tests/ui/run.js, src/pages/dashboard/index.ts
      Verify: `npm run test:ui`. The new checks FAIL before item 2, which reproduces the bug. Everything else matches baseline.

- [ ] 2. Fix: never create, keep or draw a zero or invalid bar.
      Add `src/core/candles.ts` (add `'candles'` to `NODE_ONLY` in scripts/build-core.mjs) with:
      - `isValidBar(c)`, the same rule as app-data's `valid`: finite time, and open, high, low and close all finite and > 0;
      - `cleanBars(arr)`;
      - `validPrice(v)`, true when v is finite and > 0;
      - `mergeQuote(bars, bid, tSec, sec, tz)`, the pure form of `tickFeeds`' forming-candle logic. It returns false and changes nothing when the bid is invalid.
      Then use them:
      - app-data `valid` = `isValidBar`;
      - `tickToCandle` returns early unless `validPrice(q.bid)`;
      - feeds.ts `tickFeeds` uses `mergeQuote`, `upsert` rejects invalid bars, and `acquire` cleans cached candles;
      - ChartBody `update` passes `cleanBars(...)` to `setData` and skips `ser.update` for an invalid bar.
      Add `tests/unit/candles.test.js`.
      Files: src/core/candles.ts, scripts/build-core.mjs, src/app/app-data.ts, src/pages/dashboard/feeds.ts, src/pages/dashboard/ChartBody.svelte, tests/unit/candles.test.js
      Verify: `npm test` passes, including candles.test.js. `npm run test:ui` passes the item 1 checks. `npm run typecheck` is clean.

- [ ] 3. Drawing state core: per-drawing `hidden`, the change bus, shared hide-all, and the MT5 decision.
      - Add `hidden?: boolean` to `Drawing` (src/chart/types.ts).
      - Add `src/core/drawing-ops.ts` (NODE_ONLY `'drawing-ops'`) with `isShown(d, allHidden)`, `setHidden(list, id, on)` (returns a new list), `hiddenCount(list)` and `allowed(op, locked)` (op = 'select'|'hide'|'move'|'edit'|'delete'; while locked only select and hide pass).
      - Extend `src/chart/drawings.ts` with `loadDrawingsFor(sym)`, `saveDrawingsFor(sym, list, from)`, `onDrawingsChange(cb)`, `allHidden()`, `setAllHidden(v)` (owns `S.hidden` and notifies) and `onVisibilityChange(cb)`. `saveDrawings()` becomes `saveDrawingsFor(S.symbol, drawings, 'main')`. Expose them through `def()` for tests.
      - Route the direct store writes in src/app/learn.ts:329 and src/chart/drawings-transfer.ts:77 through `saveDrawingsFor`.
      - In src/core/mt5-drawings.ts, add only a comment that `hidden` is deliberately ignored.
      - Add `tests/unit/drawing-ops.test.js`. In tests/unit/mt5-drawings.test.js, add a test that a drawing with `hidden: true` is still in `objs` and gives the same `signature`.
      Files: src/chart/types.ts, src/core/drawing-ops.ts, scripts/build-core.mjs, src/chart/drawings.ts, src/app/learn.ts, src/chart/drawings-transfer.ts, src/core/mt5-drawings.ts, tests/unit/drawing-ops.test.js, tests/unit/mt5-drawings.test.js
      Verify: `npm test` passes. `npm run typecheck` is clean.

- [ ] 4. Main chart: hide one drawing, a clearer eye button, and external changes (depends on 3).
      In src/chart/draw.ts:
      - `redraw` and `hitTest` skip drawings for which `!isShown(d, false)`;
      - `#t-hide` calls `setAllHidden`, with title `S.hidden ? 'แสดงรูปวาดทั้งหมด (ตอนนี้ซ่อนอยู่)' : 'ซ่อนรูปวาดทั้งหมด'` and `aria-pressed`;
      - while hidden, a chip `#draw-hidden-chip` sits in `#chart-wrap` with the text "ซ่อนรูปวาดอยู่ · กดเพื่อแสดง" and shows the drawings again when clicked;
      - every object-tree row gets an eye button `data-vis` with the title "ซ่อนรูปวาดนี้" / "แสดงรูปวาดนี้". It works while locked. Hidden rows are dimmed and tagged "(ซ่อนอยู่)". The header shows the hidden count and a "แสดงทั้งหมด" button;
      - subscribe to `onDrawingsChange`: when `sym === S.symbol && from !== 'main'`, call `pushHistory()`, reload the normalized list, clear `S.selected` if it is now out of range or hidden, then `renderLayers()` and `view.dirty = true`;
      - `onVisibilityChange` rebuilds the toolbar.
      In src/chart/text-tools.ts `buildBar`, add a "ซ่อน" button (eye-off icon + label) that hides the selected drawing and toasts "ซ่อนรูปวาดแล้ว — แสดงอีกครั้งได้ที่ รายการรูปวาด (Object tree)".
      Add the chip and row styles to style.css next to the existing `#layers-pop` and `.lp-lock` rules.
      Add `tests/ui/drawings-scenario.js` part `main` (called from run.js after the text-tools block), covering:
      - hiding via the tree removes the shape from `PT.svg`, `hitTest` returns null, and the store has `hidden: true`;
      - showing it again restores the shape;
      - hiding works while locked, and delete is still blocked while locked;
      - the txt-bar hide button works;
      - the eye title and chip appear and disappear;
      - `PT.saveDrawingsFor('XAUUSD', …, 'test')` updates `PT.drawings`, and `PT.undo()` reverts it.
      Files: src/chart/draw.ts, src/chart/text-tools.ts, style.css, tests/ui/drawings-scenario.js, tests/ui/run.js
      Verify: `npm run typecheck` is clean. `npm run test:ui` passes the new main-chart checks and all existing drawing and text-tools checks.

- [ ] 5. Overlay context and shared drawing hooks, a refactor with no behaviour change (depends on 4).
      In src/ui/overlay.ts:
      - add `interface OverlayCtx { svg; ts(): { logicalToCoordinate; coordinateToLogical }; series(): { priceToCoordinate; coordinateToPrice } | null; bars(): Candle-like[]; sec(): number; width(): number; height(): number }`;
      - add `mainOverlay` (chart.timeScale(), live `main`, `S.candles`, `tf().sec`) and `withOverlay(ctx, fn)` (try/finally restore);
      - make `period`, `timeToLogical`, `logicalToTime`, `xOf`, `xIdx`, `yOf` and `el` (the default parent) read the current ctx.
      In draw.ts:
      - `xOfT`, `chartW`, `paneH`, `pointAt` and the drag maths use the ctx. draw.ts sets `mainOverlay.width/height` from its cached `_cw/_ch`;
      - extract `hitTestList(list, x, y)` (`hitTest` = `hitTestList(drawings, …)`), `startDrag(list, i, x, y)`, `moveDrag(list, drag, x, y)` (the pointermove body) and `makeDrawing(tool, pts)` (the click-handler body after collecting points);
      - register `renderDrawing`, `hitTestList`, `handles`, `startDrag`, `moveDrag`, `makeDrawing`, `normalize` and `toolPoints(t)` in `chartHooks` (add them to the `ChartHooks` interface in src/chart/hooks.ts).
      Files: src/ui/overlay.ts, src/chart/draw.ts, src/chart/hooks.ts
      Verify: `npm run typecheck` is clean. `npm test` passes. `npm run test:ui` gives the same results as after item 4. All existing drawing, fib, text, callout, MTF and planner checks pass.

- [ ] 6. Drawings on dashboard chart widgets: render, select, drag, add, hide and delete, synced (depends on 5).
      Add `src/chart/widget-drawings.ts` exporting `attachDrawings({ id, host, chart, series, symbol, bars, sec })` that returns `{ dirty(), dispose() }`. It:
      - adds its own `<svg>` overlay to `host` with the same style as the main one and builds an `OverlayCtx` from the widget chart;
      - keeps `list = loadDrawingsFor(symbol).map(normalize)` and reloads it on `onDrawingsChange` (same symbol, `from !== id`);
      - redraws on `onVisibilityChange`, on time-range changes, on resize and on wheel or pointer input;
      - runs a rAF loop that renders under `withOverlay` only when dirty, skipping everything while `S.hidden` and skipping each `d.hidden`;
      - handles pointer input on `host` (capture phase): with the cursor tool, click selects and drag moves, through `startDrag`/`moveDrag`, unless locked. While dragging it turns off the chart's `handleScroll`/`handleScale`. On pointerup it calls `saveDrawingsFor(symbol, list, id)`. With a click tool from the left toolbar (`S.tool`), it collects points and calls `makeDrawing`, then save, then `setTool('cursor')` following the main chart's rule. Unsupported tools show the hint from Decisions;
      - shows a small selection bar with "ซ่อน" and "ลบ" (delete is disabled with the lock tooltip while locked);
      - handles Delete/Backspace for the widget selection;
      - sets `host.dataset.drawn` to the rendered count (for tests) and registers itself in a `PT.WDRAW` list.
      In ChartBody.svelte, keep a `shownBars` array that matches the series data (from `setData` plus appended bars) and pass `bars: () => shownBars`. Call `dl.dirty()` in `update()` and `dl.dispose()` in cleanup. When `S.hidden` is on and the list is not empty, show a badge `.wd-dh` "รูปวาดซ่อนอยู่".
      In draw.ts, the main keydown Delete handler and `#t-clear` do nothing while `pages.dash?.isActive()`, so they can't delete the hidden main-chart selection.
      Add CSS in src/pages/dashboard/dashboard.css.
      Files: src/chart/widget-drawings.ts, src/pages/dashboard/ChartBody.svelte, src/pages/dashboard/dashboard.css, src/chart/draw.ts
      Verify: `npm run typecheck` is clean. `npm run test:ui` passes all existing dashboard, MTF-link and mobile checks.

- [ ] 7. Dashboard controls: a hide/show-all button and an easy-to-find layout edit mode (depends on 6).
      In Dashboard.svelte, add a top-bar button `.dash-drawvis` (eye / eye-off icon + label "ซ่อนรูปวาด" / "แสดงรูปวาด", `aria-pressed`, title "ซ่อน/แสดงรูปวาดบนทุกกราฟ") wired to `setAllHidden`. It follows `onVisibilityChange` through a `$state` mirror. Add the `eye` and `eyeOff` Lucide paths to src/pages/dashboard/icons.ts.
      Give `.dash-edit` the title "จัดเลย์เอาต์: ลากเพื่อย้าย · ลากมุมขวาล่างเพื่อปรับขนาด".
      In edit mode, show a `.dash-hint` bar under the top bar. Desktop text: "ลาก ⠿ ที่หัว widget เพื่อย้าย · ลากมุมขวาล่างเพื่อปรับขนาด · กด "เสร็จ" เมื่อจัดเสร็จ". Phone text: "กด ↑ ↓ ที่หัว widget เพื่อเลื่อนลำดับ · กด "เสร็จ" เมื่อจัดเสร็จ". Style it in dashboard.css with the existing tokens (`--accent`, `--line`, `--muted`).
      Files: src/pages/dashboard/Dashboard.svelte, src/pages/dashboard/icons.ts, src/pages/dashboard/dashboard.css
      Verify: `npm run typecheck` is clean (svelte-check with no a11y warnings). `npm run test:ui` passes.

- [ ] 8. UI tests for widgets, layout resize, mobile, and the screenshots (depends on 6 and 7).
      In tests/ui/drawings-scenario.js part `dashboard` (called from run.js after `trader-scenario`; answer the `w*` requests the way trader-scenario's `feed()` does):
      - set up a layout with XAUUSD 1H, XAUUSD 15m and EURUSD 1H widgets, with a rect, a long position and an hline on XAUUSD;
      - check that both XAUUSD widgets have `dataset.drawn` ≥ 3 and EURUSD has 0;
      - drag the hline on the 1H widget with PointerEvents; check that `PT.drawings` on the main chart and the 15m widget both get the new price, and that the store is updated;
      - add an hline on a widget with `PT.setTool('hline')` and a click; check that the main chart gets it;
      - hide one drawing from the main object tree; check that both widgets drop it;
      - check that the eye button and `.dash-drawvis` hide everything on all charts, and that the badge shows;
      - check that a locked drag on a widget does not move the drawing, while hiding still works;
      - check that dragging the `.wd-rs` corner changes `w`/`h` and saves `dash.layout`;
      - check that `.dash-hint` is visible in edit mode and that `.dash-edit` has a title.
      Save `drawings-widget.png`, `drawing-hidden.png` and `widget-drag.png` (taken mid-drag in edit mode) with `A.shot`, then copy them into `/Users/anuwat.t/_private/trader-tacking/.agents/tasks/drawings-everywhere/`.
      In the mobile block of run.js, check that a mobile dashboard chart widget mounts the drawings layer and that there are no console errors.
      Files: tests/ui/drawings-scenario.js, tests/ui/run.js
      Verify: `npm run typecheck` is clean. `npm test` passes. `npm run test:ui` passes, except the known pine clipboard check.

- [ ] 9. Docs: add one line to the README feature list ("รูปวาดแสดงและแก้ได้บนกราฟในแดชบอร์ด · ซ่อนทีละชิ้น") and commit locally. Rebasing, pushing and the report are the merge step's job.
      Files: README.md
      Verify: `npm test` passes.

## Digest

- **src/chart/draw.ts**
  - `buildToolbar()` (L74–107): `#t-hide` onclick L104 `S.hidden = !S.hidden; S.selected = null; buildToolbar(); view.dirty = true`. `#t-clear` L106.
  - `S.hidden = false` L66. `loadDrawings()` L76 (`normalize` L70). `pushHistory` L78.
  - `xOfT` L141, `chartW`/`paneH` L143–144, `pointAt` L146.
  - `renderDrawing(d, sel, W, H)` L184. `redraw()` L264, which draws via `if (!S.hidden) drawings.forEach(...)`.
  - `hitTest(x,y)` L291. Pointer handlers L329 (down), L349 (move, drag maths), L373 (up). Click-create L378. Delete key L431.
  - `renderLayers()` L414–427 (rows, `data-del` lock toast, `data-c` colour).
  - Exports L677 and `def` L679.
  - Covered by run.js drawing and text-tools checks (~L240–330) and the drawings io checks (~L1025–1086).
- **src/chart/drawings.ts** (15 lines): `drawings`, `setDrawings`, `drawingsKey`, `saveDrawings = store.set(drawingsKey(), drawings)`, `def`.
- **src/chart/types.ts**: `interface Drawing` (add `hidden?`).
- **src/chart/hooks.ts**: `interface ChartHooks` L6–35 and `chartHooks` with `missing()` defaults L36–52.
- **src/chart/text-tools.ts**: `buildBar(d, i)` L231 (buttons `label`/`edit`/`del`). `sync()` L249 hides the bar while `S.hidden`.
- **src/ui/overlay.ts** (73 lines):
  - module-level `svg` appended to `#chart-wrap`;
  - `period`, `timeToLogical(t)` and `logicalToTime(l)` use `S.candles`;
  - `xOf` and `xIdx` use `chart.timeScale()`, `yOf` uses `main`;
  - `el()` appends to `parent || svg`.
- **src/pages/dashboard/ChartBody.svelte**:
  - `onMount` creates `ch`/`ser`;
  - `update(feed, full)` calls `ser.setData(feed.candles.slice(-400))` and keeps `shownTimes`;
  - `linkChart({ times: () => shownTimes })`;
  - cleanup returns release + `ch.remove()`.
- **src/pages/dashboard/feeds.ts**:
  - `acquire` uses `cache.get(key)`;
  - `onMsg` filters history and updates through `toCandle` + `valid`;
  - `upsert(f, c)` has no guard;
  - `tickFeeds()` builds the forming bar from `q.bid` with no check (the zero-bar path).
- **src/app/app-data.ts**: `valid` L53. `tickToCandle` L129 (only checks `q.bid == null`).
- **src/pages/dashboard/Dashboard.svelte**: top bar with `.dash-edit` (no title). Drag/resize handlers `down`/`move`/`end` with modes `move` and `resize` (W12 widths, 1–3 rows).
- **src/pages/dashboard/Widget.svelte**: `.wd-drag` grip, `.wd-rs` resize corner (desktop only), ↑/↓ on mobile.
- **src/pages/dashboard/dashboard.css**: L31–41 handle edit mode (`.dash.editing .wd-b { pointer-events:none }`).
- **src/pages/dashboard/index.ts**: `DASH.feeds()` returns `{sym, tf, slot, n, err}`. `isActive()`.
- **src/core/mt5-drawings.ts**: `mapDrawings` L62 copies geometry and colour only, skips `claude`/`by`. `signature(symbol, objs)`.
- **src/app/mt5-drawings.ts**: `push()` every 1.5 s, `mapDrawings(drawings)` for `S.symbol` only. It stays unchanged.
- **scripts/build-core.mjs**: `NODE_ONLY` list (add `candles` and `drawing-ops`). Unit tests `require('../../gen/<name>.js')`.
- **tests**:
  - tests/unit/mt5-drawings.test.js follows the mapping-test pattern;
  - tests/ui/trader-scenario.js has the `feed()` pattern for answering `w*` slot requests;
  - run.js: the dashboard block ~L767–810, `trader-scenario` called at L812, the mobile block ~L1100.
- **Verified**: the worktree is at 6dfb195 and clean, with no node_modules (`npm ci` needed). I did not run the build or tests in this step. The task states that the pine clipboard UI check fails at 6dfb195.

## User-confirmed requirement (added during FEAT-001, requirement 4: discoverability)
Give `#dash-btn` (the 2x2 grid title-bar button that opens Dashboard) a visible text label "แดชบอร์ด", the same way `#journal-btn` got "ผลการเทรด" in b9ab142 on origin/feat/v3-fixes. It hides at ≤1180 px like the other labels. This is in scope (confirmed by the user); an earlier workflow dropped it only because its reviewer had not seen the request. Pick up b9ab142 on rebase or implement it in FEAT-003, and extend the existing titlebar UI scenario to check the label.

## User-confirmed requirement (review iteration 2, finding 5: unhide from the dashboard)
The user chose option 1. Each dashboard chart widget shows a small "แสดงที่ซ่อนไว้ (N)" button in the selection-bar spot (top centre), only while that widget's symbol has hidden drawings (and hide-all is off and no drawing is selected). Pressing it shows every hidden drawing of that symbol again, in every chart and in the store (saveDrawingsFor), also while the drawings are locked (it is a view change, like ซ่อน). A UI check covers it (tests/ui/drawings-scenario.js). This is in scope. The user also asked to fix every other review finding, including the low ones, and to revert the formatting churn so the diffs stay minimal.
