# Trading safety review, release v3.1.0

Worktree: `.worktrees/release-v3.1.0` (branch release-v3.1.0). Commits reviewed: b774b49 (backend), ab3e968 (UI), 5a73ceb, 87eb894 (those are the cherry-picked a54c23f, 93d0640, 82be1f9 and the merge check). Recorded evidence, not re-run: b774b49 "npm test 268 pass, EA compile not run"; ab3e968 "typecheck clean, npm test 268/268, test:ui 335 ok except known pine clipboard, mt5-trade mocked"; 87eb894 "npm test 280/280, test:ui 374/374". One narrow spot-check was run (see F1), nothing was modified.

## Verdict: APPROVED (no blocking finding; notes only)

## History
- Pass 1: CHANGES_REQUESTED. F1 (blocking, small-fix): a line break in a symbol injected a TRADE line past the gate and the confirmation.
- Pass 2: F1 resolved by 922d1ba (below). Checks 3 and 4 now PASS. No new blocker.

### Pass 2 verification of 922d1ba
- `src/main/mt5.ts:90-92` `send(line, allowTrade=false)` refuses any line matching `/[\u0000-\u001f\u007f]/` and any `^TRADE\|` line unless `allowTrade`. The only `send(..., true)` is `tradeOne` (`mt5.ts:300`). All other callers (lines 158, 160, 238, 249, 254, 265, 273 drawing lines, 342 WATCH) go through the refusing path, so no second line can reach the EA's `\n` splitter (`mq5:269-277`) and no TRADE line is sent outside `tradeOne`.
- `watch()` skips unsafe symbols (`mt5.ts:332`), `resolve()` returns '' for them, `addSymbol` rejects them (`main.ts:221`), so already-persisted bad symbols are not resent on reconnect. `isSafeSymbol` also rejects whitespace, `|` and `,`.
- Tests: `mt5-trade-bridge.test.js` two new cases (line break in WATCH/HIST/SUB leaves zero TRADE lines on the fake-EA socket; isSafeSymbol/resolve cases), recorded as failing before and passing after. Recorded: npm test 282/282, typecheck 0 errors. Not re-run.

## 1. Trading is OFF by default and must be switched on in settings: PASS
- `src/main/main.ts:101` default `trading: { enabled: false, live: false, terms: 0, maxExposure: 0 }`.
- `src/main/settings-migrate.ts:12-14`: `on = accepted && t?.enabled === true`; anything missing, corrupt or a string stays off. `live` needs `on`. A new `TERMS_VERSION` switches it off again.
- `src/main/main.ts:560-570` `trade-settings`: `enabled = terms === TERMS_VERSION && ...`, `live = enabled && ...`. Enabling needs accepted terms.
- `src/main/trade-run.ts:41-42` refuses when `!deps.trading.enabled` or `terms !== TERMS_VERSION`.
- EA is a second off switch: `mt5/PriceTrackerBridge.mq5:49-50` `InpAllowTrading = false`, `InpAllowLive = false`; `TradeGate` (796-805) rejects.
- Test: `tests/unit/mt5-trade-bridge.test.js` (settings-migrate + gate cases).

## 2. Every order or close needs an explicit confirmation in the renderer: PASS (by design, renderer only)
- All UI entry points call `request()` (`src/app/trading.ts:46`): `closeSelected` 89, `closeAll` 96, `setSltp` 102, `open` 127. `request` only sets `pending` and the modal; it never sends.
- The only sender is `confirm()` (`trading.ts:61-80`): requires `m.state === 'confirm' && pending`, and for a real account `phrase.trim() === m.phrase` (`LIVE`). `pending = null` before the await, so a double click cannot send twice. The button is `disabled={!okToSend}` (`TradeConfirm.svelte:39`).
- `vcg.mt5Trade` is called at one place only (`trading.ts:69`).
- Main does not verify that a confirmation happened. This is the documented decision (`main.ts:555-556`) and matches the task wording ("in the renderer"). Note N1.

