# Job C plan: feature 8, the "Layout" button and menu

Worktree: `/Users/anuwat.t/_private/trader-tacking/.worktrees/v3-fixes-port-c` (branch `port/v3-fixes-job-c`, base 774bc43).
- Use absolute paths or `git -C <worktree>`. A relative path run from the parent workspace lands in the user's `main` checkout.
- Commit locally after each item. Never push.
- Jobs A and B run in parallel from the same base and are merged first (A → B → C).

This feature is new. The WIP commit has nothing for it, so there is nothing to port.

## What the exploration found (v3 at 774bc43)

**Fullscreen button.** `#full` is in the chart toolbar's right end:

```
<div id="tb-end"> [cs-btn dropdown] <button id="full"> <button id="shot"> </div>
```

`index.html` lines 66–73. Its handler is at `src/chart/draw.ts:468`.

**Right panel width.** Dragging already works and the width is already remembered, in `src/app/ui.ts:40-51`:
- `#side-resizer` pointer-drag calls `applyW(w)`, which sets `--side-w`, clamped to `MINW 260` / `MAXW 640`.
- On pointerup the width is saved as `store 'sideW'`.
- A dblclick resets it to 330.
- CSS `#side { width: var(--side-w, 330px) }`, at `style.css:334`, with `max-width: calc(100vw - 420px)` at `style.css:383`.

So that menu item is a pointer to this existing behavior, plus a test, plus the reset.

**Panel visibility.** `S.ui` (`side`, `tools`, `toolbar`, `bottom`, `zoom`, `legend`, `netbanner`) drives `body.hide-<k>` classes. It is persisted as `store 'ui'` (desktop) or `'ui.m'` (mobile) by `setUI()` in ui.ts.
- Settings has `[data-ui]` checkboxes for these.
- The dashboard, journal and learn pages call `ui.setUI('side', false)` and restore it afterwards.

Focus mode must not change `S.ui`. If it did, it would overwrite the user's saved panel choices and the pages' save/restore. Focus mode uses its own body class instead.

**Collapsed rail.** When the side panel is hidden on desktop, `#side-rail` shows: `body.hide-side:not(.mobile) #side-rail`.

**Toasts and risk banner.** `positions.css:133-142` (from d4fc7d0) offsets `#toasts` and `#risk-banner` by `var(--side-w)`. It uses `right: 70px` under `body.hide-side`. The auto-hide and focus modes need the same rules.

**Existing view reset.** `resetView()` in `draw.ts:527` shows the last 150 bars and sets `autoScale`. `setScale('auto')` only adds `.active` to `#bottombar [data-scale=auto]` and keeps the log/% mode. That function is not exported. The new fit does not edit draw.ts. It implements its own fit using `chart` from `src/chart/chart.ts`, so draw.ts stays Job A's.

**Keyboard.**
- draw.ts's keydown returns early on `altKey`.
- ui.ts's keydown closes every `.menu`/`.modal` on Escape.
- On macOS, Option+R produces `e.key === '®'`. The shortcut must test `e.code === 'KeyR'`.

**Chart sizing.** `chart` uses `autoSize: true` (`chart.ts:39`), so a layout change resizes it by itself. The refit runs after the resize has settled.

**Mobile (`body.mobile.m2`, `src/app/mobile.ts`).**
- `mobile.css:32` hides `#toolbar`, `#tools`, `#bottombar` and `#side-rail`. So `#tb-end` (and `#full`) are not visible on a phone.
- Chart options live in the ⋯ sheet, `openOptions()` at `mobile.ts:118-143`. It has `[data-a]` buttons, including `data-a=reset`, which clicks `#zoombar [data-z=reset]`.
- Phone chrome: `#mtfrow` (TF row), `#mnav2` (bottom nav), `#m-draw` (draw button).
- `body.mobile #app` height is `calc(100% - 44px - 58px)` (`style.css:362`).
- Android back uses the `onBack(handler)` stack in `src/ui/back.ts`.
- There is no right panel on a phone. Side tabs open as full-screen pages.

