# Direct MT5 Engine Feasibility Report

Scope: feasibility only. The application was not modified. No credentials were used, written or printed. No authenticated session was established. No trade was sent. A read-only login attempt was made (section 4) and failed at server resolution.
Evidence notes: `00-setup.md` to `05-provider.md` in this folder. Scratch builds and logs: `/Users/anuwat.t/_private/mt5-direct-feasibility-scratch`.
Labels: PASS, FAIL, NOT TESTED. "Inference" means not backed by a source or run.

Host: macOS arm64. Repo `main` @ c3b2f6a. Engine `voorz/mtapi` @ 5fa9cb4.

## 1. Existing architecture findings

Source: 01-architecture.md (code read, `file` references there).

- **No common provider interface exists.** The seams are the `Bridge` interface (`src/main/mt5.ts:49-71`, 13 methods, one per MT5 account), the typed IPC maps (`src/main/ipc.ts`), and the `window.vcg` object (Electron: `src/main/preload.ts`; Web/Android: `src/platform/bridge.ts`). An `MT5DirectProvider` must implement `Bridge` on desktop and the `window.vcg` shape on Android. It cannot plug into an existing interface.
- **Desktop MT5 path:** the app is a TCP server on 127.0.0.1; an EA inside a logged-in MT5 terminal dials in (`mt5.ts`, `mt5/PriceTrackerBridge.mq5`). Wine is used only to launch the terminal on macOS.
- **VCG path (Android and web builds only):** a hidden WebView loads VCG WebTrader and injects JS (`VcgWebPlugin.java`, `src/vcg-inject.ts`). It carries ticks and candles only. No account, positions, orders, history or trading. The desktop build has no VCG.
- **Android native code:** only `MainActivity.java` and `VcgWebPlugin.java`. No JNI or NDK code.
- **Binance demo and reference feed:** renderer-only (`src/app/extras.ts`, `src/app/ref-feed.ts`).
- **Trading gate:** `window.vcg.mt5Trade` → IPC `mt5-trade` → `runTrade` (`src/main/trade-run.ts`). Checks: payload cleaning, enabled and terms version, demo-only unless `live`, ticket binding, lot and batch limits, SL/TP side rules, exposure cap. Everything is off by default. `runTrade` has no Electron dependency.
- **Multiple accounts:** `Mt5Account`, `MAX_ACCOUNTS = 8`, one `Bridge` per account in the `bridges` map. Each account is tied to a terminal folder and a TCP port.
- **Source switch** is hand-written, not a registry. Adding a source means editing the `Source` union, `S.source` checks, `capabilities`, `Settings.svelte` and `source-pill.ts`.
- **Branch `feat/broker-login-remote`** (read via worktree): a login form that writes a temporary terminal ini (not protocol auth), and an encrypted LAN channel that needs a desktop host running MT5 and an EA. The channel conflicts with the "no bridge" requirement.
- **Gaps in the current data model:** no per-symbol specs (lot step, min/max, tick size), no closed-order history, no stop-limit, no expiry, no magic or deviation. `LOT_STEP = 0.01` and `MAX_LOTS = 10` are fixed constants.
- Not read: the EA body, `src/vcg-inject.ts` body, `VcgWebPlugin.java` internals, `main.ts` outside cited lines.

## 2. Direct MT5 protocol feasibility

Source: 02-engine.md (code read plus real builds and tests), 03-compat-legal.md (probe runs).

- **Engine:** Go library, module `github.com/voorz/mtapi`, `go 1.23`, standard library only, MIT (`go.mod`, `LICENSE`). Not a server: no `Listen` or gRPC in non-test code. No `import "C"` and no `//export`, so a C ABI wrapper must be written by us.
- **Protocol:** MT5 Web Terminal WebSocket over TLS, binary frames, path `/terminal`, AES-256-CBC with a hard-coded static key for the handshake and a per-session key afterwards (`internal/ws/ws.go`, `internal/cryptox/cryptox.go:24-27`, `client.go:394-451`). Protocol build 5830 is hard-coded. The native TCP protocol is not implemented (`DESIGN.md:179-193`).
- **Unauthenticated live checks against VCG** (`VCGMarkets-Server`, first access point; 03-compat-legal.md section B): DNS PASS, TLS 1.3 with a chain that verifies when `ServerName=vcgmarkets.com` PASS, WebSocket upgrade on `/terminal` PASS, command-0 handshake PASS (120-byte response). Command 28 (login) was not sent. 3 of 5 VCG access points completed TLS; 2 closed the connection with EOF.
- **Engine tests:** `go build`, `go vet`, `go test` on the pristine clone PASS. All engine tests ran against an in-process fake server, so none of them proves behaviour against a real broker (NOT TESTED).
- **Directory discovery:** VCG `VCGMarkets-Server` returned 5 access points and `VCGMarketsSC-Server` returned 4 (PASS). `BrexCapital-Demo` FAIL (HTTP 404 from the directory). Pinning `Config.Host` skips discovery.

