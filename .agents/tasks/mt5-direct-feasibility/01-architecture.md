# 01 Existing architecture (read-only inspection)

Scope: investigation item 1. Repo `/Users/anuwat.t/_private/trader-tacking`, branch `main` @ c3b2f6a. Branch `feat/broker-login-remote` was read through its worktree, not edited. No application file was changed. No credentials were read, written or printed.
Paths are relative to the repo root. `[B]` = on branch `feat/broker-login-remote` only.

## 0. Corrections to the brief (verified against code)

1. **There is no common "provider interface" in code.** No `Provider`, `MarketDataProvider` or `TradingProvider` type exists (grep of `src/`). The seams are:
   - Electron: the `Bridge` interface in `src/main/mt5.ts` (one instance per MT5 account), plus the typed IPC maps in `src/main/ipc.ts`.
   - Renderer: a `window.vcg` object with the same shape on every platform. Electron defines it in `src/main/preload.ts`. Web and Android define it in `src/platform/bridge.ts`.
   - Renderer source switch: `S.source` plus hand-written branches in `src/app/extras.ts` and `src/app/app-data.ts`.
   An `MT5DirectProvider` must therefore be built as an implementation of `Bridge` (desktop) and of `window.vcg` (Android/web). It cannot be "plugged into an existing interface".
2. **The desktop build has no VCG.** `src/main/types.ts` (`Source`) comment and `src/platform/bridge-desktop.ts` say so. VCG exists only in the Android and web builds, gated by `HAS_VCG` (`src/platform/flags.ts`, `__VCG__` in `vite.config.mjs`).
3. **Binance "demo" is renderer-only** (`DEMO` in `src/app/extras.ts` line 29, `S.source === 'demo'`). Binance is also used as a read-only reference feed while MT5 is closed (`src/app/ref-feed.ts`: `REST = data-api.binance.vision`, `WSS = data-stream.binance.vision`). Neither goes through the main process or through `window.vcg`.
4. **"Trading provider" exists only on the desktop.** Web and Android have no order path. `window.vcg` in `src/platform/bridge.ts` has no `mt5Trade`, `mt5Positions`, `mt5Deals`, `mt5Symbols` or `mt5Accounts`, and its `capabilities` are `{vcg: native, api: false, csv: false, files: !native}`.

## 1. Source switch: `settings.source` / `S.source`

| Layer | Where | Values | Behaviour |
|---|---|---|---|
| Main process | `src/main/types.ts` `Source = 'vcg' \| 'mt5'`; `src/main/main.ts` line 99 `source: 'mt5'` | `mt5` only in practice | `listen('set-source')` (main.ts ~357) accepts only `'mt5'`. Bridges are created or stopped by comparing `settings.source !== 'mt5'` (main.ts ~617-622). The `quote` and `chart` hooks drop data unless `settings.source === 'mt5'` (main.ts ~631-632). Legacy saved `vcg` is migrated to `mt5` (`src/main/settings-migrate.ts`, `vcgRemoved` notice). |
| Renderer state | `src/state.ts` line 88 `source: store.get('source', HAS_VCG ? 'vcg' : 'mt5')` | `'vcg' \| 'mt5' \| 'demo'` | Persisted in the renderer store. |
| Renderer switch | `src/app/extras.ts` lines 24-25, 91-120 (`setSource`, `renderSourceSel`) | same | Falls back to `demo` when the chosen source is not in `vcg.capabilities`. For `mt5` it calls `vcg.setSource`. For `demo` it calls `DEMO.connect()`. |
| Chart routing | `src/app/app-data.ts` line 27 `chartReq()` | | `demo` → `ui.demo.requestChart`. Otherwise the reference feed if active, otherwise `vcg.requestChart`. `vcg.onChart` and `vcg.onQuotes` are ignored when `S.source === 'demo'` (lines 110, 171). |
| UI pieces | `src/ui/settings/Settings.svelte`, `src/ui/setup/source-pill.ts`, `src/ui/setup/content.ts` | | Hard-coded `vcg` / `mt5` / `demo` cards, gated by `HAS_VCG` and `vcg.capabilities`. |
| `[B]` | `src/state.ts` line 88 comment, `src/app/extras.ts` lines 91-120 | adds `'host'` | A fourth source, "read MT5 from a paired desktop". It is guarded by `HAS_REMOTE` (`src/platform/flags.ts` `[B]`). |