**Dashboard widget.** `src/pages/dashboard/ChartBody.svelte` owns `ch` (lightweight-charts) and `ser` inside `onMount`. `src/pages/dashboard/Widget.svelte` renders the header buttons. Those are `.wd-ib` buttons with `svg(IC.x)` icons from `src/pages/dashboard/icons.ts`.

**Icons.** Lucide icons are generated into `src/app/icons.ts` between the `// <lucide>` markers by `node scripts/build-icons.js`, from the `NAMES` list. `lucide-static` 1.81.0 is installed and has `panels-top-left`, `scan`, `panel-right`, `panel-right-close`, `panel-right-dashed`, `columns-2`, `shrink` and `maximize-2`.

**Menus.** ui.ts positions menus as `fixed` against their button through a MutationObserver list (`['ind-menu','an-menu','cs-menu']`). It adds ✕ close buttons through `addClose` (`['ind-menu','an-menu','cs-menu','layers-pop']`). An outside click closes `cs-menu`; that wiring is in draw.ts.

**Test harness.** `tests/ui/run.js` uses `open(file, opts)` and `A.shot(name)`, which writes `tests/ui/out/<name>.png` (gitignored). The window is 1400×900 visible, and the mobile windows are 390×844 from the `www` build. Screenshots can be captured.

## Design decisions (made here, so the coder does not have to)

**Layout state.** `{ panel: 'default' | 'auto' | 'wide', focus: boolean }`.
- Stored as `store 'layout'` on desktop and `'layout.m'` on mobile, the same split as `ui` / `ui.m`.
- `normLayout()` replaces anything unknown with the defaults.
- The width is stored separately, in the existing `'sideW'` key, unchanged.

**Panel modes.** These apply only when the panel is shown (`!hide-side`). If the user hides the panel with ⌘\ or a page hides it, hiding wins in every mode.
- **default**: today's docked panel at `--side-w`.
- **auto** ("chart full width, panel auto-hidden"): `body.lay-side-auto`.
  - `#side` becomes `position: fixed; top: 38px; right: 0; bottom: 0;` (38px is the titlebar height). It is off-screen (`transform: translateX(100%)`) and out of the flex row, so the chart takes the full width.
  - A 6px hot zone `#side-edge` (fixed, right edge, below the titlebar) adds `body.lay-side-peek` on `pointerenter`. The panel then slides in over the chart, with a 150ms transform transition.
  - It hides again 400ms after the pointer leaves `#side`, unless the pointer came back, `#side:focus-within`, or `body.resizing`.
  - `#side-rail` stays hidden in this mode.
- **wide**: `body.lay-side-wide` sets `--side-w` to `WIDE_W = 520` (clamped by the existing CSS `max-width`). Leaving wide mode re-applies the stored `sideW`.

**Dragging the edge.**
- In default or auto mode, dragging works as today and updates `sideW`.
- In wide mode, a drag means the user chose a custom width. The new width is saved to `sideW` and the mode becomes `default`. Otherwise the menu would show "wide" while the panel has some other width.
- ui.ts tells the layout module about drags with `document.dispatchEvent(new CustomEvent('pt-side-resized'))` on pointerup and on dblclick.

**Focus ("โฟกัสกราฟ").** `body.lay-focus`.
- On desktop it hides `#side`, `#side-rail`, `#tools`, `#bottombar` and `#side-edge` (`display: none !important`).
- The chart toolbar stays, so the Layout button stays reachable.
- An "ออกจากโฟกัส" button `#focus-exit` appears at the top-right of `#chart-wrap`.
- Esc exits focus, but only when no `.menu`/`.modal` is open. The check runs in a capture-phase keydown listener, before ui.ts hides the menus. So one Esc closes an open menu first, and the next Esc exits focus.
- On mobile it hides `#mtfrow`, `#mnav2` and `#m-draw`, and sets `#app` to `calc(100% - 44px)`. The same `#focus-exit` button shows. Android back exits focus through `onBack`.