### TLS audit (investigation item 6)

| Finding | Evidence | Result |
|---|---|---|
| Default is `InsecureSkipVerify: true` when no `TLSConfig` is given | `internal/ws/ws.go:77` in the pristine clone (re-checked: `grep` finds 2 hits in pristine, 0 in the patched copy) | FAIL (insecure default) |
| Directory fallback `http://search.mtapi.io/Search` is plain HTTP | `search.go:24` | FAIL |
| Patched copy (`tls-fix.diff`): nil config now verifies chain and hostname, TLS 1.2 minimum | build, vet, test all PASS after adapting 13 tests that relied on the insecure default | PASS (scratch copy only) |
| With the patch, dialling by IP fails against real brokers ("no IP SANs") | probe run | Needs `ServerName` per broker |
| `ServerName=x.vcgmarkets.com` verified on all 3 reachable VCG points. Exness `*.exwebterm.com` verified, and `evil.example.com` was rejected | probe run | PASS |

The engine does not provide the broker-domain mapping. We must add it. Pinning, an HTTPS-only directory and validating directory results against the broker domain were not done. Why this matters: a MITM could read the login password if TLS verification is off (inference from 02-engine.md section 5: the static key is public).

## 3. Platform build results

Go go1.27.4 installed in scratch only. Wrapper: `native/engine/main.go` (~90 lines, `mt5_version`, `mt5_connect`, `mt5_call`, `mt5_close`, `mt5_free`; only the `account` call is wired). Flags: `-buildmode=c-shared`, CGO_ENABLED=1. Commands are in `native/logs/*.cmd`. These builds use the TLS-patched engine.

| Target | Result | Evidence |
|---|---|---|
| macOS ARM64 | PASS (build and runtime load) | `.dylib` 6,476,930 B. `file`: Mach-O arm64. `nm -gU`: 5 `_mt5_*` symbols. A C loader (dlopen) resolved all 5; `mt5_version` = `mt5native-abi-1`; bad JSON → -1; bad handle → `{"error":"bad handle"}` |
| macOS x64 | PASS (build). Runtime load only partly verified | `.dylib` 7,000,600 B, x86_64. Loader run under `arch -x86_64` resolved the first 3 symbols; output was truncated by `head -3`, so the rest were not seen |
| Windows x64 | NOT TESTED | No Windows C compiler (mingw-w64 or zig). The zig 0.13.0 download (tarball 44,892,040 B, still present in scratch/tools) failed to extract: "No space left on device". The data volume has 100% use with about 170-700 MiB free (varies). Retry: free disk space, extract zig, then `CC="zig cc -target x86_64-windows-gnu"`. Pure Go (CGO_ENABLED=0) cannot make a c-shared DLL |
| Android ARM64 | PASS (build). Runtime NOT TESTED | `.so` 7,076,944 B, ELF aarch64, NDK 27.2.12479018, API 24. Imports: liblog, libdl, libc. 5 exports. Not run on a device |
| Android x86_64 | PASS (build). Runtime NOT TESTED | `.so` 7,684,176 B, ELF x86-64, same NDK and API. 5 exports. Not run on an emulator |

Not checked: Google Play 16 KB page alignment of the `.so`; `lipo` universal macOS dylib (both inputs exist); `gomobile bind` (gomobile not installed).

## 4. Demo authentication results

The user supplied a demo credentials file (`~/.mt5-demo.env`, mode 600; variables MT5_SERVER, MT5_LOGIN, MT5_PASSWORD). The values were read at runtime by a scratch program (`scratch/authtest`, uses the TLS-patched engine with default, verifying TLS). Output is redacted. No credentials appear in this report or in `authtest/run.log`. Read-only calls only.

