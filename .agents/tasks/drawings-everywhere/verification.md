# Verification: feat/drawings-everywhere (iteration 1, cross-FEAT integration)

Worktree: /Users/anuwat.t/_private/trader-tacking/.worktrees/drawings-everywhere, branch feat/drawings-everywhere, base 6dfb195.

## Integrated tree before fixes (1ab42e0, all three FEATs)
- `npm run typecheck`: clean (tsc x2, svelte-check 0 errors / 0 warnings)
- `npm test`: 244/244 pass
- `npm run test:ui`: 309/310 pass. Only FAIL: the known pine clipboard check
  ("pine: modal shows a v6 script ... Copy puts it on the clipboard", copied 57), which also fails at 6dfb195 on this machine. Accepted.
  "desktop: no console errors" and "mobile: no console errors" pass.

## Seams checked (no code change needed)
- Candle cleaning (FEAT-001) feeds the widget drawing layer (FEAT-003): ChartBody's shownBars is the cleaned series data, so drawing x/y never map onto zero bars.
- Per-drawing `hidden` and hide-all (FEAT-002) apply on widgets (FEAT-003): widget render skips `d.hidden` and renders nothing while `S.hidden`; hitTestList skips both; the selection bar hides for hidden drawings; onVisibilityChange clears the widget selection.
- Change bus: widget saves use `saveDrawingsFor(sym, list, widgetId)`; the main chart reloads non-'main' saves for `S.symbol` with one undo step; widgets reload every save except their own echo. Main-chart undo saves as 'main' and widgets follow.
- Lock: `allowed()` from src/core/drawing-ops.ts is used on both the main chart and widgets (hide allowed while locked, move/delete blocked).
- MT5: src/app/mt5-drawings.ts reads the live `drawings` binding of the main chart, so widget edits on the main symbol reach MT5 after the main chart reloads them. Hidden drawings are still sent (decision below).

## Fix in this iteration
- Plan "User-confirmed requirement": #dash-btn shows the text label "แดชบอร์ด" next to the grid icon; the label hides at <= 1180 px. FEAT-003 had not done it.
  The index.ts line is byte-identical to 6f850b4's on origin/feat/v3-fixes, whose net diff for that file vs 6dfb195 is zero, so a rebase applies it cleanly. The CSS is in dashboard.css (not learn.css) to stay clear of b9ab142's learn.css hunk.
  New check in tests/ui/run.js (dashboard block): label shown at 1400 px, hidden with the icon kept at 1100 px.
  Merge-step note: b9ab142 removed this label as "unrequested". After the rebase, run titlebar-scenario's 1200 px hit-test with this label present.

## After the fix
- `npm run typecheck`: clean (svelte-check 0 errors / 0 warnings)
- `npm test`: 244/244 pass
- `npm run test:ui`: 310/311 pass. Only FAIL: the known pine clipboard check (accepted). The new แดชบอร์ด label check passes; both no-console-errors checks pass.

## Facts from the FEATs
- BTCUSD root cause (FEAT-001): tickFeeds() in src/pages/dashboard/feeds.ts folded every live quote into the forming bar without checking the price. A bid of 0 set low = 0, which stretched the axis to 0-100,000. A null bid put close = null into the series ("Value is null"). Fixed with src/core/candles.ts (isValidBar, cleanBars, validPrice, mergeQuote).
- MT5 sync decision: unchanged. mapDrawings ignores `hidden`, so hidden drawings stay on MT5, and the signature does not change on hide (unit test pins this). Pushing covers only the main chart's symbol.
- Screenshots: /Users/anuwat.t/_private/trader-tacking/.agents/tasks/drawings-everywhere/drawings-widget.png, drawing-hidden.png, widget-drag.png