Consequence: adding a source means editing the `Source` union, the `S.source` checks, `capabilities`, and the Settings, setup and source-pill UI. It is not a registry.

## 2. Providers

### 2.1 MT5 bridge (desktop): `src/main/mt5.ts`, `src/core/mt5-protocol.ts`, `mt5/PriceTrackerBridge.mq5`
Verified: Wine is not used by the app's own code path to talk to the data. The app is a **TCP server on 127.0.0.1:<port>** (`net.createServer`, `srv.listen(port,'127.0.0.1')`, mt5.ts ~94-131). The EA, running inside an MT5 terminal that the user logged in, dials in. Wine matters only for launching the terminal on macOS (`findWine`, `planLaunch`, mt5.ts ~408-443). Windows launches the terminal natively. The app therefore has a local TCP listener (loopback). The "no local HTTP server" requirement refers to the new design, and this existing listener would not be needed for MT5DirectProvider.

`Bridge` interface (`src/main/mt5.ts` ~49-71):
`start(port, hooks)`, `stop()`, `request(ChartRequest)`, `positions(on)`, `deals(from, to?)`, `drawSync(symbol, objs, force?)`, `drawClear(symbol?)`, `trade(items, {timeoutMs?})`, `watch(symbols)`, `getPositions()`, `info()`, `symbols()`, `status()`, `link()`.
`Mt5Hooks` (callbacks the bridge fires): `symbols()`, `quote(Quote)`, `chart(ChartMsg)`, `status()`, `positions?(PositionsSnapshot|null)`, `hello?(Mt5Info)`, `disconnect?()`.
Factory: `createBridge(id)`. Module-level convenience wrappers (`start`, `stop`, `request`, `positions`, `deals`, `watch`, `getPositions`, `status`) delegate to a default bridge `def`.

Wire (EA ↔ app, one JSON line each; `src/core/mt5-protocol.ts`):
- EA → app (`EAMessage`): `hello`, `tick`, `bars`, `bar`, `pos`, `deals`, `err`, `unknown`, `objs`, `syms`, `trade`, `pong`.
- App → EA (`EACommand`): `WATCH`, `HIST`, `SUB`, `POS`, `DEALS`, `PING`, `SYMS`, `OBJ`, `OBJSYNC`, `OBJCLR`, `TRADE`. Trade lines are built by `toWire` in `src/core/mt5-trade.ts`.
- Capabilities are negotiated through `hello.caps` (`'syms'` via `supportsSymbols`, `'trade'` via `supportsTrade`, draw via `supportsDraw`).

### 2.2 VCG (Android and web only): `src/platform/bridge.ts`, `src/vcg-inject.ts`, `android/.../VcgWebPlugin.java`
- A hidden native WebView loads VCG WebTrader (`VCGI.WEBTRADER_URL`). JavaScript is injected through `V.eval` (`jsEval`) and relays quotes and chart history through the plugin `message` event (`handlePageMsg`).
- Plugin interface `VcgWebPlugin` (bridge.ts): `start`, `show`, `hide`, `minimize`, `reload`, `navigate`, `clearData`, `getUrl`, `eval`, plus listeners `message`, `page`, `pageError`, `hidden`, `back`, `googleBlocked`. Native class: `VcgWebPlugin.java`, registered in `MainActivity.java` (`registerPlugin(VcgWebPlugin.class)`), plugin name `VcgWeb`.
- Login happens in the VCG web page. The app never sees the credentials. `tick()` polls every 3 s for connected / login state and `probe()` pings VCG hosts every 10 s.
- Data carried: ticks for `settings.symbols` (`ParsedQuote`) and candles (`ChartRequest`). No account, positions, orders, history or trading.
- In a plain browser (no Capacitor) it does nothing: "web mode can't reach VCG — use Demo".
- The Capacitor config sets `allowMixedContent: false` (`capacitor.config.json`). `CapacitorHttp` is enabled. The manifest has the `INTERNET` permission only.

### 2.3 Binance demo / reference feed (renderer only)
- `DEMO` (`src/app/extras.ts` ~29): Demo source, chosen by the user. XAUUSD is mapped to PAXG (the toast says "close but not equal to the broker").
- `src/app/ref-feed.ts`: opt-in "reference price while MT5 is closed", badge `REF_BADGE`, handles symbols through `refSymbol`, `refHandles`, `setRefEnabled`. Public Binance REST klines plus WebSocket, no account.
- Both feed the same renderer functions (`onQuotesMsg`, `onChartMsg`). They are not a provider interface. They are branches in `app-data.ts` / `extras.ts`.

