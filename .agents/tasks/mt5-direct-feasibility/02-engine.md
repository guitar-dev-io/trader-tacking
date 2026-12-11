# 02 Engine: voorz/mtapi

Clone: `/Users/anuwat.t/_private/mt5-direct-feasibility-scratch/mtapi` @ 5fa9cb4 (pristine, untouched).
Patched copy: `.../mtapi-patched`. Diff: `.../tls-fix.diff`. Go toolchain installed in scratch only: `.../tools/go` (go1.27.4 darwin/arm64).
No credentials were used. No authenticated connection was attempted. Nothing under the app repo or its worktrees was modified.

## 1. Language, layout, type

| Item | Finding | Evidence |
|---|---|---|
| Language | Go, module `github.com/voorz/mtapi`, `go 1.23` | go.mod:1-2 |
| Dependencies | None. go.mod has no `require`; stdlib only | go.mod |
| Kind | Library (package `mtapi`) plus 4 example CLIs and a `workers` pool package. Not a server | doc.go; examples/{quote,trade,multi,stats}/main.go; workers/workers.go |
| Local HTTP/gRPC server | None. No `ListenAndServe`, `net.Listen` or grpc in non-test code. `net/http` is used only as a client (directory lookups, latency) | grep over *.go (non-test): no matches for Listen/grpc. PASS (target design allows embedding) |
| Size | ~7.5k lines incl. tests. Core: client.go 881, trade.go 734, internal/wire/wire.go 598, workers/workers.go 556, market.go 358, search.go 296, serversdat.go 295 | wc -l |
| License | MIT, "Copyright (c) 2026 voorz" | LICENSE:1-3 |
| Provenance | DESIGN.md:14-23 says it is a Go port of a reverse-engineered Python client whose repo "carries no license". The author claims a clean-room reimplementation from documented behaviour. Unverifiable. Static key and magic constants are identical to the reference | DESIGN.md:14-23; internal/cryptox/cryptox.go:24-27 |

## 2. What it speaks (from code)

It speaks the **MT5 Web Terminal WebSocket protocol**: TLS WebSocket, binary frames, to the broker's MT5 access server. It does not use the native TCP `mt5api.dll` protocol. DESIGN.md:179-193 lists native TCP as unimplemented Stage 2 research. PASS (confirmed in code).

- Transport: hand-written RFC6455 client over `tls.Client`, path `/terminal`, binary messages, fragment/ping handling. `internal/ws/ws.go` (`Dial` :67, `handshake` :99, Origin header :121). No third-party WS lib.
- Origin: `https://<addr>` (client.go:233, ws.go:121).
- Crypto: AES-256-CBC, zero IV, PKCS#7 (`internal/cryptox/cryptox.go` AESEncrypt). Fixed 32-byte static key hard-coded at cryptox.go:24-27 protects the command-0 handshake. The server returns a per-session key (client.go:394-426, key = body[66:]). Everything after uses the session key. Also an XOR chain cipher in the wire encoding.
- Framing: `internal/wire/wire.go` (BuildCommand, PackWire, Response parse). Command ids at wire.go:24-42: Auth 0, Logout 2, Account 3, Positions 4, Deals 5, Subscribe 7, Quotes 8, Rates 11, Trade 12, AcctUpdate 14, System 15, SymbolSpec 17, SpecInfo 18, TradeEvent 19, PosUpdate 22, Login 28, Symbols 34, Notify 42, Heartbeat 51. Default protocol build 5830 (client.go Config.Build).
- Login: command 28, 912-byte payload, password UTF-16LE @4, server name @480, login uint64 @736 (client.go:428-451).
- Trade: command 12, 248-byte `Op` struct in a 380-byte envelope (DESIGN.md:42-46; trade.go:594 `sendTrade`).
- Note: the login payload carries the **server name**, so a wrong or unlisted server name fails at login.

## 3. Discovery, auth, session

| Capability | Finding | Evidence | Label |
|---|---|---|---|
| Broker discovery | Name to access-point IPs via 3 HTTP directories tried in order: MetaQuotes `updates.metaquotes.net` (MD5-signed POST, spoofed MT5 terminal User-Agent and fingerprint cookie), `mt5.mtapi.io`, then **plain HTTP** `search.mtapi.io` | search.go:23-25, 36, 104-143, 265-290 | Implemented |
| Offline discovery | `servers.dat` parser (formats 503-506) | serversdat.go | Implemented (tests only; no live file tested) |
| Pin host | `Config.Host` skips discovery | client.go:322-329 | Implemented |
| Multi-IP failover | Tries every access point on dial failure; auth failure is not retried on other points | client.go:213-245 | Implemented |
| Authentication | cmd0 handshake then cmd28 login. Needs login, password, exact server name. Investor password works for reads | client.go:394-451 | Implemented, NOT TESTED live |
| Keepalive | Heartbeat cmd 51 every 3 s | client.go:697-715 | Implemented |
| Reconnect | Opt-in `AutoReconnect`: supervisor re-dials, re-auths, reloads account/symbols, restores subscriptions, backoff from 1 s. Interrupted trades fail with `ErrConnection`, never resubmitted. `OnReconnect` callback | client.go:736-845; reconnect_test.go | Implemented, tested against a local fake server only |
| Multiple accounts | `workers.Pool` keeps one independent session per (login, server) | workers/workers.go:463 GetOrStart | Implemented, fake-server tests only |

