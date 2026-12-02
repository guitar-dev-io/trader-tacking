# MT5 Native Engine for Electron + Android: Feasibility Report

Scope: investigation and isolated builds only. All work is in `/tmp/mt5-native-electron-android` (engine, outputs, throwaway Electron sample, loaders). The only file written in the repo is this report. Results use PASS / FAIL / NOT TESTED.

## 1. Summary

- **Recommended repository: `voorz/mtapi`** (pure Go, MIT, HEAD `5fa9cb4`). **`vdemydiuk/mtapi` is rejected** (HEAD `7fb6c9b`): it is a bridge to a running MT terminal through an Expert Advisor.
- A Go `-buildmode=c-shared` wrapper with a 7-function C ABI (`mt5.h`) builds for all five target platforms (plus Windows ARM64 as feasibility). All use the same `main.go` and header.
- Library loading PASSED on macOS arm64, macOS x64 (Rosetta), Android arm64 (physical device, from an `adb shell` process) and in an Electron main process (dev and packaged, arm64) through koffi. Dart FFI loads and calls the same dylib on the host (macOS arm64).
- Strict TLS (no bypass) works only when the access point is addressed by **hostname** (`access.metatrader5.com`). Dialing by raw IP fails certificate validation (no IP SANs). Brokers that expose only IP access points would fail without a TLS bypass.
- **Demo authentication and market data: NOT TESTED.** There are no demo credentials in the repo (`src/main/mt5-accounts.ts` states the app never stores MT5 passwords), and I did not invent any. Unauthenticated reachability was verified (directory lookup, TLS and WebSocket upgrade).
- **The mobile app is not Flutter.** The repo has no `pubspec.yaml`. It is Capacitor 8 (`capacitor.config.json`, `android/`). The Flutter FFI path applies only to a separate Flutter app. In this repo, Android needs a Capacitor plugin with JNI. The same `.so` and C ABI are reused.
- **Verdicts:** CONDITIONAL GO on all five platforms. The shared condition is a successful demo login and quote over strict TLS, which is the only unproven requirement.

## 2. Existing project structure (read only)

| Item | Finding |
|---|---|
| Desktop | Electron `^39.8.10`, Vite 7 + Svelte 5 renderer (`vite.config.mjs`, `vite/app-plugin.mjs`, `src/`). Main entry `gen/main/main.js`, built from `src/main/main.ts` by `scripts/build-core.mjs`. |
| BrowserWindow | `src/main/main.ts:198`: `preload: preload.js, contextIsolation: true`. `nodeIntegration` is not set (default false). Preload is `src/main/preload.ts`. Typed IPC is in `src/main/ipc.ts`. |
| Mac packaging | `npm run build:mac` uses `electron-packager`. It builds arm64 and x64 with an `--ignore` regex that excludes `src`, `vite`, `android` and others. No asar flag, so the default is no asar. |
| Win packaging | `npm run build:win` uses `electron-builder --win --x64`, with `"asar": false` and a `files` allow-list (`package.json` `build` field). |
| Mobile | Capacitor 8 (`@capacitor/android`), `android/` Gradle project. `webDir: www`. No Flutter or Dart anywhere. |
| Current MT5 source | `mt5/PriceTrackerBridge.mq5` is an **Expert Advisor** that talks to `src/main/mt5.ts` over a local TCP server. This is the model the brief forbids for the new engine. It is not touched. |
| Demo credentials | None. Grep of config and source found only test fixtures (`tests/ui/accounts-scenario.js`, fake logins). Auth and market data are NOT TESTED. |

## 3. Reference repositories (Phase 1)

| | voorz/mtapi | vdemydiuk/mtapi |
|---|---|---|
| Nature | Pure Go client of the MT5 web-terminal WebSocket protocol (`wss://<access>:443/terminal`). `DESIGN.md`: "no MetaTrader terminal, no DLL, no Windows". | Bridge between a MT terminal and .NET/Python through an Expert Advisor. `README.md` L3: "It is not API for connection to MT servers directly." L4: commands run "by MtApi's expert linked to chart of MetaTrader". |
| External MT5 terminal / EA | No | **Yes** (`mq5/`, `MtApi5` EA, `MtService`). Net8 `MtApi5.csproj` and a Python client both depend on that service. |
| Verdict | Accepted | **REJECTED** (terminal + EA required) |
| Dependencies | Go stdlib only (`go.mod` has no `require`). No cgo in the library. | .NET, MQL EA, MetaTrader terminal |
| License | MIT (c) 2026 voorz | MIT (c) 2014 Vyacheslav Demidyuk |
| Maturity | 1 commit visible, unofficial reverse-engineered protocol | Mature, but irrelevant |