## 3. Trade-run gating: `src/main/trade-run.ts`, `src/core/mt5-trade.ts`, `src/main/types.ts` (`TradingSettings`)

Flow: renderer → `window.vcg.mt5Trade(req)` → IPC `'mt5-trade'` (`src/main/preload.ts`, `src/main/ipc.ts`) → `handle('mt5-trade')` in `src/main/main.ts` (~558) → `runTrade(req, deps)` with `deps = { trading: settings.trading, accounts: enabledAccounts(), bridgeOf: id => bridges.get(id) }`.
Checks in `runTrade`, in order:
1. `cleanItems` rebuilds the untrusted payload into known shapes (`close`, `cancel`, `modify`, `open`). Anything else becomes `bad` and is rejected.
2. Account ids are de-duplicated. An empty list throws ("must name the accounts"). An unknown or disabled account is refused per account.
3. `deps.trading.enabled` must be true, and `deps.trading.terms === TERMS_VERSION` (the user accepted the rules text, `TRADE_TERMS`).
4. A bridge for the account must exist.
5. Real money: `snap.acct.demo === true` is required. Otherwise `trading.live` must be on. Unknown demo state counts as real.
6. `bindToSnapshot` ties tickets to the account's live snapshot. `validateBatch` enforces `MAX_LOTS = 10`, `MAX_BATCH = 20`, `LOT_STEP = 0.01`, a comment of up to 31 characters, and SL/TP side rules (`checkSltp`). `checkExposure` enforces `maxExposure` in lots.
7. Only then `b.trade(items)`. In the bridge, one line is sent per order and one reply is awaited (`TRADE_TIMEOUT_MS = 10000`). A missing reply is `unknown: true` and is never retried.
Defaults: everything off (`TradingSettings {enabled, live, terms, maxExposure}`). The EA has its own off switch (`AllowLiveTrading`), per the comment in `src/main/mt5.ts` header.
`runTrade` takes `Bridge`-typed dependencies and does not touch Electron, so it is reusable unchanged for any provider that implements `Bridge.getPositions()` and `Bridge.trade()`.

## 4. Electron IPC and preload surface

`src/main/ipc.ts` defines `InvokeMap` (request/response), `SendMap` (fire-and-forget) and `PushMap` (main → window). `src/main/preload.ts` exposes `window.vcg` through `contextBridge.exposeInMainWorld('vcg', api)` with `invoke`, `send` and `on` helpers typed by those maps. The preload is sandboxed (only imports `electron`).
Market-data and trading channels (names from `InvokeMap` / `SendMap` / `PushMap`):
- Push: `quotes`, `status`, `chart`, `positions`, `accounts`, `net`, `logs`, `journal-*`, `ea-update`, `mt5-auto`.
- Send: `set-source`, `chart-request`, `add-symbol`, `remove-symbol`, `set-tray`, `reload-trader`.
- Invoke: `mt5-positions`, `mt5-deals`, `mt5-symbols`, `mt5-trade`, `trade-settings`, `mt5-draw`, `mt5-accounts`, `mt5-accounts-set`, `mt5-account-add`, `mt5-launch`, `mt5-install-ea`, `mt5-update-ea`, `get-settings`, `set-settings`.
- Capabilities flag object: `{ vcg:false, api:true, csv:true, files:true, mt5:true, accounts:true }`.
Also present: a local HTTP API (`src/main/api.ts`, bearer token, off by default) and an MCP server (`src/mcp/price-tracker-mcp.ts`). They are unrelated to the new engine.

## 5. How Capacitor/Android and web reach providers

- Build mode: `vite.config.mjs` defines `__WEB__` and `__VCG__` as `web`. In desktop mode the alias `./platform/bridge` → `src/platform/bridge-desktop.ts` (empty module) removes the VCG code. In web mode `bridge.ts` installs `window.vcg` if the preload has not (`if (window.vcg) return;`).
- Android: `www/` is built by `scripts/build-www.js` (`vite build --mode web`). `capacitor.config.json` has `webDir: "www"`. Native code lives in `android/app/src/main/java/io/guitardev/pricetracker/` and consists only of `MainActivity.java` and `VcgWebPlugin.java`. There is **no other native plugin and no JNI/NDK code**.
- Web/PWA: same bundle, no native plugin, so there is no VCG and the fallback is Demo.
- Result: the renderer only knows `window.vcg`. A new Android provider needs (a) a Capacitor plugin with typed methods, (b) a branch inside `bridge.ts` (or a new platform file chosen by flag) that exposes the same `window.vcg` methods, and (c) new `capabilities` entries.
- A plain browser cannot open a raw TCP or TLS connection to a broker. Only WebSocket and fetch are available. A browser build therefore cannot host a direct engine unless the broker offers a WebSocket endpoint that allows the page's origin. This is a separate question for the protocol step.

