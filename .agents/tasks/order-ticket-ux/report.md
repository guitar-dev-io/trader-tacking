# order-ticket-ux: "เปิดออเดอร์ใหม่" panel

Screenshots: before.png / after.png (dark theme, panel forced to 340px wide, LIVE account).

## Problem
Nine same-weight fields in a wrapping grid; direction and type hidden in dropdowns; price/SL/TP with no hint; multi-order fields always shown; the send button small and neutral.

## Changes (src/ui/trade/OrderTicket.svelte, one column so it fits the narrow panel and phones)
- Buy / Sell are two large buttons (green/red); the send button takes the side's colour and reads "Buy XAUUSD · ตรวจและส่ง…" (with "×N" for batches).
- Market / Limit / Stop is a segmented control, with a one-line hint for Limit/Stop saying where the price must be.
- Lot: − / + stepper and quick chips (0.01, 0.05, 0.1, 0.5, 1); label shows the 10 lot per order cap.
- Price field only appears for Limit/Stop, with the current ask/bid as placeholder. Live Bid/Ask line under Symbol.
- SL / TP labelled "(ราคา)" side by side.
- Multi-order (count + points step) folded into "สั่งหลายไม้", auto-open when count ≠ 1.
- Full-width send button. Preview list, error message, LIVE/DEMO pill and disclaimer are unchanged.

## Unchanged (safety)
Validation (`validateBatch`, 10 lot, 20 orders, SL/TP side, price side), the mandatory confirmation dialog, `show` gating on trading enabled, EA and bridge protocol. The button still only calls `ui.trading.open`.

## Tests
`tests/ui/trading-scenario.js`: the type is now chosen by clicking `[data-f=type][data-v=limit]` instead of setting a select. Nothing else changed.

Results: typecheck 0 errors; `npm test` 282/282; `npm run test:ui` 422 ok, 1 FAIL (`pine` clipboard check, a known failure unrelated to this change, noted in the trade-ux review).