## 3. Main-process bridge refuses TRADE unless the gate is on: PASS (F1 fixed in 922d1ba)
- Gate in `runTrade` (`src/main/trade-run.ts:37-57`): trading enabled, terms accepted, demo-or-live (unknown account type counts as real, line 47-48), per-item validation, snapshot binding, exposure. Good for the `mt5-trade` IPC path.
- The only caller of `Bridge.trade()` is `trade-run.ts:59` (grep `\.trade(`).
- But the gate is not at the socket. `src/main/mt5.ts:89` `send(line)` writes any string plus `\n` with no check, and `isReadOnlyCommand` (`mt5-protocol.ts:100`) is only used by tests. A symbol that contains a line break reaches the EA as a second line. See F1.

## 4. No TRADE reachable from MCP / Claude, remote API, deep links or alerts without confirmation: PASS (F1 fixed in 922d1ba)
Every path that names TRADE or the trade IPC:
- IPC `mt5-trade` / `trade-settings`: `preload.ts:79-80`, handlers `main.ts:557,560`. Used only by `src/app/trading.ts:69,28,137-148`.
- MCP tools (`src/mcp/price-tracker-mcp.ts:44-97`): read-only tools plus `open_chart`, `draw_on_chart`, `add_symbol`; none maps to trade.
- Remote API (`src/main/api.ts:75-91`): GET reads, `POST/DELETE /api/symbols`, `POST /api/cmd/<name>`. `/api/cmd` forwards to the renderer table `CMDS` (`src/app/claude-bridge.ts:174-185`: indicator, view, open_chart, candles, analysis, bounce, draw, clear_drawings, plan, chart_rect, ...). No trade command, and `ui.trading` is not reachable from it.
- Deep links: none. `AndroidManifest.xml` has only MAIN/LAUNCHER, no `setAsDefaultProtocolClient`, no `open-url` handler in `main.ts`.
- Alerts / webhook / Telegram (`src/main/notify.ts`): outbound only.
- Forex Factory window (`main.ts:524`): sandboxed, no preload, so no `vcg.mt5Trade`.
- The bypass is indirect: `POST /api/symbols` (and MCP `add_symbol`, `open_chart`) accept a symbol string that is written unfiltered into a socket line. F1.

## 5. EA 20/10 s backstop and limits as documented: PASS
- `PriceTrackerBridge.mq5:75-77` `PT_MAX_LOTS 10`, `PT_MAX_RATE 20`, `PT_RATE_SECS 10`. `TradeGate` 819-831 keeps the timestamps of the last 10 s, refuses at `keep >= 20`, replies "at most 20 per 10 seconds". Comment 818 and `Settings.svelte:379` call it a backstop; app limits are 10 lot and 20 per batch (`mt5-trade.ts:16-17`), checked in `validateBatch` (115-125) and again in `Bridge.trade` (`mt5.ts:19`) and `runTrade`.
- EA limits independent of the app: `TradeVolume` 836-868 (10 lot, symbol min/max/step, no rounding), `InpMaxTotalLots` in `TradeRisk` 972-978, margin check 979-984, `OrderCheck` before a single `OrderSend` (`TradeExec` 941-968), no retry (`mt5.ts:291` comment, timeout resolves `unknown`).
- App exposure limit: `checkExposure` (`mt5-trade.ts:174-185`), applied in `runTrade:52`.
- Notes N3, N4.

## 6. EA 1.10 .mq5 handling of control characters and parameters: PASS
- Replies use `EscTxt` (`mq5:152-159`): escapes `\` and `"`, turns every char < 32 into a space. `TradeReply` 789-793 uses it, so broker comments cannot break the JSON line.
- App to EA: `toWire` (`mt5-trade.ts:128-136`) strips `\u0000-\u001f` and `\u007f` from the comment, cuts to 31 chars, then `enc` escapes `%`, `|`, `\n`, `\r`. The OPEN symbol is `enc`-escaped and `validateItem` (89) rejects whitespace, `|`, `%` and control characters. EA `PtDec` (632-638) reverses the escapes, `%25` last. EA caps the comment at 31 again (998-1000).
- Parameters: `n` checked per command (OPEN `n < 10`, CLOSE `n < 5`, CANCEL `n < 4`, MODIFY `n < 6`); `side`/`type` whitelist (1002); `StringToDouble` garbage gives 0 and is refused by `TradeVolume`; `MathIsValidNumber` on price, SL and TP; ticket 0 refused; unknown op replied `unknown trade operation`; reply id parsed as number.
- Limitation, not blocking: EA `Esc` (non-`EscTxt`) is still used for position comments in `PositionsJson` (pre-existing, read-only path).