## 4. Capabilities

| Capability | Status | Where |
|---|---|---|
| Account info | Implemented (balance, credit, equity derived if zero) | account.go:12, 59 |
| Symbol discovery | Implemented (cmd 34, inflate). Some brokers return an empty list (RoboForex, TradeMax, XM), handled as empty | market.go:20-108; DESIGN.md:172-176 |
| Real-time quotes | Implemented: `Subscribe`, `SubscribeQuote(s)`, `Quote`, `OnQuote` | market.go:124-250 |
| History candles | Implemented: `Candles(symbol, tf, count)`, cmd 11, 48-byte records. Count-based only, no from/to range | market.go:316 |
| Positions | Implemented, with the stale-list workaround and live profit from quotes | history.go:18; positions_live.go |
| Pending orders | Implemented (list) | history.go:28, 80 |
| Trade history | Implemented as deals by time range (`Deals(from,to)`). No separate closed-orders history call | history.go:111 |
| Order send | Implemented: Buy/Sell, Limit, Stop, StopLimit, per symbol execution mode learning | trade.go:93-136 |
| SL/TP | On open via `TradeOptions`; modify via `ModifyPosition(sl,tp)` and `ModifyOrder` | trade.go:317, 398 |
| Close / partial close / cancel | Implemented | trade.go:228-238, 362 |
| Trade events | Implemented (`OnTrade`, cmd 19) | trade.go:690 |
| Order book / ticks / times and sales / equity history / password change / demo account creation | Absent (DESIGN.md Stage 2 backlog) | DESIGN.md:177-203 |
| Native TCP transport | Absent | DESIGN.md:179-193 |
| C ABI / c-shared export | Absent. No `import "C"`, no `//export` | grep. Needs a wrapper layer written by us |

All of the above was exercised only by the project's tests against an in-process fake MT5 server. None was tested against a real broker (NOT TESTED).

## 5. TLS audit

| # | Location | Finding | Verdict |
|---|---|---|---|
| 1 | internal/ws/ws.go:77 | `tls.Config{InsecureSkipVerify: true}` is the **default** when `Options.TLSConfig` is nil. Chain, expiry and hostname are not checked | **FAIL** (insecure default) |
| 2 | internal/ws/ws.go:43-46 | Comment states the default is intentional ("ssl.CERT_NONE", IP-addressed servers) | Documented rationale |
| 3 | client.go:41, 232 | `Config.TLSConfig` is passed through, so a caller can override. Default path still goes through #1 | Override works |
| 4 | internal/ws/ws.go:81-85 | `ServerName` defaults to the dialled IP | Cannot match any cert (see probe) |
| 5 | grep | No `MinVersion`, no pinned certificates, no custom `RootCAs`, no `VerifyConnection` in non-test code | Absent |
| 6 | client.go:233, ws.go:121 | Origin is set to `https://<ip:port>`. This is a header only, no validation | Info |
| 7 | search.go:24 | Directory fallback `http://search.mtapi.io/Search` is **plain HTTP**. Its response (access-point list) can be tampered with on the path | **FAIL** (cleartext; third party sees server names queried) |
| 8 | search.go:23, 25, 36 | MetaQuotes lookup spoofs a Windows MT5 terminal User-Agent, cookie fingerprint and signature | Licensing and ToS risk (section 7) |
| 9 | ws.go / wss | Only `wss` (TLS) is dialled. No plain `ws://` path | PASS |

Impact of #1: a network attacker can present any certificate. Auth and login are protected only by AES with a key derived from a **public static key** (cryptox.go:24-27) plus the session key sent back through that same channel. A MITM can decrypt the handshake, learn the session key, and read the account password in the login. So TLS verification is the only real protection and the default removes it. **Verdict: insecure by default.**