Unit tests of voorz/mtapi (`go test ./...` in my copy): PASS (mtapi, cryptox, wire, ws, workers; offline).

## 4. Engine design built and tested (isolated)

- Source: `/tmp/mt5-native-electron-android/engine/main.go`, header `engine/mt5.h`. Dependency is `github.com/voorz/mtapi` through a `replace` to the local clone. `go vet` is clean.
- Exported C ABI (7 functions): `mt5_abi_version`, `mt5_resolve`, `mt5_connect`, `mt5_account`, `mt5_quote`, `mt5_close`, `mt5_free`. They pass JSON strings and an `int64` handle. The caller frees returned strings with `mt5_free`.
- The TLS config passed to `mtapi.Dial` is `&tls.Config{MinVersion: TLS1.2}`. Verification is on.
- `mt5_connect`, `mt5_account` and `mt5_quote` are compiled and exported but were never run against a broker.
- Actual engine dependencies: Go stdlib and voorz/mtapi only. Native runtime dependencies are listed in section 6.

## 5. Direct connectivity (no credentials)

| Check | Result |
|---|---|
| `mt5_resolve("MetaQuotes-Demo")` from macOS arm64 via the dylib | PASS: 62 access addresses (MetaQuotes signed directory, strict TLS) |
| Same call on a physical Android arm64 device (from the `.so`) | PASS (same result) |
| Same call from Dart FFI (host macOS arm64) | PASS (`ok=true ips=62`) |
| Same call inside Electron main (dev and packaged, arm64) | PASS |
| `openssl s_client` to `access.metatrader5.com:443`, strict verify | PASS (`*.metatrader5.com`, RapidSSL, return code 0) |
| Strict TLS + WebSocket upgrade, `access.metatrader5.com:443`, path `/terminal` (internal `ws.Dial`) | PASS |
| Same to `194.164.179.214:443` (raw IP) | FAIL: `x509: cannot validate certificate ... doesn't contain any IP SANs` |
| Login, account, quotes | NOT TESTED (no credentials) |

Library default for `ws.Options.TLSConfig == nil` is `InsecureSkipVerify: true`. My wrapper always sets a strict config, so the default is never used. Directory lookup falls back to `mt5.mtapi.io` and `search.mtapi.io` (a plain-HTTP URL) when MetaQuotes' directory has no match (`search.go`, `FindServer`/`SearchServers` loops over `SearchMQ, SearchMT5IO, Search`). Those are third-party endpoints and violate the "no third-party API" rule. A patch or the `Host` pin is required.

## 6. Native build results (Phase 2)

Toolchain: Go 1.23.4, NDK r27.2.12479018 (clang, API 24), Apple clang, zig 0.13.0 as C cross-compiler for Windows. Flags: `-buildmode=c-shared -trimpath -ldflags="-s -w"`. Android adds `-Wl,-z,max-page-size=16384`.

| Platform | Artifact | Size | Build | Exports (7 `mt5_*`) | Runtime dependencies |
|---|---|---|---|---|---|
| macOS arm64 | `libmt5.dylib` | 5.45 MB | PASS (native) | PASS (`nm -gU`) | libSystem, CoreFoundation, Security, libresolv (all OS) |
| macOS x64 | `libmt5.dylib` | 5.70 MB | PASS (cross-arch on arm64 host, `clang -arch x86_64`) | PASS | same |
| Windows x64 | `mt5.dll` | 5.95 MB | PASS (cross-built from macOS with zig; PE32+ x86-64) | PASS (`llvm-readobj --coff-exports`) | KERNEL32 and `api-ms-win-crt-*` (UCRT, in box on Windows 10+; no VC++ redistributable) |
| Windows ARM64 (feasibility only) | `mt5-winarm64.dll` | 5.54 MB | PASS (compile only; PE32+ Aarch64) | PASS | same |
| Android arm64-v8a | `libmt5.so` | 5.94 MB | PASS (NDK r27) | PASS (`llvm-nm -D`) | `liblog.so`, `libdl.so`, `libc.so`; LOAD segments aligned 0x4000 (16 KB) |
| Android x86_64 | `libmt5.so` | 6.27 MB | PASS (NDK r27) | PASS | same; 16 KB aligned |