## 6. Multiple accounts: `src/main/mt5-accounts.ts`, `src/main/main.ts`

- `Mt5Account { id ('a1'…), nickname, port, mt5Folder, autoLaunch, enabled, eaSeen? }`. `MAX_ACCOUNTS = 8`. Ports are allocated by `nextFreePort` from `DEFAULT_PORT = 7788`. One account = one portable MT5 terminal folder + one EA + one TCP port + one `Bridge` (the `bridges` Map in main.ts, `bridgeOf(id)`, `pickAccount`).
- The reason is stated in the file header: one MT5 terminal can be logged into only one account. A direct engine does not have this limit (one session per login), so `port`, `mt5Folder`, `autoLaunch` and `eaSeen` would not apply to it.
- Connection state: `ConnState = 'connected'|'ea-old'|'mt5-closed'|'reconnecting'|'waiting'|'off'` (`connState`). Backoff: `backoffMs(attempt) = min(60000, 1000*2^attempt)`.
- The renderer addresses accounts by `ChartRequest.account`, `mt5-deals(from, to, account)`, `mt5-symbols(account)`, `TradeRequest.accounts[]`, `ChartMsg.acc` and `Deal.acc`. Trade requests require explicit account ids ("there is no all accounts").
- The app never stores MT5 passwords (header of `mt5-accounts.ts`).

## 7. What the broker-login branch added `[B]` (commits 72fd672 … 223a8ef, 42 files, +2063/-58)

1. **Broker login form** (`src/ui/accounts/LoginForm.svelte`, IPC `'mt5-login'`, `src/main/mt5-login.ts`). It does not authenticate over a protocol. It writes a temporary `/config:` ini with `[Common] Login/Password/Server`, starts the account's MT5 terminal with it, then deletes the ini (`LoginCleanup`, `LOGIN_INI_TTL_MS = 300000`, `sweepLoginInis` at start-up, `redact`). The password therefore still goes into MT5. This is a terminal launcher, not an MT5 client. `validateLogin` and `redact` are reusable. Gated by `HAS_BROKER_LOGIN = !__VCG__` (`src/platform/flags.ts`).
2. **Encrypted remote channel** (`src/core/remote-proto.ts`, `src/main/remote.ts`, `src/main/remote-store.ts`, `src/core/remote-client-core.ts`, `src/platform/remote-client.ts`). The desktop is the host and a phone or browser pairs with it over the LAN. It uses tweetnacl box and secretbox, a 24-byte nonce (16 random + 8 counter), a ±120 s skew window and a replay counter. Pairing codes live 120 s with 5 tries. Routes: `POST /remote/v1/pair|rpc|poll`, plus `GET /app/*`. `READ_METHODS = hello, quotes, symbols, status, positions, deals, poll`. It is **read-only by design**, and a comment says that any future remote trade must go through `runTrade` with the host's own `TradeDeps`. The host key is encrypted with Electron `safeStorage` (`remote-store.ts`). The device key on the client is in `localStorage`, with a documented limit.
3. New `Source` value `'host'` on web/Android and a `HostInfo` state machine (`unpaired|connecting|connected|offline|revoked|error`).
4. Important for this study: this channel **needs a desktop running MT5 + EA as host**, so it conflicts with the new "no backend, no bridge" requirement. It exists to replace VCG on mobile. With a direct engine it would be redundant.

## 8. Data kinds the current interface can and cannot carry

Basis: `src/core/mt5-protocol.ts`, `src/main/types.ts`, `src/main/ipc.ts`, `src/core/mt5-trade.ts`, `src/core/symbol-catalog.ts`.

