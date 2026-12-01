# Job C: feature 8, the Layout button

Branch `port/v3-fixes-job-c` in `.worktrees/v3-fixes-port-c`, based on 774bc43. Tip: 430c841. Nothing is pushed.

## Commits
- 0949d96 feat(layout): fit-to-screen math + chart fit helper (unit tests)
- 6a95394 feat(layout): Layout menu next to fullscreen: fit, focus, panel modes, reset, refits, remembered
- 8ae7592 feat(layout): phone ⋯ sheet fit + focus, dashboard chart widget fit
- 5ceb049 fix(layout): the focus item gets its own icon (target), distinct from fit (scan)
- 430c841 test(ui): layout scenario + screenshots

## Parts

| Part | Status | Where | Tests |
|---|---|---|---|
| Layout button next to fullscreen (`#layout-btn` / `#layout-menu`, placed before `#full`) | done | index.html, src/app/layout.ts, layout.css, ui.ts (menu positioning + ✕) | UI: `layout: Layout button sits right before the fullscreen button…` |
| พอดีหน้าจอ, Alt/Option+R | done. About 8 px per bar, at least 20 bars, 5 bars of right margin, price axis auto (log/% mode kept), last bar in view. The shortcut is matched by `e.code` (Option+R on a Mac types ®) and is ignored while typing in a field. | src/core/layout.ts (`fitRange`, `isFitKey`), src/chart/fit.ts | unit: tests/unit/layout.test.js (4 tests). UI: fit via the menu, via Alt+R, and not while typing |
| โฟกัสกราฟ | done. Hides the right panel, the panel rail, the drawing tools and the bottom bar; the chart toolbar stays so the Layout menu stays reachable. Esc leaves focus (an open menu closes first, the next Esc leaves focus). There is an "ออกจากโฟกัส" button. On a phone it hides the TF row, bottom nav and draw button, and Android back leaves focus. | layout.ts, layout.css | UI: focus, the Esc order, the exit button; phone focus and back |
| Right panel modes: default / auto-hide (slides out at the right edge) / wide | done. In auto-hide mode the panel is out of the flex row and a 6 px hot zone slides it in over the chart; it hides 400 ms after the pointer leaves it, unless it has focus or a resize is in progress. Toasts and the risk banner move to `right: 70px`. Wide mode is 520 px. Hiding the panel (⌘\ or a page) still wins in every mode. | layout.ts, layout.css | UI: auto (full width, peek, hide again, toasts), wide |
| Drag the panel edge to set its width, width remembered | done. This uses the existing drag in ui.ts (store `sideW`), which now also emits `pt-side-resized`. A drag in wide mode keeps the new width and switches the mode to normal. | ui.ts, layout.ts | UI: drag in normal mode is saved; drag in wide mode switches to normal |
| คืนค่าเริ่มต้น | done. Normal panel at 330 px, focus off, then a fit. | layout.ts | UI: reset |
| Layout persists (store `layout` on desktop, `layout.m` on a phone, kept separate from `S.ui`) | done | layout.ts | UI: stored state is checked after every change |
| Chart refits after every layout change | done. The refit runs 220 ms after the change. Peeking the auto-hide panel does not refit, because the panel only overlays the chart. At boot, a restored non-default layout fits once after the first chart load. | layout.ts | UI: refit counters on focus and reset; no refit on peek |
| Mobile | done. The ⋯ sheet has พอดีหน้าจอ and โฟกัสกราฟ. The panel-mode items are hidden because a phone has no right panel. | mobile.ts | UI: 5 phone checks + no console errors |
| Dashboard chart widget พอดีหน้าจอ | done. A `.wd-fit` button on chart widgets only, on desktop and phone. | Widget.svelte, ChartBody.svelte, dashboard/icons.ts | UI (phone window): the button exists only on chart widgets and fits that chart |

## Verification (430c841)
- `npm run typecheck`: clean.
- `npm test`: 205/205 (201 existing + 4 new).
- `npm run test:ui`: 229/230. All 22 new layout checks pass.
  - The one FAIL is `pine: … Copy puts it on the clipboard`. It already fails at 774bc43 on this machine: the baseline run there was 205/208, failing pine plus the two journal timing checks (log: `logs/job-c-baseline-774bc43.log`). `navigator.clipboard` needs the window to have focus, and the clipboard kept the same old 4393-character content in every failing run.
  - An earlier run of this branch (`logs/job-c-ui-5.log`) passed 230/230.
  - When jobs A and B ran their UI suites at the same time, more timing checks (journal charts, dashboard feeds, news tooltip) failed both here and at the baseline.
- Screenshots in `screenshots/`: layout-menu, layout-focus, layout-auto, layout-auto-peek, layout-wide, layout-default, layout-mobile-focus.

## Deviations from plan-job-c.md
- The dashboard fit check runs in the scenario's own phone window, not the desktop window. Opening the dashboard at run.js line 417 would mount widgets and feeds ahead of the existing dashboard block. ChartBody records the last fit's range end in `data-fit-to` for the test.
- The test turns off the side panel's 150 ms transition while it measures auto-hide positions. A window behind other windows gets few animation frames, so the positions read late.
- The phone window feeds its own candles to the main chart and the dashboard (through `PT.onChartMsg` / `PT.DASH.onMsg`), and closes the first-run guide. Demo data comes from Binance, which the suite cannot count on.
- The layout menu opens right-aligned to its button, like `cs-menu`.

## Dropped
Nothing.
