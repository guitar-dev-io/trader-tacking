# Review: trade-ux (82be1f9...HEAD, commit d626e41)

Verdict: APPROVED. No blockers.

Evidence (read, not re-run):
- Verification in the commit message: typecheck clean, npm test 269/0, test:ui 354/355. The only failure is the 'pine' clipboard check, which the coder says also fails at base. New tests: unit test for partial close (over volume, below min lot, wrong step) and a UI scenario for SELL/BUY via confirmation, partial close, toolbar, fold and LIVE styling, with mt5Trade mocked.
- Order bar: `OrderTicket.svelte` `go(side)` only calls `ui.trading.open`, which leads to TradeConfirm. Nothing is sent from the bar. The 10-lot and 20-order checks still run through `validateBatch`. The bar is hidden unless `cfg.enabled`. The bar and the panel variants are exclusive via `body.mobile`, which `src/app/ui.ts` sets before mount. `#order-bar` exists in index.html. LIVE adds a badge, a top border and warning-styled buttons. Direction dropdown removed.
- Partial close: `closePart` and `closePct` go through `request()`. `validateItem` checks lot > 0, 0.01 step, 10-lot cap, posVol and `checkLotSpec` (min lot and step). `bindToSnapshot` re-binds posVol, vmin and vstep in both the renderer and `src/main/trade-run.ts`. The EA's existing `TradeVolume` and "volume is larger than the position" checks remain the final guard. The CLOSE command is unchanged. The EA only adds read-only vmin/vstep to the symbol JSON, and the new Position fields are optional, so older EAs still work (the checks are skipped and the EA validates).
- Toolbar: it shows only while rows are selected. The labels are clearer. Handlers are unchanged and still go through confirmation.
- EA (.mq5, read only, not compiled): the StringFormat adds two `%s` placeholders with two matching `Num(...)` arguments, so the change is syntactically consistent.

Residual note (not a blocker): the .mq5 still needs compiling in MetaEditor and a DEMO test, as the coder said.