### Live TLS probe (no credentials, no WebSocket upgrade, unauthenticated TLS handshake only)
Directory lookups and TLS handshakes to public access points, run from `tlsprobe/` against the patched module.
- VCG: `VCGMarkets-Server` (5 access points) and `VCGMarketsSC-Server` (4) were discovered through SearchMQ (company query "VCG Markets"), `mt5.mtapi.io` and `search.mtapi.io`. The query "VCG" alone returned 404 from MetaQuotes but worked on the mirrors. PASS (discovery).
- VCG TLS: 3 of 5 access points answered a TLS handshake. Certificate: CN `*.vcgmarkets.com`, SANs `*.vcgmarkets.com, vcgmarkets.com`, issuer GoDaddy Secure CA G2, no IP SANs. 2 of 5 closed the connection during the handshake (EOF).
- Verification by IP fails with the stock verifier ("doesn't contain any IP SANs"), so the original default was bypassing a check that a correct config can pass. Setting `ServerName` to `x.vcgmarkets.com` verified successfully on all 3 reachable points. PASS.
- Exness (sample): same pattern, wildcard `*.exwebterm.com`, Sectigo. `ServerName=web.exwebterm.com` verified OK; `ServerName=evil.example.com` was rejected ("valid for *.exwebterm.com"). PASS.
- Private addresses leak into directories (`10.224.4.55:443` for ExnessCY-Demo): dial timed out.
- Conclusion: access servers present real CA-signed wildcard certs for the broker's domain. Proper verification is feasible if the caller supplies the expected domain per broker. That mapping is not provided by the engine or by the directory data and has to be added by us.

### Patch (scratch copy only)
`tls-fix.diff` (`diff -ru mtapi mtapi-patched`):
- ws.go: nil `TLSConfig` now yields `&tls.Config{MinVersion: tls.VersionTLS12}` with full chain and hostname verification. The `InsecureSkipVerify` literal is removed. `grep InsecureSkipVerify mtapi-patched` returns nothing.
- Doc comments in ws.go and client.go updated.
- Tests (client_test.go, directory_test.go, reconnect_test.go, trade_test.go, internal/ws/ws_test.go) now pass a `TLSConfig` trusting the httptest certificate. They relied on the insecure default. `gofmt -w` also reformatted client_test.go, which was unformatted upstream, so the diff is larger than the logical change.
- Side effect: with the patch, real brokers fail by default (IP vs wildcard cert) until the caller sets `Config.TLSConfig = &tls.Config{ServerName: "x.<broker-domain>"}`. The probe proves this works for VCG and Exness. Not done in the engine: per-broker domain mapping, pinning, HTTPS-only directory lists (still to do before any authenticated test).
- Not changed: plain-HTTP fallback directory (#7). Needs to be removed or made HTTPS-only before production. Directory results should also be validated against the expected broker domain.

## 6. Build and tests (real runs, host darwin/arm64, go1.27.4, GOTOOLCHAIN=local)

| Check | Result |
|---|---|
| `go build ./...` pristine | PASS |
| `go vet ./...` pristine | PASS |
| `go test -count=1 ./...` pristine | PASS: root 12.2s, cryptox, wire, ws, workers all `ok`. Examples have no tests |
| Patched, before test adaptation | FAIL as expected: 13 tests in root and ws fail with "x509: certificate signed by unknown authority". This confirms the tests depended on the insecure default |
| `go build ./...`, `go vet ./...` patched | PASS |
| `go test -count=1 ./...` patched (tests adapted) | PASS: root 11.0s, cryptox, wire, ws, workers all `ok` |
| Live broker auth (demo) | NOT TESTED (no demo credentials; user said never write credentials to files, and no authenticated test was run) |
| Cross-platform builds (darwin/amd64, windows/amd64, android arm64/x86_64) | NOT TESTED in this step (go was missing at setup; Windows cgo needs zig or mingw per 00-setup.md). The library is pure Go with no cgo, so only the future C-ABI wrapper needs a C toolchain |

## 7. Risks and blockers specific to the engine

1. **Insecure TLS default** (section 5). Fixed in scratch only. Production use needs the verified-ServerName approach plus a per-broker domain table.
2. **Reverse-engineered, unofficial protocol.** Build 5830 and the static key are copied from MetaQuotes' Web Terminal client. MetaQuotes can change them at any time. The code also spoofs a desktop MT5 terminal User-Agent for directory lookups (search.go:36). Broker or MetaQuotes ToS may forbid this. Needs legal review. Not a code verdict.
3. **Provenance and license.** MIT on the Go code, but the upstream reference has no license (DESIGN.md:21-23). Clean-room claim unverifiable.
4. **Dependence on third-party directories** (`mt5.mtapi.io`, `search.mtapi.io` over HTTP). Use `Config.Host` or a servers.dat/own table in production.
5. **No C ABI or mobile bindings.** Needs a c-shared wrapper (Electron native addon) and gomobile or cgo for Android. Not present.
6. **Credentials in memory as plain strings** in `Config.Password`. Fine for this design, but the wrapper must not log them.
7. Unproven against real brokers in this step. The README/DESIGN claim tests against Exness and others; I did not verify them.

## 8. Verdict for this step
- Engine speaks: MT5 Web Terminal WebSocket (wss, binary, AES-CBC with static plus session key, cmd ids 0/28/3/4/5/7/8/11/12/34/51). Library only, no server.
- Feature coverage in code is broad (all requested capabilities except order book/ticks). Live behaviour: NOT TESTED.
- TLS: FAIL by default (InsecureSkipVerify), fixable. Patched copy builds and passes tests. Real VCG certs verify when `ServerName` is set to the broker domain.