Notes:
- The Go dylib's install name is the bare `libmt5.dylib`. Loading by absolute path works, but bundling should set an `@rpath` or `@loader_path` name if it is linked rather than `dlopen`ed.
- Cross-compilation does not prove runtime compatibility. Runtime status is in section 7.

## 7. Native library loading results

Test: C loader (`load.c`) that does `dlopen`, `dlsym` for all 7 symbols and calls `mt5_abi_version` (returns 1).

| Platform | Result | Evidence |
|---|---|---|
| macOS arm64 | PASS | native loader process, and Electron main (dev and packaged), and Dart FFI |
| macOS x64 | PASS (Rosetta 2) | x86_64 loader run through `arch -x86_64`. Not run on Intel hardware. |
| Windows x64 | NOT TESTED | no Windows host. Compile only. |
| Android arm64 | PASS (shell process only) | physical device (model `2201123G`, SDK 35, arm64-v8a, 4 KB pages): loader pushed to `/data/local/tmp`, `dlopen`, 7 symbols, ABI 1, `mt5_resolve` PASS. **Loading inside an app process (APK, JNI, Dart) is NOT TESTED.** |
| Android x86_64 | NOT TESTED | no x86_64 emulator was booted (`Pixel_8_API_35` AVD is broken; an x86_64 `google_apis_playstore_ps16k` image exists but was not launched; disk was nearly full) |

## 8. Electron integration (Phase 3)