| Test | Result | Evidence |
|---|---|---|
| Server resolution for the configured demo server (`BrexCapital-Demo`) | FAIL | Engine error: server not found, directory lookup returned HTTP 404 (`authtest/run.log`) |
| Login (command 28) | NOT TESTED | Never reached. No login command was sent, so the credentials never left the machine |
| Account info, symbols, live quotes, candles, positions, pending orders, history | NOT TESTED | Blocked by the login step |
| Order placement, SL/TP | NOT TESTED | Blocked by login. Also no trades were permitted |
| Reconnection against a real broker, multiple accounts, session limits | NOT TESTED | Blocked by login |

Follow-up probes (scratch/dirtest, openssl):
- Directory search for company "Brex" / "Brex Capital" returned one entry: `BrexCapital-Server`, site `www.brexcapital.com`, 12 access points, `IsDemo:false`. A demo server entry is absent (PASS for the lookup, but it does not contain `BrexCapital-Demo`).
- The access points tested (207.148.127.165, 139.180.223.33, 31.14.254.223, 51.79.163.128, port 443) present a Cloudflare Origin CA certificate with SAN `*.qrsfx.com, mt5.qrsfx.com`. `openssl` cannot verify it ("unable to get local issuer certificate"). Origin CA certificates are not publicly trusted (inference from the issuer name; not a source read).
- I did not pin a host or disable TLS verification to push the demo password through. That would break investigation item 6 (verify TLS before authenticated tests) and would send a demo login to an access point that the directory lists for a different (live) server. Whether those access points also serve `BrexCapital-Demo` is NOT TESTED.

**Needed to finish the authenticated tests** (one of):
1. The demo server's access point (`ip:port`) or web terminal URL, plus the TLS name its certificate is valid for. The engine then pins `Config.Host` and a `ServerName`.
2. Or confirmation that the server name in the env file is correct and the broker's demo web terminal host. For a quick comparison, a VCG demo (`VCGMarkets-Server`, which resolves and verifies TLS) can be used instead.
3. A decision on how to trust the broker's certificate (pin the Cloudflare Origin CA certificate or its SPKI). This needs your approval.

Read-only tests run first. No live trades.

## 5. Supported and unsupported capabilities

Status "SUPPORTED (code)" means implemented in engine source and exercised only against the engine's fake server. Runtime against a real broker is NOT TESTED for every row. Source: 02-engine.md section 4 and 05-provider.md section 1.

| Checklist item | Engine (code) | Live | App mapping effort |
|---|---|---|---|
| Account info | SUPPORTED (code) `account.go:12,59` | NOT TESTED | Low. `Account.demo` must be derived, because it gates real-money trading |
| Symbol discovery | SUPPORTED (code) `market.go:20-108`. Some brokers return an empty list (per author: RoboForex, TradeMax, XM; not verified by us) | NOT TESTED | Low. Needs a fallback |
| Real-time market data | SUPPORTED (code) `market.go:124-250`. No last, volume or depth | NOT TESTED | Medium. Day open for change% must come from a D1 candle |
| Historical candles | SUPPORTED (code) `market.go:316`. Count-based, no from/to | NOT TESTED | Medium. The app asks by limit, so it fits. Live bar must be built from quotes |
| Positions | SUPPORTED (code) `history.go:18` | NOT TESTED | Medium. `dg/tv/tsz/cs` need symbol specs (cmd 17/18 ids exist) |
| Pending orders | SUPPORTED (code) `history.go:28,80` | NOT TESTED | Low |
| Trading history | SUPPORTED (code), deals by range `history.go:111`. No closed-order call | NOT TESTED | Low to medium. The app uses deals only |
| Order placement | SUPPORTED (code) `trade.go:93-136`, market, limit, stop, stop-limit | NOT TESTED (no live trades allowed) | Medium. The app has no stop-limit |
| SL/TP | SUPPORTED (code) `trade.go:317,398` | NOT TESTED | Low. `checkSltp` exists |
| Reconnection | SUPPORTED (code) `client.go:736-845`, opt-in `AutoReconnect`. Trades are never resubmitted | NOT TESTED (fake server only) | Low to medium |
| Multiple accounts | SUPPORTED (code) `workers/workers.go:463`, one session per login and server | NOT TESTED | Medium. Broker session limits NOT TESTED |