# Iteration 2 (review.md findings)
Commits: 6b1e622 (chore: undo the whole-file reformat), f7a624e (fix(dashboard): live 1W header, undo on other-symbol widgets, drag freeze, lesson double save).
- Finding 1 (reformat): tests/ui/run.js, src/core/mt5-drawings.ts, src/chart/types.ts and src/chart/drawings.ts are back in the base style. Diff vs 6dfb195 is now run.js +18, mt5-drawings.ts +2 (comment), types.ts +14 (hidden, DrawDrag), drawings.ts +27/-3 (change bus). `git merge-tree --write-tree origin/feat/v3-fixes HEAD` reports no conflict. Cause: the IDE formats files on save when they are written through the editor tools (it re-formatted drawings.ts and drawings-scenario.js again during this iteration); these files were written from the shell instead.
- Finding 2 (1W header): tickFeeds notifies on every tick again; mergeQuote still guards the bars.
- Finding 3 (undo): on the dashboard, Ctrl/Cmd+Z/Y are a no-op while the last drawings save was for a symbol other than S.symbol. Main-symbol widget edits stay undoable. New UI check covers both.
- Finding 4 (freeze): the widget's reload handler calls freeze(S.tool !== 'cursor') when it drops a drag.
- Finding 5 (unhide on the dashboard): not done, needs a product decision (adds a visible control); asked the user.
- Finding 6 (lesson double save): same-symbol import saves once through saveDrawingsFor; the main chart reloads from the bus.
## Results on f7a624e
- `npm run typecheck`: clean (svelte-check 0 errors / 0 warnings)
- `npm test`: 244/244 pass
- `npm run test:ui`: 311/312 pass. Only FAIL: the known pine clipboard check (accepted, also fails at 6dfb195). New check "Ctrl+Z on the dashboard never reverts the main symbol ..." passes; desktop, layout (phone) and mobile no-console-errors pass.

# Iteration 2, after the user's decision on finding 5
- The user chose option 1 (recorded in plan.md). Commit a4aa13a: each chart widget shows "แสดงที่ซ่อนไว้ (N)" in the selection-bar spot while its symbol has hidden drawings; one click unhides them in every chart and in the store (also while locked). New UI check in drawings-scenario.js.
- Toast and the ซ่อน tooltip on the widget now point to this button instead of the main chart's object tree.
## Results on the final commit
- `npm run typecheck`: clean (svelte-check 0 errors / 0 warnings)
- `npm test`: 244/244 pass
- `npm run test:ui`: 313/313 pass (the known pine clipboard check, flaky on this machine, passed on this run). Both new checks (แสดงที่ซ่อนไว้, dashboard Ctrl+Z) pass; desktop, layout (phone) and mobile no-console-errors pass.
- `git merge-tree --write-tree origin/feat/v3-fixes HEAD`: no conflict.
# Iteration 3 (review pass 3 findings)
Commit: 95d47b5 (fix(dashboard): widget labels use the widget symbol's digits, keep main selection by id).
- Finding 1 (digits and lot on other-symbol widgets): `OverlayCtx` now has `symbol()` and `digits()` (main: `S.symbol` / `digits()`; widget: its symbol / `guessDigits` from ChartBody). `renderDrawing` and `measureShape` format prices with `curOverlay().digits()`. The Long/Short lot is shown only when the overlay symbol is `S.symbol`.
- Finding 2 (main selection): the main chart's `onDrawingsChange` reload remembers the selected drawing's id and re-selects that id (cleared if gone or hidden).
- New UI check (drawings-scenario (j)): on the EURUSD widget with XAUUSD (2 digits) on the main chart, labels read "1.08612" and "Long 1.08550" with no lot; after another chart deletes an earlier drawing, the main selection stays on drawing 9203.
## Results on 95d47b5
- `npm run typecheck`: clean (svelte-check 0 errors / 0 warnings)
- `npm test`: 244/244 pass
- `npm run test:ui`: 313/314 pass. Only FAIL: the known pine clipboard check (accepted, also fails at 6dfb195). The new check passes; desktop, layout (phone) and mobile no-console-errors pass.
- `git merge-tree --write-tree origin/feat/v3-fixes HEAD`: no conflict.