**Fit ("พอดีหน้าจอ").**
- The price scale gets `autoScale: true`. The current log/% mode is kept, as `setScale('auto')` does. `#bottombar [data-scale=auto]` gets `.active`.
- The time scale shows the latest bars at a comfortable spacing: `fitRange(n, widthPx)` with a target of 8 px per bar, at least 20 bars (or all bars if fewer), and 5 bars of right margin.
- It scrolls so the last bar is in view: `setVisibleLogicalRange({ from, to })`.
- Shortcut: Alt/Option+R (`e.altKey && e.code === 'KeyR'`, no ⌘/Ctrl, ignored in INPUT/TEXTAREA/SELECT/contentEditable). It fits the main chart.
- "Reset to defaults" (คืนค่าเริ่มต้น) sets the panel to default, turns focus off, sets `sideW` to 330 (store and `--side-w`), and then fits.

**Refit after every layout change.** After applying the classes, wait about 220ms (after the 150ms transition and the autoSize ResizeObserver), then call `fitMain()` and set `view.dirty = true`. Peeking the auto panel is not a layout change, because the panel only overlays the chart. It does not refit.

**Menu (`#layout-menu`, `.menu right` inside a `.dropdown` with button `#layout-btn`, placed immediately before `#full`).**
- พอดีหน้าจอ (`⌥R` on mac, `Alt+R` on Windows, via `isWin()` from `src/ui/os.ts`)
- โฟกัสกราฟ (toggle)
- group "แถบด้านขวา":
  - ปกติ
  - กราฟเต็มความกว้าง (ซ่อนแถบอัตโนมัติ — เลื่อนเมาส์ไปขอบขวา)
  - แถบกว้าง
- a muted note "ลากขอบซ้ายของแถบเพื่อปรับความกว้าง — แอปจำไว้"
- คืนค่าเริ่มต้น

The panel group and the note are hidden on mobile, which has no right panel. Each item has `data-lay="fit|focus|panel-default|panel-auto|panel-wide|reset"` and the active panel mode is marked `.on`. The button icon is `panels-top-left`, with `title="Layout — พอดีหน้าจอ, โฟกัสกราฟ, แถบด้านขวา"` and `aria-label="Layout"`.

**Dashboard command.** Chart widgets get a header button `.wd-fit` with `title="พอดีหน้าจอ"`. It dispatches a DOM `CustomEvent('pt-fit')` on the widget's `.wd-cv`. `ChartBody.svelte` listens on its `host` element and calls `fitChart(ch, n)` with `n` = the number of bars in the series. A DOM event keeps the edit in ChartBody to one listener line. No registry is needed, and cleanup happens with the element.

## Files shared with other jobs: keep your edits there small

| File | Other job | Rule for C |
|---|---|---|
| `scripts/build-core.mjs` | A appends 4 names to `NODE_ONLY` | Append `'layout'` to the end of the `NODE_ONLY` array, which is one line. Integration takes the union. |
| `src/app.ts` | A: `./app/data-trust` after `./app/app-data`; B: `./app/ref-feed` after `./app/extras` | Add only `import './app/layout';` right after `import './app/ui';` (layout must load before `./app/mobile`). |
| `index.html` | B: the `side-panel.css` link after `dashboard.css`, plus `#tab-market` header and alert-form edits | Add `<link rel="stylesheet" href="layout.css">` after the `text-tools.css` line. Add the Layout dropdown as new lines immediately before `<button id="full" …>`. |
| `src/pages/dashboard/ChartBody.svelte` | A and B edit imports from line 8 on, the `onMount` body, the cleanup `return` line and the markup | Add `import { fitChart } from '../../chart/fit';` as a new line right after line 5 (`import { onMount } from 'svelte';`). Add `host.addEventListener('pt-fit', () => fitChart(ch, ser.data().length));` as a new line right after `if (f && f.candles.length) update(f, true);`. Change nothing else. |
| `src/pages/dashboard/Widget.svelte` | A rewrites the long header line (link chip) | Add one new line between the `{#if mobile}…wd-mv…{/if}` line and the `wd-set` button line: `{#if w.type === 'chart'}<button class="wd-ib wd-fit" title="พอดีหน้าจอ" aria-label="พอดีหน้าจอ" onclick={fitBody}>{@html svg(IC.fit, 14)}</button>{/if}`. Add a small `fitBody(e)` in the script block that finds `.wd-cv` from `e.currentTarget.closest('.wd')`. |
| `src/pages/dashboard/icons.ts` | A adds `link` at the top of `IC` | Add `fit:` (the Lucide `scan` paths) as the last entry of `IC`, after `back:`. |
| `src/app/icons.ts` | A adds `'link'` to the hand-written map after `'upload'` | Add your names only through `scripts/build-icons.js` (`NAMES`). Run `node scripts/build-icons.js`, which regenerates only the `<lucide>` block. Check that `git diff` shows only your new entries. |
| `tests/ui/run.js` | A: a block after line 191, a check after 748, a require after 772; B: line 72 and three requires before line 1048 | Add exactly two lines. First, `await require('./layout-scenario').desktop({ A, check, sleep });` between line 417 (the `}` closing the news block) and line 418 (`// layout: narrow window…`). Second, `await require('./layout-scenario').mobile({ open, ROOT, fs, path, check, sleep });` right after line 1049 `A.w.destroy();`. |
| `src/app/ui.ts`, `src/app/mobile.ts` | none | Your own small edits (items 3 and 4). |