Throwaway sample in `/tmp/mt5-native-electron-android/electron-sample` (Electron 39.8.10, koffi 3.4.0, electron-builder 26.18.0). The real app was not touched. The main process loads the dylib with koffi and exposes two `ipcMain.handle` channels. The preload exposes `window.mt5.abi()` and `window.mt5.resolve(server)` with `contextBridge`. Window settings: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`. The `server` argument is validated in main against `^[\w.\- ]{1,64}$`.

| Check | Result |
|---|---|
| Node FFI: koffi (prebuilt N-API-style `.node`, MIT, no rebuild for Electron) | PASS |
| `ffi-napi` / `node-ffi-napi` | Not tried. Known to need per-Electron-ABI rebuilds and to be poorly maintained. Not recommended. |
| Custom N-API addon | Not built. Unnecessary: koffi covers the ABI. Kept as fallback (needs node-gyp per OS/arch). |
| Dev run (`electron .`), arm64: ABI call and `mt5_resolve` through IPC | PASS (`abi=1`, 62 IPs) |
| Renderer isolation: `typeof require` and `typeof process` in renderer | PASS (both `undefined`) |
| Go runtime inside the Electron main process (goroutines, TLS, async `resolve.async`) | PASS (no crash, no signal conflict seen in this short run) |
| Packaged (`electron-builder --mac --arm64 --dir`, asar on) run | PASS. `asarUnpack: ["native/**"]` placed the dylib in `Resources/app.asar.unpacked/native/...`. electron-builder also auto-unpacked koffi's `koffi.node`. The main process built the path from `process.resourcesPath/app.asar.unpacked`. Same results as dev. |
| Packaged macOS x64 and Electron-x64 run | NOT TESTED |
| Windows packaged / dev run | NOT TESTED (koffi ships `win32_x64` prebuilds; `mt5.dll` was copied into the sample but never run) |
| Code signing | The packaged build was ad-hoc signed (`Signature=adhoc`, the dylib is also ad-hoc linker-signed). Developer ID signing, hardened runtime, notarization and stapling are NOT TESTED (no certificate). Requirement: sign `libmt5.dylib` and `koffi.node` in the same pass as the app. With the same Team ID, hardened runtime should load them. A different signer would need `com.apple.security.cs.disable-library-validation`. |
| macOS App Sandbox | Not applicable to the current distribution (electron-packager, no MAS). Under App Sandbox the outbound-network entitlement is required. NOT TESTED. |
| Windows signing | Authenticode on `mt5.dll` NOT TESTED. A Go-built DLL may attract antivirus heuristics. |
| Local HTTP server | Not used. |

Fit with the current build setup (read, not changed):
- `build:win` has `asar: false`, so no `asarUnpack` is needed there. Native files only need to match the `files` allow-list.
- `build:mac` uses `electron-packager`. A `native/` folder must not match its `--ignore` regex. If asar is enabled there, `--asar.unpack` is needed.
- Both x64 and arm64 mac dylibs must ship and be selected by `process.arch`.
- Renderer code and Vite are unchanged. The IPC channels need to be added to `src/main/ipc.ts` and `preload.ts` when implemented.
- Quotes must be pushed to the renderer through `webContents.send`. The sample only proved request/response. `mt5_resolve` and `mt5_connect` can block up to 20-30 s, so koffi `.async()` must be used (done in the sample).

## 9. Android and Flutter (Phase 4)

| Check | Result |
|---|---|
| NDK compatibility (r27.2, API 24 matches `android/variables.gradle` minSdk 24) | PASS (build). NDK r28.2 and r29 are installed but were not used for the build. |
| Same source and same C ABI for Electron and Android | PASS. One `main.go` and `mt5.h` produced the dylib, dll and so. The Electron sample, a C loader and a Dart script call identical symbols. |
| Dart FFI, `DynamicLibrary.open` + `lookupFunction` + calling `mt5_resolve` (host macOS arm64, `dart run`) | PASS |
| Dart FFI on Android (APK, `jniLibs`) | NOT TESTED |
| Capacitor (this repo): load the `.so` | NOT TESTED. Needs a Kotlin Capacitor plugin with JNI/`System.loadLibrary`, because there is no Dart. Quotes via `notifyListeners`. |
| 16 KB page alignment | PASS for both ABIs (0x4000 LOAD alignment). |
| Single Flutter FFI plugin covering Android + macOS + Windows | Feasible by design (`ffiPlugin` with Android `jniLibs/<abi>`, macOS `vendored_libraries` in the podspec, Windows `bundled_libraries` in CMake). **NOT TESTED:** no plugin was created. Flutter 3.50.1 is installed. |
| Streaming quotes through Dart FFI | NOT TESTED. Needs a native port (`Dart_PostCObject`) or polling. The current C ABI is request/response only. |

## 10. Supported trading capabilities (voorz/mtapi source, none run against a broker)

| Capability | In source | Exposed in my ABI | Tested |
|---|---|---|---|
| Broker lookup | Yes (`FindServerIPs`, `servers.dat`) | `mt5_resolve` | PASS for MetaQuotes-Demo (no credentials needed) |
| Login | Yes (`Dial`) | `mt5_connect` | NOT TESTED |
| Account balance/equity | Yes (`Account`) | `mt5_account` | NOT TESTED |
| Symbols, subscribe, quotes (`OnQuote`) | Yes | `mt5_quote` (single snapshot) | NOT TESTED |
| Candles, positions, orders, deals | Yes | No | NOT TESTED |
| Market/pending orders, SL/TP, close, modify | Yes (`trade.go`) | No | NOT TESTED |
| Auto-reconnect | Yes (opt-in `Config.AutoReconnect`) | No | NOT TESTED (offline unit test PASS) |

## 11. Security and licensing risks

- Licenses: voorz/mtapi MIT (2026); vdemydiuk/mtapi MIT (2014); koffi MIT; Go BSD-3; zig MIT. The Go dependency tree adds nothing.
- Provenance: voorz/mtapi has a single commit and says it is a port of an unlicensed Python reference ("clean-room"). Its origin cannot be verified. A legal review is needed.
- The protocol is reverse-engineered and unofficial. MetaQuotes or brokers can change or block it, and use may breach broker or MetaQuotes terms. This is also a store-policy risk for Google Play.
- Credentials and trading authority go through a new, unreviewed library. The login handshake uses a `StaticKey` and an HMAC key that are public in source.
- Third-party fallbacks (mtapi.io, one over HTTP) must be removed.
- Strict TLS limits compatibility to brokers with hostname-based certificates. Bypassing TLS is not allowed.
- Go runtime inside Electron and Android app processes (signal handlers, thread model) was tested only briefly (arm64 macOS Electron). Long-run stability is unproven.
- The existing app comment (`src/main/mt5.ts`, `PriceTrackerBridge.mq5`) is the EA-based source. A new engine would replace, not extend, that path.

## 12. Technical blockers

1. Demo login and market data are unproven (no credentials). If the protocol is rejected or TLS fails for the target broker, the verdict becomes NO-GO.
2. IP-only broker access points fail strict TLS.
3. Third-party directory fallbacks in the library need removal.
4. Mobile host is Capacitor, not Flutter. A JNI Capacitor plugin must be written, or a Flutter app must exist.
5. Windows runtime, Windows signing, macOS notarization, Android in-app loading and the x86_64 Android runtime are untested.
6. The C ABI has no streaming callback or port. It must be extended.
7. Go toolchain plus NDK (and zig or mingw for Windows) are needed on the build machine.

## 13. Final verdicts

| Platform | Compile | Load | Direct connection | Demo auth | Market data | Verdict | Conditions |
|---|---|---|---|---|---|---|---|
| macOS arm64 | PASS | PASS (also Electron dev and packaged, Dart FFI) | PASS to access point (hostname); login NOT TESTED | NOT TESTED | NOT TESTED | **CONDITIONAL GO** | Demo login and quote over strict TLS; sign and notarize dylib and koffi with the app. |
| macOS x64 | PASS | PASS (Rosetta only) | PASS (arm64 path; same code) | NOT TESTED | NOT TESTED | **CONDITIONAL GO** | As above, plus a run on Intel hardware and a packaged Electron x64 test. |
| Windows x64 | PASS (cross-built) | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | **CONDITIONAL GO** | Run on a real Windows host with Electron and koffi; sign the DLL; check antivirus; demo login. |
| Android arm64 | PASS | PASS (shell process); app process NOT TESTED | PASS to directory (device); login NOT TESTED | NOT TESTED | NOT TESTED | **CONDITIONAL GO** | Load inside an APK (JNI Capacitor plugin or Flutter FFI plugin); demo login; add a streaming API. |
| Android x86_64 | PASS | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | **CONDITIONAL GO** (emulator use) | Boot an x86_64 emulator and load the library; low product priority. |

Global conditions for every platform: (a) a successful demo login, account read and quote with TLS verification on; (b) removal of the mtapi.io fallbacks; (c) legal review of the reverse-engineered protocol; (d) no iOS work was done.

## 14. Recommendations (nothing implemented)

1. Obtain a demo account from a broker whose access point has a hostname certificate (the MetaQuotes demo works at the TLS level) and run `mt5_connect`, `mt5_account` and `mt5_quote` through the built libraries. This one test decides GO or NO-GO.
2. Fork or patch voorz/mtapi to remove the third-party search fallbacks. Pin the revision.
3. Use one `engine/` source tree with the `mt5.h` ABI. Use koffi in the Electron main process, with the preload and contextBridge pattern from the sample. Use `asarUnpack` only where asar is enabled.
4. For Android in this repo, write a Kotlin Capacitor plugin with JNI; for a Flutter app, use an FFI plugin.
5. Add a callback or a polling API for quotes before integration.

## 15. Housekeeping

- Isolated workspace: `/tmp/mt5-native-electron-android` (engine, `out/` artifacts, loaders, sample sources; sample `node_modules` and `dist` were removed to free disk).
- The disk was nearly full during the run. To make space I deleted my own earlier clone of vdemydiuk/mtapi in `/tmp/mt5-feasibility` (its evidence is recorded above), the Go toolchain archive and build caches, and the npm and Electron caches. No project file was changed.
- Device files left at `/data/local/tmp/mt5t` on the Android device.