Unsupported or absent:
- Engine: order book, tick history, times and sales, equity history, password change, demo account creation, native TCP transport, C ABI (`DESIGN.md:177-203`; grep).
- Native wrapper today: only `account` is wired. There is no event channel for quotes or trade events (04-native.md). A `mt5_poll` design is proposed, not built.
- App features that have no direct-engine equivalent: chart drawings to the terminal (`drawSync`, `drawClear`), EA install and update, Wine launcher, terminal folder and port.

## 6. Existing components that can be reused

Source: 01-architecture.md section 9, 05-provider.md section 2.

- Unchanged: `runTrade`, `cleanItems` (`src/main/trade-run.ts`); `validateBatch`, `checkSltp`, `checkExposure`, `bindToSnapshot`, `TRADE_TERMS` (`src/core/mt5-trade.ts`); the `settings.trading` gate.
- Data types: `Account`, `Position`, `PendingOrder`, `Deal`, `WireBar`, `Quote`, `ChartRequest`, `ChartMsg`, `PositionsSnapshot`, `TradeItem`, `TradeResult`, `SymbolCatalog`.
- Account plumbing: `backoffMs`, `pickAccount`, `ConnState`, `MAX_ACCOUNTS`, the `bridges` map; `journal-import.ts` through `Deal[]`.
- Preload and IPC pattern (`ipc.ts`, `preload.ts`, `contextBridge`).
- Branch only: `LoginForm.svelte` fields, `validateLogin`, `redact`; `safeStorage` pattern in `remote-store.ts`.
- Not reusable: ports, terminal folders, EA wire (`parseEAMessage`, `EACommand`), drawings, the remote relay (needs a desktop host).

Must be written new: the `Bridge` adapter, tick-to-`Quote` mapper, live-bar builder, symbol spec cache, demo-mode derivation, a credential store (the app has never stored an MT5 password), source plumbing and UI, the Android Capacitor plugin and its `window.vcg` branch, and per-symbol trade rules (current constants are fixed).

## 7. Recommended integration approach

Design only. Nothing was implemented. Source: 04-native.md and 05-provider.md. The Electron and Capacitor integration paths are from docs and source reading; no Electron or Capacitor experiment was run (NOT TESTED).

1. **Engine:** keep the mtapi library, with the TLS fix and the plain-HTTP directory removed. Add a per-broker domain table or a user-pinned host and domain. Finish the C ABI wrapper (all calls plus `mt5_poll` for quotes and trade events).
2. **Electron (macOS, Windows):** `src/main/mt5-direct.ts` with `createDirectBridge(id): Bridge`. Load the shared library with koffi, preferably inside a `utilityProcess` so blocking calls and crashes stay off the main process. The renderer sees only the narrow typed IPC. Main holds credentials. An N-API addon was judged more maintenance for no gain (inference). No local HTTP server.
3. **Android:** a new `@CapacitorPlugin` next to `VcgWebPlugin`, a JNI shim over `libmt5native.so` in `jniLibs/arm64-v8a` and `jniLibs/x86_64`, worker thread, events through `notifyListeners`. `gomobile bind` is the alternative (NOT TESTED). Add a branch in `src/platform/bridge.ts` exposing the missing `window.vcg` methods (`mt5Positions`, `mt5Deals`, `mt5Symbols`, `mt5Trade`, `mt5Accounts`) and `capabilities.mt5`.
4. **Source:** add a new `Source` value (for example `mt5direct`) and update the checks in `extras.ts`, `app-data.ts`, `Settings.svelte`, `source-pill.ts`. Existing providers stay as they are.
5. **Credentials:** Electron `safeStorage` (Keychain, DPAPI) in a separate file, decrypted only in main. Android Keystore-backed storage inside the plugin with backup disabled. Default to the investor (read-only) password. The app's invariant "never stores MT5 passwords" would change and needs sign-off.
6. **Order of work:** read-only against a demo first. Keep the `runTrade` gates and the demo-only default.
7. **Packaging:** macOS dylibs signed with the app's Team ID, or the `disable-library-validation` entitlement; `asarUnpack`; Windows DLL signed with the exe. These come from docs reading, not from a run.

## 8. Security and licensing risks

