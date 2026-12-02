# MT5 Embedded Android Engine: Feasibility Report

Scope: Android only. Isolated work in /tmp/mt5-feasibility. The app repo was only read. Source: `notes/phase1.md` (source findings), `notes/phase2.md` (actual tests).

## Important finding about the host app
The repo at /Users/anuwat.t/_private/trader-tacking is **not a Flutter app**. It has no `pubspec.yaml`. It is a Capacitor 8 + Svelte/Vite web app with an Android shell (`android/`, minSdk 24, compile/target 36, no ABI filters or NDK config). Dart FFI, MethodChannel and EventChannel (Flutter APIs) therefore do not apply as written. Section 9 gives the Capacitor equivalent. If a separate Flutter app exists, the Flutter analysis below applies to it.

## 1. Recommended repository
**voorz/mtapi** (conditional). **vdemydiuk/mtapi is rejected.** It is a bridge to a running MT terminal through an Expert Advisor (`MtApi5.mq5`/`.ex5`, README: "not API for connection to MT servers directly"). It needs MT5 Desktop and an EA, and its build is Windows only.

## 2. Direct broker connection feasibility
- Source finding: voorz/mtapi is a pure Go client for the MT5 web-terminal protocol (TLS WebSocket `wss://<access-ip>:443/terminal`, binary frames). It has no terminal, DLL or EA. `Config.Host` connects straight to a broker access point.
- Test result: **NOT TESTED.** No demo credentials were supplied, and no broker was contacted.
- The protocol is unofficial and reverse-engineered, and the repo has 1 commit. Whether a live broker accepts this client is unproven.

## 3. Required dependencies
- Library: Go stdlib only (`go.mod` has no modules), go >= 1.23, no cgo in the library.
- Build tools: Go 1.23.4 (was not installed; downloaded to /tmp), Android NDK (27.2/28.2/29.0 present), OpenJDK 21. gomobile was not needed or tried.
- Runtime: only `liblog.so`, `libdl.so`, `libc.so` (Android system libs). PASS.

## 4. Android ARM64 build: **PASS**
`GOOS=android GOARCH=arm64 CGO_ENABLED=1`, NDK clang API 24, `-buildmode=c-shared`. Output `libmt5engine.so`, 2,968,144 B, ELF64 AArch64. 16 KB alignment: PASS only with `-extldflags=-Wl,-z,max-page-size=16384` (default is 4 KB, which fails the Android 15+/Play requirement).

## 5. Android x86_64 build: **PASS** (with a caveat)
`libmt5engine.so`, 3,077,552 B, ELF64 x86-64. The shipped file is still 4 KB-aligned. It was not rebuilt with the 16 KB flag. This matters only for emulators.

## 6. Native library loading: **NOT TESTED**
No device was connected, and the `Pixel_8_API_35` AVD has no `.ini`. `dlopen` on Android, Go runtime inside the app process, and AAR packaging are all untested. A `loadtest` binary is built and ready to `adb push`. Other results: original build PASS (`go build`, `go vet`), existing unit tests PASS (5 packages `ok`, offline only), exported symbol `Mt5ProbeLinked` PASS.

## 7. Demo account connection: **NOT TESTED**
No credentials. Nothing was simulated.
TLS: **NOT TESTED.** Source default is `InsecureSkipVerify: true`. `Config.TLSConfig` overrides it, and the wrapper uses a strict config, but no real broker certificate was tried. Brokers reached by IP may not verify.

## 8. Features (source support vs test)
Every feature below is **NOT TESTED** against a live broker. Offline unit tests cover protocol logic with fakes only.

