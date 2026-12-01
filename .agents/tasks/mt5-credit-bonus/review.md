# MT5 broker credit/bonus display (EA 1.06)

Adds `ACCOUNT_CREDIT` to the EA's `pos.acct` message as `credit`, carries it through `Account`/`MoneyAccount`/`combineAccounts`, and shows a "เครดิต/โบนัส" element in the MT5 account panel only when it is non-zero. Percentages and risk rules keep using Balance, so accounts with zero credit are unchanged. The change is small (9 files, +64/−18), and none of the protected files are touched.

Watch for: the new UI check in `tests/ui/run.js` never runs in the normal flow because the suite already crashes earlier in smart alerts (confirmed, per the report; it passed only with a local uncommitted guard). The EA was not compiled (confirmed, stated in the report).

**Verdict**: APPROVED

## High-level view

The EA change is one extra JSON field appended at the end of `acct`, with the version and hello build bumped from 105 to 106 so `ea-update.ts` redeploys it. There are no trading calls. An old EA simply omits `credit`, and the app reads that as 0.

Balance stays the denominator for all risk percentages and rules, because MT5 balance excludes credit and a bonus must not loosen the user's own limits. Equity and margin level keep MT5's meaning. The fallback floating P/L (equity − balance) now subtracts credit so a bonus does not appear as profit. Credit/bonus history deals stay skipped by the EA, so trading P/L, win-rate and balance reconstruction are untouched.

The UI adds one span in `.pos-acct`, placed after floating P/L so existing nth-child selectors hold. It also adds a small note in the all-accounts rows and totals line. The USD equivalent for USC accounts goes through the existing `eq()`/`fmtMoney` path, and USC credit is converted in totals. No CSS was changed.

<details>
<summary>Issues (3)</summary>

1. **New UI check does not run in the normal suite** — confirmed. It sits after the smart-alerts section, which crashes on base too, so the credit UI path has no regular regression coverage. Fix the smart-alerts crash separately, or move the block before it. Not blocking.
2. **EA not compiled** — confirmed. The MQL5 diff reads as valid (one more `%s` and one more `Num(...)` argument, same count and order), but it needs a MetaEditor compile and the manual steps in the report before release.
3. **`.pos-credit` class has no CSS rule** — possible. It inherits `.pos-acct span` styling, which is fine for "no restyling", but check the visual result on a real account (the screenshot exists).

</details>

<details>
<summary>Details</summary>

### EA field and version bump

`credit` is appended after `demo` in the same `StringFormat`, using the existing `Num()` helper (`string Num(double, int)` exists at line 387). The format string gained exactly one `%s` and the argument list one `Num(AccountInfoDouble(ACCOUNT_CREDIT), 2)`, so the argument count matches. A negative credit serialises as a valid JSON number. `#property version` and the hello `build` are both 106, and the `ea-update` unit test asserts they match. The deals loop still skips non-buy/sell types, with only the comment updated.

### Credit in totals and risk rules

`accountTotals` adds `credit` but `riskPct` still divides by balance, and the unit test asserts that `risk` and `riskPct` are identical with and without a 300 credit. `marginLevel` uses equity as MT5 does. `combineAccounts` adds a `credit` key only when some account has non-zero credit, so existing deepEqual expectations and the shape for ordinary accounts are preserved. In the all-accounts path each account's credit rides in its own `acct`, so up to 8 accounts are handled without new state.

### Gaps in test coverage

Unit tests cover parsing with and without credit, zero vs non-zero credit calculations, totals with USC conversion, and the build bump. Not tested in the regular flow: the Svelte rendering (see Issue 1). A negative credit would be displayed as a negative amount, which is acceptable and documented.

</details>

<details>
<summary>File map</summary>

- `mt5/PriceTrackerBridge.mq5`: credit field, version 1.06
- `src/core/mt5-protocol.ts`: `Account.credit?`
- `src/core/money.ts`: `creditOf`, `realEquity`, credit in totals
- `src/app/positions.ts`: per-account credit in all-accounts rows
- `src/ui/tabs/Positions.svelte`: credit span and notes
- `tests/unit/*`, `tests/ui/run.js`: new tests, build 106

Full diff: `git diff 63e07c2...HEAD` in `/Users/anuwat.t/_private/trader-tacking-mt5-credit-bonus`.

</details>