| MT5 data kind | Carried? | Type / message | Notes |
|---|---|---|---|
| Account info | Partly | `Account {currency, balance, equity, margin?, free?, leverage?, demo?, credit?}` in `pos` and `PositionsSnapshot.acct`; `Hello {broker, server, login, company, currency, offset}` | No account name, trade mode enum, margin level or stop-out. `demo` is a boolean and is critical for gating. |
| Symbols | Yes, names only | `SymbolCatalog` / `CatalogEntry {s, d?, p?}` via `SYMS` | No digits, contract size, tick size, lot min/max/step, stops level, trade mode or sessions per symbol. Digits arrive on `tick.dg`. Tick value, tick size and contract size arrive only for symbols with an open position (`Position.dg/tv/tsz/cs`). |
| Ticks | Yes | `{t:'tick', s, bid, ask, ms, dg, open?}` → `Quote` | Bid, ask, ms and the day's open (for change). No last, volume, depth or time and sales. |
| Candles | Yes | `bars` / `bar`, `WireBar = [t,o,h,l,c,(tickvol)]` → `WireCandle`; `HIST`/`SUB` | Timeframes in the bridge: M1, M5, M15, H1, H4, D1, W1 (`TF` in mt5.ts). No MN1 and no M2-M30 variants. Default limit 1500 (`o.limit \|\| 1500`). |
| Positions | Yes | `Position {ticket, s, side, vol, open, sl, tp, price, profit, swap, time, magic?, comment?, dg?, tv?, tsz?, cs?}` | Netting versus hedging mode is not exposed. No commission on open positions. |
| Pending orders | Yes | `PendingOrder {ticket, s, type (string), vol, price, sl, tp, time}` | No expiration, stop-limit price or fill policy. |
| History | Deals only | `Deal {ticket, pos, s, side, entry, vol, price, profit, commission, swap, time, acc?}` via `DEALS` | `side: 'balance'` = deposit or withdrawal. Credit/bonus deals are deliberately dropped. **There is no closed-order history** (`HISTORY_ORDERS`). Full import is paged month by month in the app (`src/main/journal-import.ts`). |
| Order placement | Yes | `TradeItem` `open`: `market`, `limit`, `stop`; `side`, `vol`, `price`, `sl`, `tp`, `comment` | **No** stop-limit, no expiration, no deviation/slippage, no filling mode, no magic number, no client order id. |
| Close / cancel | Yes | `close` (full or partial), `cancel` | No close-by, no hedge close. |
| SL/TP | Yes | `modify` (`sl`, `tp`, 0 = clear) and SL/TP in `open` | Validated by `checkSltp`. No trailing stop. A pending order's **price** cannot be modified (`MODIFY` carries sl/tp only). |
| Trade result | Yes | `TradeResult {key, ok, ticket?, error?, unknown?}`; EA retcode in `code`/`msg` | One reply per line. `unknown` when there is no reply. |
| Reconnection | Link level only | `ConnState`, `backoffMs`, `link()`, `hooks.disconnect()` | No resume of subscriptions beyond `lastWatch` re-send. |
| Multi-account | Yes | see section 6 | Tied to terminal + port. |
| Server time offset | Yes | `Hello.offset` | Used for D1/W1/MN boundaries. |
| Market depth (DOM), trade server sessions, economic calendar, news, Level-2 | **No** | — | (Calendar and news in the app come from other sources: `src/app/calendar-source.ts`, `src/app/news.ts`.) |
| Chart drawings → terminal | Yes, EA specific | `OBJ`, `OBJSYNC`, `OBJCLR` (`src/core/mt5-drawings.ts`) | Drawn as `PTD_*` chart objects in the MT5 terminal. **This has no equivalent with a direct engine** (no terminal chart) and would be dropped. |

## 9. Reuse candidates for an `MT5DirectProvider`

