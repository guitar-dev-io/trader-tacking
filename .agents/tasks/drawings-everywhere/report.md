# Report: drawings everywhere (landed on origin/feat/v3-fixes)

Branch `feat/drawings-everywhere` was rebased onto origin/feat/v3-fixes at b9ab142 (which includes the title-bar fix from fix/titlebar-click) and pushed as a fast-forward. origin/feat/v3-fixes is now at **ad18a90**.

## Requirements

| # | Requirement | Status | Note |
|---|---|---|---|
| 1 | Drawings show on dashboard chart widgets of the same symbol (every timeframe) and sync both ways | partial | Shown on every same-symbol widget on any timeframe and synced through one change bus (`saveDrawingsFor` / `onDrawingsChange`) when an edit is committed (drop, add, delete, hide, colour). Positions do not stream while the mouse is moving. On a widget you can add hline, vline, trend, ray, channel, fib, fibext, rect, long, short and the arrows. Text, callout, brush, measure and alert can only be added on the main chart; a widget shows "เครื่องมือนี้ใช้ได้บนกราฟหลัก — กดชื่อ symbol เพื่อเปิด". |
| 2a | Hide/show all drawings | done | One shared session switch (`setAllHidden`) for the main chart and all widgets. The state shows on the dashboard drawings button (`aria-pressed`), on a badge on each widget and on a chip on the main chart. |
| 2b | Hide one drawing | done | Stored `hidden` flag that persists and syncs. Set it from the object tree eye, the text bar ซ่อน and the widget selection bar, also while locked. "แสดงที่ซ่อนไว้ (N)" on a widget shows them again (user-chosen option 1). |
| 3a | Drag/edit drawings on widgets | done | Widgets use the main chart's render, hit-test and drag code through a per-widget overlay context. The global lock applies. Labels use the widget symbol's digits; the Long/Short lot only shows on the main symbol. Not tested: whole-shape moves across timeframes, unlocked delete from a widget, touch drag on the mobile dashboard. |
| 3b | Layout drag/resize easy to find | done | "แก้ไขเลย์เอาต์" has a tooltip and a hint bar that explains the grip (reorder) and the corner (resize). Resizing now has a UI test. |
| 4 | Easy to find the dashboard | done | The title-bar grid button shows "แดชบอร์ด" (hidden at ≤ 1180 px, like เรียนรู้). This is user-confirmed (plan.md), so it was kept through the rebase even though b9ab142 removed it. After the rebase the full title bar overflowed the window, so ad18a90 lets `#sym-title` shrink and every title-bar button stays clickable. |
| 5 | BTCUSD 1H widget zero-price bars | done | Reproduced before the fix (zero-bars scenario failed), fixed in 887274e. See the root cause below. |

## BTCUSD root cause

`tickFeeds()` in `src/pages/dashboard/feeds.ts` folded every live quote into the forming bar without checking the price. A bid of 0 set the bar's low to 0, which stretched the price axis down to 0. A null bid put a null close into the series ("Value is null"). The fix is a shared set of candle checks in `src/core/candles.ts` (`isValidBar`, `cleanBars`, `validPrice`, `mergeQuote`), used by the dashboard feeds, the main chart's tick path and ChartBody, so a zero or null price never becomes a bar.

## MT5 sync decision

Unchanged. `mapDrawings` ignores `hidden`, so hidden drawings are still sent to MT5 and are never deleted there. Hiding one drawing or all of them does not trigger a re-push, because the signature is built from the mapped objects only. A unit test pins this behavior. Only the main chart symbol's drawings are pushed, as before.

## Commits pushed (b9ab142..ad18a90)

- ad18a90 fix(titlebar): let #sym-title shrink so the right-hand buttons stay in the window
- 05d624f fix(dashboard): widget labels use the widget symbol's digits, keep main selection by id
- 48bd8d9 feat(dashboard): แสดงที่ซ่อนไว้ (N) button on chart widgets
- 437a880 fix(dashboard): live 1W header, undo on other-symbol widgets, drag freeze, lesson double save
- d8953aa chore: undo the whole-file reformat of run.js, mt5-drawings.ts, types.ts, drawings.ts
- e1a0224 feat(dashboard): title-bar grid button shows the แดชบอร์ด label
- 689ad2c docs: README drawings on dashboard
- f75777e test(ui): drawings on widgets, hide, lock, resize + screenshots
- 6b45100 feat(dashboard): hide/show drawings button + layout edit hint
- 0cfa205 feat(dashboard): drawings on chart widgets, synced with the main chart
- 7d0d008 refactor(chart): overlay context + shared drawing hooks
- 80c4fac feat(drawings): hide one drawing (object tree / ซ่อน), shared hide-all state, change bus
- 24d2bbb test(ui): zero-bars scenario
- 887274e fix(dashboard): never build or draw zero-price bars (BTCUSD widget)

## Rebase

The rebase had conflicts only in `tests/ui/run.js`, caused by the whole-file reformat in the old 26b5e2e that 6b1e622 later undid. I resolved them by keeping the base file and adding only the branch's dashboard-label check. The other changes from both sides were kept.

## Tests

Before the rebase (95d47b5, base 6dfb195):
- `npm run typecheck`: clean (svelte-check 0 errors, 0 warnings)
- `npm test`: 244/244 pass
- `npm run test:ui`: 313/314 pass; the only failure is the known pine clipboard check

After the rebase, before the fix (05d624f on b9ab142):
- `npm run typecheck`: clean
- `npm test`: 244/244 pass
- `npm run test:ui`: 317/321; pine clipboard plus 3 titlebar hit-tests (1400, 1200, 1100 px) failed. The settings, side, theme and dash buttons were outside the window: with MT5 down (ราคาอ้างอิง pill), the offline sync pill, the news chip and the แดชบอร์ด label, the bar was about 1457 px wide.

After the fix (ad18a90, the pushed head):
- `npm run typecheck`: clean (svelte-check 0 errors, 0 warnings)
- `npm test`: 244/244 pass
- `npm run test:ui`: 320/321 pass; the only failure is the known pine clipboard check (it also fails at 6dfb195). All 11 titlebar checks pass.

## Screenshots

- Drawings on a widget: [drawings-widget.png](drawings-widget.png)
- Hidden drawing: [drawing-hidden.png](drawing-hidden.png)
- Widget drag: [widget-drag.png](widget-drag.png)