| Feature | In source | Tested |
|---|---|---|
| Broker discovery | Yes: MetaQuotes signed network list, mtapi.io search (one default is plain HTTP), offline `servers.dat` | NOT TESTED |
| Account login | Yes: `Dial`, cmd 28 | NOT TESTED |
| Balance / equity | Yes: `Account()` | NOT TESTED |
| Symbol list | Yes: `Symbols()` | NOT TESTED |
| Real-time Bid/Ask | Yes: `Subscribe`, `OnQuote` | NOT TESTED |
| Historical candles | Yes: `Candles()` | NOT TESTED |
| Open positions | Yes: `Positions()` | NOT TESTED |
| Pending orders | Yes: `Orders()` | NOT TESTED |
| Trading history | Yes: `Deals(from,to)` | NOT TESTED |
| Buy / Sell | Yes: market, limit, stop, close, partial close, cancel | NOT TESTED |
| SL / TP | Yes: `TradeOptions`, `ModifyPosition/Order` | NOT TESTED |
| Auto-reconnect | Yes, opt-in `Config.AutoReconnect` | NOT TESTED (unit test `reconnect_test.go` PASS offline) |

Unsupported / gaps found in source: no exported Android-facing API (the wrapper only exports one probe function). A C/JNI API for login, quotes and trades must still be written. Discovery depends on third-party endpoints unless `servers.dat` or `Config.Host` is used.

## 9. Recommended integration approach
Evaluation based on the actual build output (a c-shared `.so` with a C ABI, callbacks via `OnQuote`):

| Option | Assessment |
|---|---|
| Dart FFI (Flutter) | Fits the `.so` directly. Quotes via a native port (`Dart_PostCObject`). Not usable in this repo, which has no Dart. |
| Kotlin MethodChannel | Needs a JNI/Kotlin layer in between. Fine for request/response (login, trade, history). Flutter API. |
| EventChannel | Suited to streaming quotes, but it needs the same Kotlin layer. |

Recommendation:
- If the target is a Flutter app: **Dart FFI** over the c-shared `.so`, with quotes pushed by a native port. It has the fewest layers and uses the build output as it is. Fall back to Kotlin plus MethodChannel/EventChannel if loading the Go runtime through FFI proves unstable.
- For this repo (Capacitor): a Kotlin Capacitor plugin loading the `.so` through JNI, with `notifyListeners` for quotes. This is the equivalent of the MethodChannel + EventChannel design.
- Either way, bundle `jniLibs/arm64-v8a` (and `x86_64` for emulators), built with the 16 KB flag. This was not integrated into the app.

## 10. Technical blockers
1. No live broker or device test: login, protocol acceptance and Go runtime loading are unproven.
2. TLS: default skips verification. If broker certs cannot verify, the strict requirement fails.
3. Unofficial protocol (build 5830 default). MetaQuotes can change or block it at any time.
4. Host app is Capacitor, not Flutter.
5. Go toolchain is needed on the build machine, and a JNI/C API still has to be written.

## 11. Security and licensing risks
- Source: MIT (c) 2026 voorz. DESIGN.md says the protocol came from a Python reference with no licence, as a "clean-room" port. Provenance cannot be checked (1 commit).
- Hardcoded `StaticKey` and a MetaQuotes HMAC key are public in source. The login handshake gets no real protection against MITM.
- Third-party discovery defaults (`mtapi.io`, one over HTTP) conflict with the "no third-party API" rule. They must be disabled.
- Reverse-engineered protocol use may breach MetaQuotes/broker terms. Credentials and trading authority are handled by an unreviewed, brand-new library. Play Store policy risk. Legal review is needed.

## 12. Final verdict: **CONDITIONAL GO**
Verified: the library compiles, its offline tests pass, and it cross-compiles to arm64-v8a and x86_64 `.so` files with only system-library dependencies. Not verified: loading on Android, TLS against brokers, any live broker connection and every capability at runtime. Conditions before a full GO:
1. Run `loadtest`/an app load on a real device or a repaired emulator.
2. Connect to a demo account with strict TLS and exercise all 12 capabilities.
3. Use the 16 KB link flag on both ABIs.
4. Remove third-party discovery.
5. Get a legal/terms review.
If step 2 fails on TLS or protocol acceptance, the verdict becomes NO-GO.