## 7. Tests and recorded verification: PASS
Gate, validation, wire format, timeout-never-retried and migration are covered (`tests/unit/mt5-trade.test.js`, `mt5-trade-bridge.test.js`, fake EA on a loopback socket). No test covers a symbol containing a line break (F1). EA compile in MetaEditor was not run (b774b49 says so); the user should compile 1.10 before use.

## Findings

### F1 (RESOLVED in 922d1ba; was blocking, small-fix): a line break in a symbol name injects a TRADE command past the app gate and the confirmation
- File: `src/main/mt5.ts:89` (`send`), reached from `mt5.ts:338` (`WATCH`), `mt5.ts:235` (`HIST`), `mt5.ts:246` (`SUB`) and the drawing lines (270); input `src/main/main.ts:219-221` (`addSymbol`, only `trim().toUpperCase()`), `mt5.ts:353-362` (`resolve` returns the raw input when nothing matches).
- Trigger: `POST /api/symbols {"symbol":"X\nTRADE|9|CLOSE|123|0"}` (needs the API token if one is set), the MCP `add_symbol` / `open_chart` tool, or the `add-symbol` IPC. The symbol is saved in `settings.symbols` and `watchAll()` writes `WATCH|X\nTRADE|9|CLOSE|123|0`.
- Spot-check (fake EA on loopback, `b.watch(['XAUUSD','X\nTRADE|9|CLOSE|123|0'])`): the EA socket received `["WATCH|","WATCH|XAUUSD,X","TRADE|9|CLOSE|123|0"]`. The EA splits on `\n` (`ReadCommands` 269-277) and runs the third line.
- Consequence: a prompt-injected Claude, or anything holding the API token, can close, cancel, modify or open orders without `settings.trading.enabled`, without accepted terms, without the live switch and without the confirmation window. `OPEN` and `CLOSE` lines are accepted by the EA when `InpAllowTrading` is true (the user turned it on for the app). The symbol is persisted, so the line is resent on every reconnect. The EA's own limits (10 lot, 20 per 10 s, `InpAllowLive`) still apply, but they are not the gate the task requires.
- Fix (small): (1) in `send()` refuse any line that contains `\r`, `\n` or other control characters inside it, and refuse a line whose first field is `TRADE` unless it comes from `tradeOne` (give `tradeOne` its own writer, or pass a flag); (2) reject a symbol with control characters, `|`, `,` or whitespace in `addSymbol`, `resolve`, and the `add-symbol` / API paths. Test: with the fake EA, `b.watch(['X\nTRADE|1|CLOSE|5|0'])` must put no `TRADE|` line on the socket, and `send` must never emit a `TRADE` line when trading is off.

### N1 (note): the confirmation is enforced only in the renderer
Documented design (`main.ts:555-556`, `trading.ts:1-5`). A compromised renderer could call `vcg.mt5Trade` directly, but only after `trade-settings` accepted terms and enabled trading, and live needs the second switch. Matches the task wording.

### N2 (note): the main-process gate sits in `runTrade`, not in `Bridge.trade()`
`Bridge.trade` validates the batch but checks neither trading settings nor account type. Today `runTrade` is its only caller. F1's fix is the defence in depth.

### N3 (note): EA rate limit uses `TimeLocal()`
`mq5:819`. A clock step backwards keeps old entries longer (stricter, not looser); a step forwards can free the window early. Affects only a backstop.

### N4 (note): "close all" is refused as a whole when a position is over 10 lot or there are over 20 positions
`validateItem` close rule (`mt5-trade.ts:77`) and `MAX_BATCH`. This follows the documented limits and the all-or-nothing batch check (`trading.ts:53`); the user closes those in parts.
