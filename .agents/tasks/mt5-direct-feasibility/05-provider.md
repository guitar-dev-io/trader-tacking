# 05 MT5DirectProvider feasibility
No app file or worktree was modified. No credentials used or written. No connection was authenticated. Runtime status is NOT TESTED wherever a login is needed. Engine refs come from 02-engine.md (engine repo paths).

Verified in code: `Bridge` interface at `src/main/mt5.ts:49-71` (13 methods). There is no generic provider interface (01-architecture.md section 0). The provider must implement `Bridge` on desktop and the `window.vcg` shape on Android. `safeStorage` appears only on branch `feat/broker-login-remote` (`remote-store.ts`), not on main.

## 1. Capability matrix
Status: SUPPORTED = implemented in engine code, read only. NOT TESTED = no authenticated session, so no runtime proof.

| Item | Needed by app? (file) | Engine (file:line) | Mapping effort to app | Status | Notes |
|---|---|---|---|---|---|
| Account info | Yes. `Account`, `Hello` in `src/core/mt5-protocol.ts`; `Bridge.info()`, `getPositions().acct` | account.go:12,59 | Low. Fill balance/equity/margin/free/leverage/credit/currency | SUPPORTED by code reading; runtime NOT TESTED | `Account.demo` gates real-money trading (`trade-run.ts`). Engine must expose the trade mode, or the account counts as real. Unverified |
| Symbol discovery | Yes. `Bridge.symbols()` -> `SymbolCatalog` (`symbol-catalog.ts`) | market.go:20-108 (cmd 34) | Low. Names and descriptions only | SUPPORTED by code reading; runtime NOT TESTED | Some brokers return an empty list (RoboForex, TradeMax, XM). Needs a fallback |
| Real-time market data | Yes. `Mt5Hooks.quote`, `Bridge.watch` -> `Quote` | market.go:124-250 (Subscribe, OnQuote) | Medium. Mapper tick -> `Quote`; day open for change% must come from a D1 candle | SUPPORTED by code reading; runtime NOT TESTED | No last/volume/depth. The app does not need them |
| Historical candles | Yes. `Bridge.request(ChartRequest)` -> `WireCandle`; TF M1-W1 | market.go:316 (count-based, cmd 11) | Medium. App asks by limit (default 1500), which fits count-based. Live bar updates must be built from quotes | SUPPORTED by code reading; runtime NOT TESTED | No from/to range. Server time offset (`Hello.offset`) must be derived |
| Positions | Yes. `Bridge.positions/getPositions` -> `PositionsSnapshot` | history.go:18; positions_live.go | Medium. Fields `dg/tv/tsz/cs` need symbol specs (cmd 17/18 ids exist) | SUPPORTED by code reading; runtime NOT TESTED | Engine notes a stale-list workaround |
| Pending orders | Yes. `PendingOrder` in snapshot | history.go:28,80 | Low | SUPPORTED by code reading; runtime NOT TESTED | |
| Trading history | Yes (deals only). `Bridge.deals(from,to)` -> `Deal[]`; `journal-import.ts` | history.go:111 | Low to medium. Map entry/side/commission/swap; `side:'balance'` for deposits, drop credit | SUPPORTED by code reading; runtime NOT TESTED | No closed-order history, and the app does not use it |
| Order placement | Yes. `Bridge.trade(TradeItem[])`; market/limit/stop; close/cancel | trade.go:93-136, 228-238, 362 (cmd 12) | Medium. One reply per item, `unknown` on timeout, never retry (engine returns `ErrConnection`, matches) | SUPPORTED by code reading; runtime NOT TESTED (never executed, no live trades allowed) | Stop-limit exists in engine but the app's `TradeItem` has none. Execution/filling mode learning is engine-side and unproven |
| SL/TP | Yes. `open` carries sl/tp; `modify` sets or clears (0) | trade.go:317 (ModifyPosition), 398 (ModifyOrder); `TradeOptions` | Low. `checkSltp` validation already in app | SUPPORTED by code reading; runtime NOT TESTED | App cannot change a pending order's price; engine can. Not needed |
| Reconnection | Yes. `link()`, `hooks.disconnect`, `ConnState`, `backoffMs` | client.go:736-845 (AutoReconnect, OnReconnect), 697-715 (heartbeat) | Low to medium. Map to `ConnState` and `link()`. Must not resubmit trades | SUPPORTED by code reading (tested against a fake server only); runtime NOT TESTED | After reconnect the app must reload positions and re-send `watch` |
| Multiple accounts | Yes. `bridges` map, `MAX_ACCOUNTS = 8`, `Mt5Account` in `mt5-accounts.ts` | workers/workers.go:463 (GetOrStart per login+server) | Medium. One engine handle per account. `port`, `mt5Folder`, `autoLaunch`, `eaSeen` do not apply | SUPPORTED by code reading (fake server only); runtime NOT TESTED | No one-terminal-per-account limit. Broker may limit concurrent sessions: NOT TESTED |
| Not in the checklist: chart drawings to terminal (`drawSync/drawClear`) | Yes (EA-only) | none | No-op returning `{charts:0, del:0, sent:0}` | UNSUPPORTED | Feature drops with a direct engine |
| Not in the checklist: ABI `mt5_call` | n/a | native wrapper wires only `account` (04-native.md) | Wrapper work: wire the other calls and an event channel for quotes/trade events | UNSUPPORTED today | The ABI is request/response JSON. Streaming needs a polling or callback design |

