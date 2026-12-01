# MT5 panel UI polish

Assumption: "ui ตรงนี้" = the MT5 orders panel ("ออเดอร์ของฉัน (MT5)") + the risk-rule card + toast placement. Other panels untouched.

Screenshots (.agents/tasks/mt5-panel-ui-polish/screenshots/): before.png, after.png (desktop 1100px), after-mobile.png.
Note (iteration 2): after-mobile.png is the 420px-wide desktop build; the banner had expired there and the side panel is collapsed, so it only shows the layout does not break. The mobile rules (body.mobile/body.m2 left/right 8px) were added from the CSS, not visually verified on the Capacitor build.
Old note: after-mobile.png is the desktop build in a 420px-wide window (side panel collapsed, toasts had expired); the Capacitor/www mobile layout does not show this panel in the existing harness, so it was not captured separately. The new CSS has no fixed widths and the grids use 1fr columns.
Screenshots came from a temporary copy of tests/ui/run.js (smart-alerts block skipped to avoid the known crash; deleted, not committed).

## Change (only positions.css, appended "visual polish" block; commit on feat/mt5-panel-ui-polish)
- Header: divider, pill badges tinted (DEMO amber / REAL green).
- Account summary: dim 10.5px labels, 16px bold values, currency/leverage as a pill.
- Margin/risk grid: separate tiles (border + surface-2), 14px values, red/green tinted chips for loss/profit values, odd last tile spans full width.
- Risk card: header with divider, status pill tinted, "แก้กฎ" is a subtle bordered button (hover/focus accent) instead of blue underlined link, thicker meters, larger meter values, divider before the issue list.
- Risk banner (#risk-banner, review fix): now anchored left of the side panel (right: --side-w + 10px, hide-side and mobile variants), so it no longer covers the MT5 card header/badges. after.png re-captured with banner and header both visible.
- Toasts: positioned from --side-w (side panel width) instead of a fixed 340px, so they no longer overlap the panel; width capped to the viewport; hide-side and mobile cases kept.
- No markup, text, IDs/classes or behavior changed.

## Tests (in worktree)
- npm run typecheck: pass
- npm test: 146/146 pass
- npm run test:ui: 70/74; failures identical to base: tools section render, 2 smart-alerts checks, suite crash.


## Iteration 2 results (commit on feat/mt5-panel-ui-polish)
- typecheck: pass; npm test: 146/146; test:ui: 70/74, same 4 known failures (tools section, 2 smart-alerts, suite crash).
- Screenshots: the harness loads the built renderer, so `npm run build:renderer` is needed before CSS changes show.