Reusable as is (pure, no Electron or sockets):
- `src/core/mt5-trade.ts` (`validateBatch`, `checkSltp`, `checkExposure`, `bindToSnapshot`, `TRADE_TERMS`, `TERMS_VERSION`, `TradeItem` and `TradeResult` types). Only `toWire` is EA-specific.
- `src/main/trade-run.ts` (`runTrade`, `cleanItems`). It takes a `Bridge`-shaped dependency and has no Electron dependency.
- `src/core/mt5-protocol.ts` shapes: `Account`, `Position`, `PendingOrder`, `Deal`, `WireBar` (as the target data model). `parseEAMessage`, `EACommand` and `Hello.caps` are EA-specific.
- `src/core/symbol-catalog.ts` (`CatalogEntry`, `SymbolCatalog`, search).
- `src/main/types.ts`: `Quote`, `WireCandle`, `ChartRequest`, `ChartMsg`, `Mt5Status`, `AccountStatus`, `Settings.trading`.
- `src/main/ipc.ts` `PositionsSnapshot`, `AccountsView`, `TradeRequest/TradeReply`, `DrawOp` (drop draw).
- `src/main/mt5-accounts.ts`: `backoffMs`, `pickAccount`, the `ConnState` idea, and `MAX_ACCOUNTS`. Not reusable: ports, folders, `presetBytes`, `accountIni`, `newAccountFolder`, `terminalKey`.
- `src/main/journal-import.ts` and `journal-store.ts`, because they consume `Deal[]` (`mt5-deals`).
- `[B]` `src/main/mt5-login.ts` `validateLogin` and `redact`, and the `LoginForm.svelte` form. Its ini and launcher parts are not reusable.
- `[B]` `src/core/remote-proto.ts` crypto framing, only if a relay were ever allowed (it is not under the current constraints).
- Preload and IPC pattern: add channels in `ipc.ts` and `preload.ts` (typed, compile-checked), and let the main process own the engine and secrets.

Must be written new:
- A class implementing `Bridge` (or a thin adapter) over the engine ABI: `start/stop/request/positions/deals/watch/trade/getPositions/info/symbols/status/link`. `drawSync` and `drawClear` would be no-ops that resolve `{charts:0, del:0, sent:0}`.
- A main-process credential path (`safeStorage`, as in `[B] remote-store.ts`) because the app has never stored a broker password. Today's invariant (`mt5-accounts.ts` header) is that it never does.
- Android: a Capacitor plugin (the only existing one is `VcgWebPlugin`), plus a `window.vcg` implementation on the web side. Currently `bridge.ts` offers no positions, deals, symbols, trade or accounts methods.
- Source plumbing: the `Source` union, the `S.source` checks, `capabilities`, `Settings.svelte` and `source-pill.ts`.
- A tick → `Quote` mapper (`change`/`changePct` need the day open, which `tick.open` provides today).

## 10. Findings that affect the feasibility decision

1. The interface is already narrow and typed (`Bridge` + `InvokeMap`). A direct provider on the desktop is an adapter, and the trade gate does not change. This is the best case for reuse.
2. The mobile side is the larger gap. `window.vcg` on Android/web has no trading or accounts surface at all, so the provider contract for mobile must be designed, not just implemented.
3. Terminal-specific features (chart drawings, EA install and update, Wine launcher, `mt5Folder`, port) have no meaning with a direct engine and would remain Electron-with-MT5-only.
4. Today's data model lacks symbol specifications (tick size, lot step, min/max volume, stops level) and order history. A direct engine can supply them, but the existing validators use fixed constants (`LOT_STEP = 0.01`, `MAX_LOTS = 10`). Real trading through an engine would need per-symbol rules.
5. The remote channel on the branch assumes a desktop host. It would be dropped or kept only as an optional mode if direct MT5 is adopted.
6. The existing hard security rules to keep: trading off by default, terms version, demo-first with a separate `live` switch, re-validation in main, no credentials in logs, settings or IPC pushes.

## 11. Files read

`src/main/{trade-run,mt5,mt5-accounts,ipc,preload,types,main}.ts` (main.ts by grep of the source/bridge/trade sections), `src/core/{mt5-protocol,mt5-trade,symbol-catalog}.ts`, `src/platform/{bridge,bridge-desktop,flags}.ts`, `src/state.ts`, `src/app/{extras,app-data,ref-feed,accounts}.ts` (grep), `src/ui/settings/Settings.svelte` and `src/ui/setup/*` (grep), `vite.config.mjs`, `capacitor.config.json`, `package.json`, `android/.../{MainActivity,VcgWebPlugin}.java` and `AndroidManifest.xml` (grep), `.agents/tasks/embedded-wine-mt5-investigation.md`, `.agents/tasks/mt5-embed-background-report.md` (headers only), and `[B]` `src/main/{mt5-login,remote,remote-store}.ts`, `src/core/{remote-proto,remote-client-core}.ts`, `src/platform/remote-client.ts` (header comments and exports), plus `git diff --stat` and the diffs of `types.ts`, `ipc.ts` and `flags.ts` against `main`.
Not verified: the MQL5 EA source (`mt5/PriceTrackerBridge.mq5`) body, the body of `src/vcg-inject.ts`, `VcgWebPlugin.java` internals, and the Electron `main.ts` outside the cited lines.