## Items

- [ ] 1. **Pure layout and fit logic with unit tests.** Create `src/core/layout.ts` exporting:
  - `type PanelMode = 'default' | 'auto' | 'wide'`
  - `interface LayoutState { panel: PanelMode; focus: boolean }`
  - `DEFAULT_LAYOUT`, `WIDE_W = 520`, `DEFAULT_SIDE_W = 330`, `MIN_SIDE_W = 260`, `MAX_SIDE_W = 640`
  - `normLayout(v: unknown): LayoutState` (invalid → defaults)
  - `clampSideW(w: unknown): number` (non-finite → 330)
  - `fitRange(n: number, widthPx: number, o?: { spacing?: number; minBars?: number; right?: number }): { from: number; to: number } | null`. Defaults: spacing 8, minBars 20, right 5. It returns null for `n === 0` or width ≤ 0. Otherwise `bars = min(n, max(minBars, floor(width / spacing) - right))`, `from = n - bars`, `to = n - 1 + right`.
  - `isFitKey(e: { altKey: boolean; metaKey?: boolean; ctrlKey?: boolean; code?: string; key?: string }): boolean`. It is true for Alt with `code === 'KeyR'`, or with `key` in `r`/`R`/`®`, and no ⌘/Ctrl.

  Add `'layout'` to `NODE_ONLY` in `scripts/build-core.mjs`.

  Add `tests/unit/layout.test.js` (`require('../../gen/layout.js')`, `node:test` + `node:assert`, the same style as `tests/unit/drawings-io.test.js`). Cover:
  - normLayout with garbage, partial and valid input
  - clampSideW at the bounds
  - fitRange with few bars, many bars, a narrow and a wide window, `n = 0`, and the last bar always in range (`to ≥ n - 1`)
  - isFitKey for `{altKey, code:'KeyR', key:'®'}`, Ctrl+Alt+R → false, and plain R → false

  Files: `src/core/layout.ts`, `scripts/build-core.mjs`, `tests/unit/layout.test.js`.

  Verify: `npm test` → 201 + the new tests, all pass.

- [ ] 2. **Chart fit helper.** Create `src/chart/fit.ts` with two functions:
  - `fitChart(ch: LwChart, n: number, o?)` sets `ch.priceScale('right').applyOptions({ autoScale: true })`. It then reads `fitRange(n, ch.timeScale().width() || ch.chartElement?.().clientWidth)` and applies `ch.timeScale().setVisibleLogicalRange(r)`. It wraps the calls in try/catch (an empty series or a removed chart), returns the range, and returns null when nothing was done.
  - `fitMain()` calls `fitChart(chart, S.candles.length)` using `chart` from `./chart` and `S` from `../app/app-core`. It adds `.active` to `#bottombar [data-scale=auto]` and sets `view.dirty = true`.

  Use `LwChart` from `./chart`. The module only imports earlier modules (`chart.ts`, `app-core`, `state`, `core/layout`).

  Files: `src/chart/fit.ts`.

  Verify: `npm run typecheck` is clean.