**Security (read or run):**
- Insecure TLS default in the engine (FAIL above). Fixed in the scratch copy only.
- Cleartext directory fallback `http://search.mtapi.io` (FAIL above). Third parties see which server names are queried.
- Dependence on third-party directories `mt5.mtapi.io` and `search.mtapi.io`.
- Hard-coded static key and build 5830, copied from the MetaQuotes web client (`DESIGN.md`, `cryptox.go:24-27`). MetaQuotes can change them at any time (inference).
- The password sits in memory as a plain string in `Config.Password`, so the wrapper must not log it (`02-engine.md`).
- Private IPs leak from directories (for example `10.224.4.55:443` for ExnessCY-Demo; the dial timed out).

**Licensing and ToS.** Legal review is required before any shipping.
- Source read: `https://github.com/voorz/mtapi` `LICENSE` says MIT, "Copyright (c) 2026 voorz". Inference: MIT code can sit in a proprietary app if the notice is added to `NOTICE`. This is not legal advice.
- Source read: `DESIGN.md:14-23` says the Python reference client "carries no license" and that mtapi is an original port from documented behaviour. The static key and constants are identical to the reference (`cryptox.go`). Inference: a provenance or copyright risk remains and cannot be resolved from the code.
- Source read: the app's own `LICENSE` is proprietary and says the app is read-only and "does not place orders". Inference: trade features conflict with that statement and the in-app terms.
- Source read (secondary, not the EULA text): `https://wiki.licenseware.io/wiki/metaquotes-metatrader-end-user-license-agreements/` says a user may not "reverse engineer, decrypt, decompile or disassemble the product, gain unauthorized access to its databases and network protocols".
- Source read (press quote): `https://www.financemagnates.com/forex/brokers/metaquotes-warns-brokers-about-illegal-plugins/` quotes MetaQuotes: "You will not ... create other software based on the MetaQuotes' software" (2013 notice to brokers).
- Source read: `https://www.mql5.com/en/about/terms` section 3.7 bars automated access to mql5.com. It covers the website, not the trading protocol.
- Source read: `https://cdn.vcgmarkets.com/doc_syc/VCG_Sez_Client_Service_Agreement_Nov_2025.pdf` section 4.12 lists "latency arbitrage, quote manipulation, or abuse of platform infrastructure" as prohibited. 03-compat-legal.md records that no clause names third-party clients, APIs or automation. It also says clients must keep login credentials confidential.
- Source read: `search.go:23-36` shows the directory lookup spoofs a MetaQuotes terminal User-Agent and cookie fingerprint. Inference: this is a ToS risk.
- Inference, low to medium confidence: the EULA reverse-engineering and "software based on" clauses may be argued against the engine's authors and possibly its users. No source read grants third-party clients access to the web terminal protocol, and none expressly forbids it for end users.
- NOT TESTED (not read): the primary MT5 EULA text, MT5 Web Terminal terms, VCG Markets Ltd (Mauritius) terms, the VCG website terms. The `metatrader5.com` web terminal help and terms URLs tried returned 404.
- Open for legal review: EULA applicability, the spoofed directory requests, per-entity VCG terms, and Apple App Store or Google Play policy on trading apps (the last was not researched at all).

## 9. Technical blockers

1. **Demo login not reached.** The configured server `BrexCapital-Demo` is not in any directory used (HTTP 404), and the broker's listed access points present a non-public Cloudflare Origin CA certificate. Every authenticated item is NOT TESTED.
2. **Windows x64 build NOT TESTED:** no C cross compiler, and the disk is full (about 170-700 MiB free, so zig cannot be extracted).
3. **TLS fix is scratch-only,** and the per-broker domain mapping does not exist.
4. **The native ABI is a stub** (`account` only, no event channel).
5. **Android runtime NOT TESTED** (no device or emulator run). The Capacitor plugin and JNI shim do not exist.
6. **Web/PWA gap.** Browsers cannot open raw TCP or TLS, and the engine sends a custom `Origin: https://<ip:port>` that a browser cannot set (`ws.go:121`). Whether the broker gateway would accept a browser WebSocket is NOT TESTED. A web/PWA build has no direct path. Treat it as unsupported; it stays on the Demo source.
7. **BrexCapital-Demo** is not discoverable (404), and the broker's access points use a certificate not trusted by default. It needs a pinned host and certificate trust decision.
8. **Unofficial protocol** can break without notice. Legal review is pending.
9. **Mobile trading surface is a design task,** because `window.vcg` on Android and web has no trade or account methods today.
10. **Per-symbol trade rules** are needed. The app's lot constants are fixed.
11. **Packaging items** are unchecked: 16 KB page alignment, macOS signing and entitlements, universal `lipo`.