Cross-cutting blockers (from 02, 03, 04): TLS must use `ServerName` per broker (patched copy only; VCG and Exness verified in unauthenticated probes); plain-HTTP directory fallback must go; no live login proof; Windows x64 build NOT TESTED; web/PWA has no path.

## 2. MT5DirectProvider shape (design only, no code)

### Placement per platform
| Platform | Where it lives | Entry point |
|---|---|---|
| Electron (macOS, Windows) | `src/main/mt5-direct.ts`: `createDirectBridge(id): Bridge`. It loads the Go library through koffi, preferably inside a `utilityProcess`. Main owns the secret and the engine | Same `Bridge` consumers: `runTrade`, IPC handlers, `bridges` map. New IPC channels in `ipc.ts` and `preload.ts` for login and source |
| Android (Capacitor) | New `@CapacitorPlugin` (Kotlin/Java) next to `VcgWebPlugin`, JNI shim over `libmt5native.so` in `jniLibs/arm64-v8a` and `x86_64`. Worker thread, events via `notifyListeners` | New branch in `src/platform/bridge.ts` exposing `mt5Positions`, `mt5Deals`, `mt5Symbols`, `mt5Trade`, `mt5Accounts`, plus `capabilities.mt5` |
| Web / PWA | Nothing. Browsers cannot open the TCP/TLS+custom-Origin connection the engine uses. Source stays `demo` | Capability flag false |

### Reused from existing code
- `runTrade`, `cleanItems`, `validateBatch`, `checkSltp`, `checkExposure`, `bindToSnapshot`, `TRADE_TERMS`: unchanged. They consume `Bridge.getPositions()` and `Bridge.trade()`.
- `settings.trading` gating (enabled, terms, live, maxExposure) and the demo-only default. Real-money detection depends on the engine reporting the account mode.
- Protocol types: `Account`, `Position`, `PendingOrder`, `Deal`, `WireBar`, `Quote`, `ChartRequest`, `PositionsSnapshot`, `TradeItem/TradeResult`.
- `settings.source`: add a value (e.g. `'mt5direct'`) to the `Source` union in `types.ts`, plus the `S.source` checks in `extras.ts`, `app-data.ts`, `Settings.svelte`, `source-pill.ts`. Main currently accepts only `'mt5'` in `set-source`.
- Branch `feat/broker-login-remote`: `LoginForm.svelte` form fields, `validateLogin`, `redact`. Its ini/terminal-launch parts and the remote relay are not reused.
- `backoffMs`, `pickAccount`, `ConnState`, `MAX_ACCOUNTS`; `journal-import.ts` via `Deal[]`.

### To be added
1. Go C ABI: finish the wrapper (only `account` is wired), add a quote/trade-event channel, set TLS `ServerName` per broker, remove the HTTP directory fallback, add the MIT notice to NOTICE.
2. Per-broker domain table (or user-pinned host and domain). VCG uses `*.vcgmarkets.com`.
3. `Bridge` adapter (`start/stop/request/positions/deals/watch/trade/getPositions/info/symbols/status/link`), tick -> `Quote` mapper, candle-to-live-bar builder, symbol spec cache for `dg/tv/tsz/cs`, `Account.demo` derivation.
4. Source plumbing and UI (see above), a direct-account model without `port/mt5Folder`.
5. Build and signing: Windows x64 DLL (NOT TESTED), macOS dylib signing in the hardened runtime, `asarUnpack`.
6. Legal review first: the protocol is reverse engineered, and the app's own LICENSE says it "does not place orders" (03-compat-legal.md).

### Secret storage
| Platform | Storage |
|---|---|
| Electron | Account number and server in settings. Password in `safeStorage` (Keychain on macOS, DPAPI on Windows) in a separate file, decrypted only in main and handed straight to the engine. Never sent to the renderer, never logged (`redact`). Investor (read-only) password is the default. Today's invariant "the app never stores MT5 passwords" changes and needs sign-off |
| Android | Android Keystore-backed `EncryptedSharedPreferences` or a Keystore AES key, inside the plugin. The WebView only gets a masked status. Disable backup for that file |
| Web | Not stored. No provider |

### Reconnection and multiple accounts
- Reconnection: enable engine `AutoReconnect`; `OnReconnect` re-sends `watch`, reloads positions, and fires `hooks.hello`. `link()` reports attempt and lostAt. `ConnState` maps: connected, reconnecting (engine backoff), off. `ea-old` and `mt5-closed` do not apply. An in-flight trade returns `unknown: true`, never resubmitted. An auth failure stops retries and shows the error, with no credential details.
- Multiple accounts: one engine handle per `Mt5Account`-like record, one `Bridge` per handle in the existing `bridges` map, so `pickAccount`, `TradeRequest.accounts[]`, `ChartMsg.acc` and `Deal.acc` keep working. Cap of 8 stays. Broker concurrent-session limits are NOT TESTED.

## 3. Verdict for this step
Provider feasibility on code reading: CONDITIONAL GO for Electron and Android, NO-GO for web/PWA. All runtime items remain NOT TESTED until a demo account exists. Preconditions: demo test (read-only first), TLS and directory fixes, Windows build, legal review.
