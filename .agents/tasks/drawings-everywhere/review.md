# Drawings on dashboard chart widgets, per-drawing hide, and the BTCUSD zero-bar fix (review pass 4)

Review of `git diff origin/feat/v3-fixes...HEAD` on `feat/drawings-everywhere` (13 commits, 0fb6d3e..95d47b5), against the requirements in plan.md and the user's messages 11–12. Pass 4 checks the one new commit, 95d47b5, against the two pass-3 findings, and re-checks the requirement list against the whole diff.

The branch shows a symbol's drawings on every dashboard chart widget of that symbol, on any timeframe. The widgets render, hit-test and drag them with the main chart's own drawing code, run under a per-widget overlay context. Every save goes through one change bus (`saveDrawingsFor` / `onDrawingsChange`), so a committed edit on any chart reloads every other chart of that symbol. Drawings get a stored `hidden` flag, which can be set from the object tree, the text bar and the widget selection bar, also while locked. "แสดงที่ซ่อนไว้ (N)" on a widget shows them again. Hide-all is one shared switch with an obvious state on every chart. Layout edit mode is easier to find, the BTCUSD zero bars were reproduced before the fix, and MT5 sync is unchanged. Commit 95d47b5 fixes both pass-3 findings: widget labels now use the widget symbol's digits, the lot is left out on other-symbol widgets, and the main chart keeps its selection by drawing id.

Watch for: nothing blocking. The merge step still has to run titlebar-scenario's 1200 px hit-test with the new "แดชบอร์ด" label (possible regression, as verification.md notes), because b9ab142 on the base branch removed that label.

**Verdict**: APPROVED

## High-level view

`OverlayCtx` now carries `symbol()` and `digits()`. The main overlay returns `S.symbol` and the main chart's `digits`. A widget returns its own symbol and `guessDigits(symbol)`, the same digits its price scale uses. `renderDrawing` and `measureShape` format prices through `pfmt`, which reads `curOverlay().digits()`. The Long/Short lot is shown only when the overlay symbol is `S.symbol`, because the planner's lot uses the main symbol's value per point. The only `fmt()` calls left in draw.ts and text-tools.ts are in the object tree and the context menu, and both only exist on the main chart.

The main chart's external reload saves the selected drawing's id before it reloads the list, then selects that id again, or clears the selection if the drawing is gone or hidden. This matches how the widget layer already tracks its selection (`selId`).

The requirements hold on the whole diff. Same-symbol widgets on every timeframe show the drawings and sync both ways when an edit is committed. Hide-all shows its state on the dashboard button (`aria-pressed`), on a badge on each widget and on a chip on the main chart. Per-drawing hide is stored, synced, and allowed while locked. Drag and edit work on widgets. Layout edit mode has a tooltip, a hint bar and the "แดชบอร์ด" label. New UI text is Thai. The mobile checks report no console errors. `mapDrawings` ignores `hidden`, so a hidden drawing is never removed from MT5, and a unit test pins this. One rule in `src/core/candles.ts` stops zero and null prices before any chart draws them.

<details>
<summary>Issues (1)</summary>

1. **Title-bar hit-test after rebase** — b9ab142 on origin/feat/v3-fixes removed the "แดชบอร์ด" label that this branch adds back. After merging, run titlebar-scenario's 1200 px hit-test with the label present before building the release.

</details>

<details><summary>Details</summary>

### Widget digits source

On a widget the digits come from `guessDigits(o.symbol)`, which uses `S.digits[sym]` when the broker has reported it and otherwise guesses from the symbol name (5 for six-letter FX pairs, 3 for JPY, 2 for metals and indices). A broker symbol that does not fit these patterns and has not been quoted yet can get the wrong digits, the same ones its widget price scale already uses (possible, low impact). A symbol change rebuilds the ChartBody, so `symbol: () => o.symbol` cannot go stale. Check (j) covers both fixes: EURUSD labels "1.08612" and "Long 1.08550" with no lot while XAUUSD is on the main chart, and the main selection staying on drawing 9203 after another source deletes 9201.

### Evidence

The FEAT-001 findings and the 669282c message record the reproduction before the fix (286/291, zero-bars checks and "desktop: no console errors" failing) and 291/291 after. For 95d47b5, verification.md and the commit message record typecheck clean, 244/244 unit tests and 313/314 UI checks. The one failure is the pine clipboard check, which also fails on the base commit 6dfb195 and was accepted earlier. The new check (j) passes, and the desktop, phone-layout and mobile no-console-errors checks pass. `git merge-tree --write-tree origin/feat/v3-fixes HEAD` reports no conflict, and I confirmed this result. The commit messages match the diff. I did not re-run the suites.

Not tested (carried from pass 3, none blocking): whole-shape moves (rect, long) on a widget with a different timeframe from the one the drawing was made on, unlocked delete from a widget, touch drag of a drawing on the mobile dashboard (the mobile check only confirms the drawing layer mounts), and the 1W header update.

</details>

<details>
<summary>File map</summary>

- `src/core/candles.ts`: new. Bar and price guards, `mergeQuote`.
- `src/core/drawing-ops.ts`: new. `isShown`, `setHidden`, `hiddenCount`, `allowed`.
- `src/chart/widget-drawings.ts`: new. Per-widget drawing layer (render, select, drag, add, hide, unhide, delete, sync). 95d47b5 passes symbol and digits into the context.
- `src/chart/drawings.ts`: change bus, shared hide-all state.
- `src/chart/draw.ts`: hidden skip, eye title and chip, object-tree eye and show-all, external reload (selection by id), extracted hit/drag/make helpers, Delete/clear and undo gated on the dashboard, `pfmt` labels.
- `src/ui/overlay.ts`: `OverlayCtx` (now with `symbol`/`digits`), `mainOverlay`, `withOverlay`.
- `src/chart/hooks.ts`, `src/chart/types.ts`: new hooks, `hidden`, `DrawDrag`.
- `src/chart/text-tools.ts`: ซ่อน button on the text bar.
- `src/core/mt5-drawings.ts`: comment that `hidden` is ignored.
- `src/app/app-data.ts`, `src/pages/dashboard/feeds.ts`, `ChartBody.svelte`: candle guards. ChartBody also wires the drawing layer, its digits and the badge.
- `src/pages/dashboard/Dashboard.svelte`, `dashboard.css`, `icons.ts`, `index.ts`: drawings button, edit tooltip and hint, "แดชบอร์ด" label, `feeds().min`.
- `src/app/learn.ts`, `src/chart/drawings-transfer.ts`: writes go through `saveDrawingsFor`.
- `style.css`, `README.md`, `scripts/build-core.mjs`: styles, feature line, NODE_ONLY.
- `tests/unit/candles.test.js`, `drawing-ops.test.js`, `mt5-drawings.test.js`, `tests/ui/zero-bars-scenario.js`, `drawings-scenario.js` (check (j) added), `run.js`.

Full diff: `git -C .worktrees/drawings-everywhere diff origin/feat/v3-fixes...HEAD`

</details>