## 10. GO / CONDITIONAL GO / NO-GO per platform

Nothing here is a runtime proof of trading or authentication. These verdicts rest on code reading, unauthenticated probes and build results.

| Platform | Verdict | Conditions |
|---|---|---|
| macOS (arm64 and x64) | **CONDITIONAL GO** | Both dylibs build and arm64 loads (x64 load is partial). Must still: (1) pass a read-only demo authentication and data test (attempted, FAIL at server resolution; see section 4); (2) ship the TLS fix, a per-broker domain table and no HTTP directory; (3) finish the ABI and event channel; (4) get legal review; (5) sign off the credential-storage change. |
| Windows x64 | **CONDITIONAL GO** (lowest confidence) | The engine is pure Go and the app already targets Windows, but the DLL was never built (NOT TESTED). Must first build and load-test the DLL (needs a cross compiler and free disk space to extract zig), then meet the macOS conditions. If the build fails, this becomes NO-GO until fixed. |
| Android (arm64 and x86_64) | **CONDITIONAL GO** | Both `.so` files build (runtime NOT TESTED). Must still: write and run the Capacitor plugin and JNI shim on a device or emulator; extend `window.vcg`; check 16 KB alignment; meet the macOS conditions, including a Keystore-based credential design. |
| Web / PWA | **NO-GO** | No direct path (see blocker 6). Not one of the three requested verdicts, shown for completeness. |

Overall: CONDITIONAL GO overall only if the demo authentication passes and legal review clears. Without both, the project should not proceed to production features. No production feature was implemented, and none will be until you approve.

## Addendum (demo auth retry, see 06-demo-auth-retry.md)
Evidence for the section 4 follow-up probes is now saved: `scratch/logs/dirprobe.log` (directory) and `scratch/logs/certs.log` (openssl). Corrections: 7 hosts on :443 were probed (not 4), all with one Cloudflare Origin CA certificate (SAN `*.qrsfx.com, mt5.qrsfx.com`, SHA-256 41:F3:A2:41:...:D4:95:B2), none verifying against system roots (FAIL). No directory (SearchMQ, mt5.mtapi.io, search.mtapi.io) knows `BrexCapital-Demo`; SearchMQ returns only `BrexCapital-Server` (IsDemo false). The local MT5 install references only `BrexCapital-Server`, with no Brex host:port. Login stays **NOT TESTED**: the certificate cannot be tied to Brex, and the access points are listed for a live server. 0 sessions used, no credentials sent. The verdict table is unchanged (all authenticated items NOT TESTED; macOS/Windows/Android remain CONDITIONAL GO on the same conditions).

## Addendum 2 (BrexCapital-Server attempt, see 07-demo-auth-brexserver.md)
With the corrected server name, SearchMQ resolved `BrexCapital-Server` (12 access points). Before any login, the connect-time pin check **failed**: access points present certificate 41:F3:A2:41:...:D4:95:B2 without SNI but 04:13:CF:C2:...:5B:B1:DB:D9 when the SNI is `mt5.qrsfx.com` (needed for hostname verification). The run stopped per the pinning condition: 0 sessions, no credentials sent (`scratch/logs/brex-demo.log`, `brex-cert-recheck.log`). All authenticated items and the demo/real determination stay **NOT TESTED**. The verdict table is unchanged. Section 4 results are unchanged except that the server-name problem is resolved; the remaining blocker is the certificate pin decision.

**Update after the pin decision:** with the 04:13:CF:C2:...:5B:B1:DB:D9 certificate pinned (SNI `mt5.qrsfx.com`, no InsecureSkipVerify), the TLS handshake passed (PASS), but the websocket upgrade to `/terminal` returned HTTP 404 on all Brex access points tested, before any login command (FAIL; `scratch/logs/brex-demo-run2.log`, `brex-demo-run3.log`, `brex-ws-probe.log`). No credentials were sent. Login and every authenticated item stay **NOT TESTED**. Verdict table unchanged; add to the per-broker risk list: Brex access points do not expose the engine's websocket endpoint.
