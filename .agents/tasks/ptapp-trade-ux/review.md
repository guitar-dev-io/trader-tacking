# Review ptapp-trade-ux (cce8090 vs 40864cd)

Verdict: APPROVED. No blockers.

Evidence
- Base safety unchanged: no diff in src/main; mt5-trade.ts only adds checkLotSpec (extra check on partial close) and carries vmin/vstep through bindToSnapshot. MAX_LOTS, MAX_BATCH, exposure, confirmation, typed LIVE and trading-off defaults are untouched. BUY/SELL, closePart and closePct all go through ui.trading.open / request(), so they open the confirmation window; nothing sends directly.
- Partial close: the EA CLOSE|ticket|vol command already validates volume against the position and TradeVolume (min/step) (mq5 ~1081-1110). Only vmin/vstep were added to the position JSON (read-only fields), so the protocol is not extended. Older EAs skip the app-side spec check and the EA still validates. 25% below min lot is passed on and blocked, not rounded up.
- Row detail line shows ticket, time, SL/TP ('-' if unset), swap; the existing SL loss figure is kept. One toolbar appears when rows are selected.
- Tests cover over volume, below min lot, wrong step, BUY/SELL confirmation (cancel and confirm), SL/TP set and unset, and LIVE styling. The recorded results are typecheck clean, npm test 283/283 and test:ui 443/443. The 'pine' failure was shown to exist at base 40864cd (422/423).
- The .mq5 was not compiled here (no MetaEditor); the commit message states this. The change there is two extra SymbolInfoDouble fields in an existing StringFormat, and a DEMO test is needed.
- Other base features were not touched (only index.html gets the #order-bar slot).