- [ ] 3. **Layout module, menu, CSS and the ui.ts hooks (desktop).** Depends on items 1 and 2.
  - `index.html`:
    - Add the `<link rel="stylesheet" href="layout.css">` line after the `text-tools.css` link.
    - In `#tb-end`, add these lines immediately before `<button id="full" …>`: `<div class="dropdown"><button id="layout-btn" class="ib" title="Layout — พอดีหน้าจอ, โฟกัสกราฟ, แถบด้านขวา" aria-label="Layout" aria-haspopup="menu"></button><div id="layout-menu" class="menu right hidden" role="menu"></div></div>`.
  - Create `layout.css` at the repo root, next to `positions.css`, following the root-stylesheet convention. It holds:
    - the rules from the design decisions above: `lay-side-auto`, `lay-side-peek`, `#side-edge`, `lay-side-wide`, `lay-focus` (desktop and `body.m2`), and `#focus-exit`
    - the toast and risk-banner overrides for `body.lay-side-auto` and `body.lay-focus`, which copy the `body.hide-side` rules in `positions.css:137,141`
    - menu item styling that reuses `.menu .item` and `.group`

    Qualify every rule with `:not(.mobile)` or `.m2` as appropriate.
  - Create `src/app/layout.ts` (an IIFE module like `ui.ts`). It does the following:
    1. Loads the state with `normLayout(store.get(key, {}))`.
    2. `apply()` toggles the body classes, sets `--side-w` (`WIDE_W` in wide mode, otherwise `clampSideW(store.get('sideW', 330))`), marks `.on` items, saves the state, and schedules the refit (`setTimeout(fitMain, 220)`). Skip the refit on the first apply at boot. At boot, call `fitMain` only after the chart's first `'loaded'` event, through `onChartEvent` from `../chart/hooks`, and only if focus or a non-default mode was restored. A plain default start keeps today's initial view.
    3. Exposes `setPanel(mode)`, `setFocus(on)` (also used by `#focus-exit`), `fit()` (`fitMain`) and `reset()`.
    4. Builds `#layout-menu` once, with the items listed in the design decisions, and gives `#layout-btn` the `panels-top-left` icon (`ICON.svg('panels-top-left', 18)`). The button toggles the menu, like `cs-btn` in draw.ts. A document click outside `#layout-menu` and `#layout-btn` closes it.
    5. Creates `#side-edge` (appended to `body`) with its pointer handlers, and `#focus-exit` (appended to `#chart-wrap`, label "ออกจากโฟกัส", `x` icon).
    6. Adds a capture-phase keydown listener:
       - Escape with no visible `.menu`/`.modal` and focus on → `setFocus(false)`.
       - `isFitKey(e)` outside inputs → `e.preventDefault(); fit()`.
    7. Listens for `pt-side-resized` (in wide mode, switch to `default` without touching `sideW`).
    8. Registers `onBack(() => focus ? (setFocus(false), true) : false)`.
    9. Calls `def({ LAYOUT: [() => api] })` for tests/devtools, where `api` = `{ state, setPanel, setFocus, fit, reset, fits: () => fitCount }`. `fitCount` increments in each scheduled refit and each `fit()`.
  - `src/app/ui.ts`:
    - Add `'layout-menu'` to the positioning array (line 56) and to the `addClose` array (line 79).
    - After `store.set('sideW', …)` in the pointerup handler (line 48), and in the dblclick handler (line 51), add `document.dispatchEvent(new CustomEvent('pt-side-resized'));`.
  - `src/app.ts`: add `import './app/layout';` after `import './app/ui';`.
  - Icons: add `'panels-top-left', 'scan', 'panel-right', 'panel-right-close', 'panel-right-dashed'` to `NAMES` in `scripts/build-icons.js`. Run `node scripts/build-icons.js` from the worktree.

  Files: `index.html`, `layout.css`, `src/app/layout.ts`, `src/app/ui.ts`, `src/app.ts`, `scripts/build-icons.js`, `src/app/icons.ts`.

  Verify: `npm run typecheck` is clean and `npm test` passes. Then a quick `npm run test:ui` run. The existing checks `layout: toolbar does not overlap side panel` (#shot stays left of #side at 1100 px with a 530 px panel), `icons: … unknown` and `desktop: no console errors` must stay ok.

- [ ] 4. **Mobile and the dashboard widget command.** Depends on item 3.
  - `src/app/mobile.ts`:
    - In `openOptions()`'s `.m-list`, add `<button data-a="fit">${ICON.html('scan', 18)}พอดีหน้าจอ</button>` and `<button data-a="focus">${ICON.html('panels-top-left', 18)}โฟกัสกราฟ</button>` before the existing `data-a="reset"` button.
    - Wire them like `data-a=shot`: `closeSheet()`, then `LAYOUT.fit()` or `LAYOUT.setFocus(true)`. Import from `./layout`, which is evaluated earlier.
    - Export `fit` and `setFocus` from `src/app/layout.ts` as named exports, besides the `def`.
  - Dashboard:
    - `src/pages/dashboard/icons.ts`: add the `fit` entry.
    - `src/pages/dashboard/Widget.svelte`: add the `.wd-fit` button line and `fitBody`.
    - `src/pages/dashboard/ChartBody.svelte`: add the import line and the listener line, exactly as in the table.
    - The button shows on desktop and mobile dashboards.

  Files: `src/app/mobile.ts`, `src/app/layout.ts`, `src/pages/dashboard/icons.ts`, `src/pages/dashboard/Widget.svelte`, `src/pages/dashboard/ChartBody.svelte`.

  Verify: `npm run typecheck` is clean (svelte-check `--fail-on-warnings`).

- [ ] 5. **UI tests and screenshots.** Create `tests/ui/layout-scenario.js` with `module.exports = { desktop, mobile }`. Follow the style of `tests/ui/accounts-scenario.js`: take `A` / `check` / `sleep`, use `A.js` and `A.shot`, and put every assertion through `check(name, ok, info)`.

  `desktop({ A, check, sleep })` runs at 1400×900 (the state at run.js line 417):
  - **Button and menu.** `#layout-btn` is the element right before `#full` inside `#tb-end`. Clicking it opens `#layout-menu` with all 6 `data-lay` items. Take shot `layout-menu`.
  - **Fit.**
    - Zoom far in, for example `setVisibleLogicalRange` of 8 bars, then click `[data-lay=fit]`.
    - Visible bars ≥ 20, `barSpacing` (`chart width / visible bars`) between 6 and 12, the last bar index ≤ the visible `to`, and `PT.chart.priceScale('right').options().autoScale === true`.
    - Zoom out to all 1500 bars, then press Alt+R with `document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: '®', altKey: true, bubbles: true }))`. The same assertions hold.
    - Typing Alt+R inside `#alert-input` does not fit (`PT.LAYOUT.fits()` unchanged).
  - **Focus.**
    - `[data-lay=focus]` → `#side`, `#tools` and `#bottombar` have `display: none`, `#chart-wrap` width grows by about the panel and tools widths, `#focus-exit` is visible, and a refit ran (`fits` +1 after 300ms). Take shot `layout-focus`.
    - Open `#layout-menu`, press Esc → the menu closes and focus is still on. Press Esc again → focus is off and the panels are back.
    - Turn focus on again and click `#focus-exit` → off.
  - **Auto mode.**
    - `[data-lay=panel-auto]` → `#chart-wrap`'s right edge is at least `innerWidth - 60`, and `#side`'s bounding left ≥ `innerWidth - 1` (off-screen). Take shot `layout-auto`.
    - Dispatch `pointerenter` on `#side-edge` → `#side` is in view and `body.lay-side-peek` is set. Take shot `layout-auto-peek`.
    - Dispatch `pointerleave` on `#side` and wait 600ms → hidden again.
    - `#toasts` uses `right: 70px` in this mode.
  - **Wide mode.** `[data-lay=panel-wide]` → `#side` width is 520 ± 1. Take shot `layout-wide`.
  - **Width drag.**
    - In default mode, `pointerdown` on `#side-resizer` at x, `pointermove` to x − 80, `pointerup` → the width grows by 80 ± 2 and `PT.store.get('sideW')` equals it.
    - In wide mode, a drag switches the mode to `default` and stores the new width.
  - **Persistence.** `PT.store.get('layout')` equals `{ panel, focus }` after each change.
  - **Reset.** `[data-lay=reset]` → `{ panel: 'default', focus: false }`, `sideW` 330, `#side` width 330, and a refit ran. Take shot `layout-default`.
  - **Dashboard.**
    - `PT.DASH.open()`, wait, then on the first chart widget zoom its chart (reach it through the widget's lightweight-charts canvas: dispatch a `wheel`, or call `pt-fit` before and after) and click `.wd-fit`. The widget's visible range ends at its last bar.
    - Simplest form: assert that `.wd-fit` exists only on `.wd-chart` widgets and that clicking it raises no console errors. Also check through `PT.DASH` that the chart's `timeScale().getVisibleLogicalRange().to ≥ n − 1`, if `PT.DASH` exposes the chart. If it does not, add a small `PT.DASH.charts()`-style hook only in ChartBody's listener line, by storing the last fit result on `host.dataset.fitTo`, and assert on that.
    - Close the dashboard.
  - **Leave the state as found.** Reset the layout and close the menu.

  `mobile({ open, ROOT, fs, path, check, sleep })`:
  - Skip with `console.log('skip layout mobile: run \`npm run build:www\` first')` when `www/index.html` is missing.
  - Otherwise open it at 390×844 with `preload: false`, the same as run.js line 1054, and send it chart data the same way the existing mobile block does (copy that block's minimal boot lines).
  - The ⋯ sheet has `[data-a=fit]` and `[data-a=focus]`.
  - `focus` hides `#mtfrow` and `#mnav2`, and `#focus-exit` is visible. Take shot `layout-mobile-focus`.
  - `PT.__mobileBack()` exits focus.
  - The panel-mode items are hidden in `#layout-menu` on mobile.
  - Fit works (the last bar is in view).
  - No console errors in that window.
  - Destroy the window.

  Add the two `require` lines to `tests/ui/run.js` exactly as given in the table. After a full run, copy the shots:

  ```
  mkdir -p /Users/anuwat.t/_private/trader-tacking/.agents/tasks/v3-fixes-port/screenshots
  cp $W/tests/ui/out/layout-*.png /Users/anuwat.t/_private/trader-tacking/.agents/tasks/v3-fixes-port/screenshots/
  ```

  Files: `tests/ui/layout-scenario.js`, `tests/ui/run.js`.

  Verify from the worktree: `npm run typecheck` is clean, `npm test` passes, and `npm run test:ui` has 0 FAIL, all `layout …` checks ok, `desktop: no console errors` ok, and the `layout-*.png` files present in `tests/ui/out/`.
  - If a check that C did not touch fails, run the same suite at 774bc43 in a scratch worktree, and record whether the failure is pre-existing, with the failing line.
  - If a leftover test process or lock blocks the run, stop and report it. Do not kill processes you did not start.

- [ ] 6. **Commits.** Commit after items 1–2 (`feat(layout): fit-to-screen math + chart fit helper (unit tests)`), item 3 (`feat(layout): Layout menu next to fullscreen — fit (⌥R/Alt+R), focus chart, panel modes (default / auto-hide / wide), reset; refits after each change; remembered`), item 4 (`feat(layout): phone ⋯ sheet fit + focus, dashboard chart widget fit`) and item 5 (`test(ui): layout scenario + screenshots`). Never push.

## Out of scope / not decided here

- The existing zoombar reset (`resetView`, last 150 bars) and the mobile "รีเซ็ตมุมมองกราฟ" keep their current behavior. They are not merged with the new fit (no unrequested refactor).
- The Alt+R shortcut fits only the main chart. Dashboard widgets use their own button.

## Digest

- **Commands.**
  - `npm run typecheck` runs tsc (both projects) plus `svelte-check --fail-on-warnings`.
  - `npm test` runs `build:core`, which compiles `src/core/<NODE_ONLY>.ts` to `gen/*.js`, then runs `node --test tests/unit/*.test.js`.
  - `npm run test:ui` runs `build:renderer`, `build:www`, then `electron --no-sandbox tests/ui/run.js`. The shots go to `tests/ui/out/`.
- **Verified at 774bc43.** `npm test` passed 201/201 and `npm run typecheck` was clean. The UI suite's 208/208 comes from the brief.
- **`index.html`.**
  - Lines 7–20 are the stylesheet links. `text-tools.css` is line 15 and `dashboard.css` is line 20.
  - Lines 66–73 are `#tb-end`: the `cs-btn` dropdown, `<button id="full" class="ib" title="เต็มจอ">`, and `<button id="shot" …>`.
  - Lines 74–82 are `#chart-wrap`: `#chart`, `#legend`, `#loading`, `#connect`, `#zoombar`, `#layers-pop`.
  - The `#side-resizer` is at line 107.
- **`src/app/ui.ts`.**
  - Line 10 is `DEF`. Line 13 is `S.ui` (store `ui` / `ui.m`). Lines 14–19 are `apply()` and `setUI`.
  - Lines 40–51 handle the resizer: `MINW 260`, `MAXW 640`, `applyW`, the pointerup `store.set('sideW', …)`, and dblclick to 330.
  - Line 56 is the menu-positioning array. Line 79 is the `addClose` array.
  - Lines 82–88 are the Esc keydown handler and ⌘\.
  - Lines 90–98 are `vcg.onBack`.
- **`src/chart/draw.ts`.**
  - Line 458: keydown returns on `altKey`.
  - Line 468: the `#full` onclick.
  - Lines 520–527: the zoombar and `resetView()`.
  - Lines 546–558: `setScale` (it adds `.active` to `#bottombar [data-scale=auto]`).
- **`src/chart/chart.ts:39`.** `createChart($('chart'), { autoSize: true, … })`. It exports `chart` and `type LwChart`.
- **`src/app/mobile.ts`.**
  - Line 26 adds `m2`.
  - Line 74 creates `#mtfrow`.
  - Line 92 creates `#m-draw`.
  - Lines 118–143 are `openOptions()`, with the `.m-list` `data-a` buttons and their handlers. `data-a=reset` is at line 142.
  - Line 203 creates `#mnav2`.
- **`src/ui/back.ts`.** `onBack(h)` returns an unregister function. `PT.__mobileBack()` runs the stack.
- **`style.css`.** Line 39 is `#titlebar` (38px). Line 49 is `#app` (flex). Lines 257–258 are the `hide-*` rules. Line 334 is `#side { width: var(--side-w) }`. Line 343 shows the rail under `hide-side`. Line 362 is the mobile `#app` height. Line 383 is the `#side` max-width.
- **`positions.css`.** Lines 135–142 hold the toast and risk-banner offsets plus their `hide-side` variants.
- **`src/pages/dashboard/ChartBody.svelte`.**
  - Line 5 is `import { onMount } from 'svelte';`.
  - `onMount` creates `ch` and `ser`, and the cleanup returns `release(w.id)` plus `ch.remove()`.
  - The line `if (f && f.candles.length) update(f, true);` comes before `let first = true;`.
- **`src/pages/dashboard/Widget.svelte`.** The header is at lines 71–77: the drag handle, a long symbol line, `grow`, `{#if mobile}` move buttons, `wd-set`, `wd-rm`.
- **`src/pages/dashboard/icons.ts`.** `IC` ends with `resize:` then `back:`. It also exports `svg(d, s, cls)`.
- **`scripts/build-icons.js`.** The `NAMES` list is at lines 5–11. It regenerates the `// <lucide>` block in `src/app/icons.ts`, from lucide-static 1.81.0.
- **`src/ui/os.ts`.** `isWin()` and `osKeys(t)` (⌘ → Ctrl+ on Windows).
- **`tests/ui/run.js`.**
  - `open(file, { width, height, preload, mock })` is at lines 42–54.
  - Line 417 closes the news block. Lines 418–422 are the narrow-window layout check and `A.shot('layout')`.
  - Line 1049 is `A.w.destroy()`.
  - Lines 1051–1054 open the mobile `www` window.
