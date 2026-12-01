# Trading actions: bulk close, open, SL/TP behind a confirmation and an off-by-default gate

The change adds close/cancel, SL/TP edit and open (single, market/limit/stop, ladder) actions for MT5 accounts, each with bulk support. A pure core (`src/core/mt5-trade.ts`) holds the rules: 10 lots per order, 20 orders per batch, SL/TP side checks, exposure cap. The renderer opens a confirmation window before every send. The main process re-validates and gates (`trade-run.ts`). EA 1.10 re-checks the limits itself, is off by default and calls `OrderCheck` before the single `OrderSend`. Verification evidence in FEAT-001/002 and the commits (typecheck clean, 268 unit, 336 UI incl. mobile scenarios) was read, not re-run.

Watch for: confirmation and the typed LIVE word are enforced only in the renderer (confirmed, documented decision); the EA's "20 orders" is a rate limit (20 lines per 10 s), not a per-batch limit (confirmed, documented); EA 1.10 was never compiled or run on a demo account (confirmed, stated by the coder).

**Verdict**: APPROVED

## High-level view

Rules live once in the core and run three times: in the window before the confirmation is shown, in the main process against the live positions snapshot, and in the EA with its own constants. Volume above 10 lots, more than 20 items, SL/TP on the wrong side and duplicate tickets are rejected at each layer; nothing is rounded or split.

Trading is off by default in four places: the settings default and migration (anything other than `true` stays off, and a new rules version switches it off again), the main gate (enabled + accepted rules + demo or live switch; unknown account type counts as real), the confirmation window (real accounts need the typed word LIVE every time), and the EA inputs (`InpAllowTrading`, `InpAllowLive` default false, plus the terminal's algo-trading permission).

A batch is validated as a whole and refused as a whole, but once it is sent each order gets its own result. One failure does not stop the rest, a missing reply becomes "unknown" and is never retried, and a dropped link marks in-flight orders unknown.

Tests use fake EAs on loopback sockets and mocked IPC handlers; no real terminal is involved. Mobile/web builds keep trading hidden because the UI keys off the presence of the desktop-only IPC calls.

<details>
<summary>Issues (5)</summary>

1. **Confirmation only in the renderer** (confirmed, non-blocking) — `mt5-trade` in main accepts any well-formed request, and `trade-settings {live:true}` does not require the typed word. If a stronger guarantee is wanted, have main issue a one-time token when the confirmation is accepted and require it in `mt5-trade`. The author documented this as a deliberate trade-off (`main.ts`).
2. **EA 20-order limit is a rate limit** (confirmed, non-blocking) — the EA allows 20 TRADE lines per 10 s, so a direct sender could place 120 per minute. It cannot see batch boundaries; documented as a backstop. Acceptable unless a protocol-level batch id is wanted.
3. **EA not compiled or run** (confirmed, non-blocking) — the MQL5 code was only checked by regex-based unit tests. Compile in MetaEditor and run on a demo account before release.
4. **Long worst-case batch time** (likely, non-blocking) — orders go one at a time with a 10 s timeout each, so 20 unresponsive orders hold the window "sending" for up to ~200 s with no cancel. Consider an overall batch deadline.
5. **Close-all above 20 positions is refused as a whole** (confirmed, non-blocking) — correct per the limit, but the user must select a subset by hand; a hint in the blocked message would help.

</details>

<details>
<summary>Details</summary>

## Where the confirmation and LIVE gate really sit

`app/trading.ts` is the only path that calls `mt5Trade`, and `confirm()` runs only from the window's "ยืนยัน" button, which is disabled until the typed LIVE word matches for real accounts. The main process never learns whether a confirmation happened; it enforces enabled, accepted terms, the live switch and account type. The same holds for the Settings live switch: the typed word is checked in `setLive`, while the main handler takes `{live:true}` from anyone once trading is enabled. For a local, sandboxed single-user app this is defensible and the comment in `main.ts` says so, but it means "confirmation before every send" is a UI guarantee, not a main-process one. A test hook (`PT.TRADING`) is also exposed through `def`; it still goes through the same gate.

## EA limits and the 20-order rule

The EA hard-codes `PT_MAX_LOTS = 10` and rejects (never rounds) volumes above it, off the symbol step or outside min/max. Closing a position above 10 lots with vol 0 is refused with a "close in parts" message in all three layers. The per-batch 20 limit cannot exist in the EA because each order arrives as its own line, so it uses 20 lines per 10 s. Rejected lines count toward that window too. The app side chains batches per account so two windows cannot interleave.

## Failure modes

Batch-level refusals (too many, any invalid item, exposure over the cap) return one error per row and send nothing, which matches the window's "ไม่ส่งอะไรเลย" text. After sending, results are keyed per order and summarised as ok / failed / unknown. A timeout does not abort the rest of the batch, so later orders still go out after an unknown one; the window tells the user to check MT5.

## Logging and secrets

Trade logs carry op, symbol, ticket, lots and result codes only. The EA's `PrintFormat` states it logs nothing about the account. No passwords or tokens are touched.

## Scope

Edits to README, site pages, legal/setup text, `package.json` description and the old "read-only" comments are consequences of the feature making those claims false. The `isReadOnlyCommand` change correctly returns false for TRADE. No unrelated refactors were found. The old unit assertion "EA contains no trading call" was replaced by assertions that trading is off by default and a single `OrderSend` follows `OrderCheck`.

</details>

<details>
<summary>File map</summary>

Core/main: `src/core/mt5-trade.ts` (rules, wire, snapshot binding), `src/main/trade-run.ts` (gate), `src/main/mt5.ts` (bridge.trade), `main.ts`/`ipc.ts`/`preload.ts`/`types.ts`/`settings-migrate.ts` (IPC, settings, migration). EA: `mt5/PriceTrackerBridge.mq5` (1.10 TRADE). UI: `src/app/trading.ts`, `src/ui/trade/*`, `Positions.svelte`, `Settings.svelte`, `positions.ts`. Text: README, site, legal/setup copy. Tests: `tests/unit/mt5-trade*.test.js`, `tests/ui/trading-scenario.js`. Full diff: `git diff 321485f..HEAD` in the worktree.

</details>
