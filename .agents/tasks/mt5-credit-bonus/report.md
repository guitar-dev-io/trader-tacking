# MT5 credit / bonus support — report

Branch `feat/mt5-credit-bonus` (base 63e07c2). **The EA was NOT compiled** (needs MetaEditor); the MQL5 change was reviewed by reading it only.

## Decisions
1. **Risk % denominators: unchanged, still Balance.** MT5 `ACCOUNT_BALANCE` excludes credit, equity includes it. Percentages ("-1.9% of Balance", per-trade / open-risk / daily-loss rules, MM plan) keep using Balance, so a bonus cannot silently loosen the user's own risk rules. Zero-credit accounts are bit-for-bit unchanged (`combineAccounts` only adds a `credit` key when non-zero, existing deepEqual test untouched).
2. **Equity and margin level keep MT5's meaning** (equity includes credit, margin level = equity / margin, as MT5 shows it). The fallback floating P/L (`equity − balance`, used only when no money view) now subtracts credit, otherwise a bonus would appear as floating profit. "Real money" = `realEquity()` = equity − credit; shown only in the credit tooltip (kept small, no extra column).
3. **History: credit/bonus deals stay hidden** (EA still skips them). They never change `ACCOUNT_BALANCE`, so trading P/L, win-rate, deposit detection and balance reconstruction stay correct. A broker removing the bonus (negative credit deal) is therefore harmless; the live amount just drops in `acct.credit`. Showing them as their own rows would need a new deal side and touch journal import/stats: out of scope, small additive protocol kept.
4. **Label:** "เครดิต/โบนัส" with sub-text "ถอนไม่ได้" (not withdrawable) and a tooltip explaining equity/balance/risk-% treatment and real money. Broker-neutral, nothing BREX-specific. Shown only when credit ≠ 0 (a negative value would also show).

## Changes
- `mt5/PriceTrackerBridge.mq5`: version 1.05→1.06 (header + hello `build` 106, so `ea-update.ts` redeploys), `pos.acct.credit = ACCOUNT_CREDIT`. Read-only; no trading calls added.
- `src/core/mt5-protocol.ts`: `Account.credit?` (absent for old EA = 0), comment fix.
- `src/core/money.ts`: `creditOf`, `realEquity`, `AccountTotals.credit`, `combineAccounts` credit (USC→USD aware, only when non-zero).
- `src/app/positions.ts`: per-account credit in the "all accounts" rows (multi-account, up to 8: credit rides in each account's `acct`, stored by mt5.ts unchanged).
- `src/ui/tabs/Positions.svelte`: credit span in `.pos-acct` (after floating P/L so existing nth-child selectors hold; existing classes, no CSS change), credit note in all-accounts rows and totals line, USD-equivalent for USC via existing `usdEquivalent`.
- Tests: `tests/unit/money.test.js` (zero vs non-zero credit, totals, realEquity), `core-ts.test.js` (pos with/without credit), `ea-update.test.js` (build 106), `tests/ui/run.js` (credit check).

## Results
- `npm run typecheck`: 0 errors, 0 warnings. `npm test`: 149/149 pass.
- UI suite (`npm run test:ui`): base (stash, same machine) = 70/74 passed; with my change = 70/74, identical failures (4 known: tools section, 2 smart alerts, "suite crashed" in smart alerts). The suite crashes before the MT5 money section on both, so my UI check does not run in the normal flow. To exercise it I temporarily guarded the smart-alerts crash locally (not committed): my new check **passes** (credit hidden at 0; with 300 it shows "เครดิต/โบนัส $300.00 ถอนไม่ได้", Equity $1,295.30, Balance $1,000, floating +$5.30, SL −$19.30 (−1.93%)). In that guarded run other later sections fail intermittently (accounts, risk rules, etc.); the same set fails with my block removed, so they are environment/pre-existing, not from this change.
- Screenshot: `/Users/anuwat.t/_private/trader-tacking/.agents/tasks/mt5-credit-bonus/money-panel-credit.png`.

## Manual MT5 test steps
1. Compile `PriceTrackerBridge.mq5` in MetaEditor (expect 0 errors; `Num(AccountInfoDouble(ACCOUNT_CREDIT),2)` is the only new call). Or let the app redeploy it (build 105→106) and check the compile log.
2. Attach to a chart on an account with credit (real bonus, or demo where the broker can set credit). Panel shows "เครดิต/โบนัส $X ถอนไม่ได้"; Equity = Balance + credit + floating.
3. On an account with 0 credit: no credit element, panel identical to before.
4. Open a position with SL: "% ของ Balance" matches Balance (not Equity); risk rules unchanged.
5. Have the broker remove the credit: element disappears, history/win-rate unchanged.
6. Old EA (105) still connected: no errors, no credit shown.
7. Two accounts, one with credit: "ทุกบัญชีรวมกัน" shows the note on that row and "(รวมเครดิต/โบนัส …)" in the total.
