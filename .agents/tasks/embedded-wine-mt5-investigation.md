# Embedded Wine + MT5: investigation (read-only)

## 1. Summary

- **Technically feasible, but the project already does most of it, and the open blocker is licensing, not code.** Price Tracker is an Electron desktop app (plus Capacitor Android and web builds). It already launches MT5 under Wine on macOS, auto-installs and compiles its own EA, and receives quotes, positions, deals and trade acks over TCP. No new bridge is needed.
- **What is missing for "log in to the broker without installing other programs":** the app does not ship `terminal64.exe` or Wine. The user must install MT5 first (Setup links to metatrader5.com), then log in inside MT5's own window. The app never stores broker passwords.
- **Bridge choice:** option (b), the MQL5 EA with a socket, is already built and tested. Option (a), Python `MetaTrader5` inside Wine, would add a Python runtime and a second IPC path for no gain (see section 5).
- **Local machine:** Apple Silicon (arm64), Rosetta installed, no standalone Wine. `/Applications/MetaTrader 5.app` (MetaQuotes' official macOS build, 720 MB) is installed. It bundles wine-11.7 (x86_64), and an MT5 `terminal64.exe` is running under it right now. The app's `findWine` already uses that bundled Wine.
- **Prior report:** `/Users/anuwat.t/_private/trader-tacking/.agents/tasks/mt5-embed-background-report.md` reached the same conclusion on code. It recommends not redistributing MT5 because of the EULA. I did not re-read the EULA, so treat licensing as unverified.

## 2. Evidence

### Q1. Stack and platforms
- `package.json`: Electron ^45, TypeScript, Svelte 5, Vite 8, `lightweight-charts` 5.3. The main process is compiled to `gen/main/*.js` by `scripts/build-core.mjs` (esbuild); the renderer by `vite build --mode desktop`. Tests: `node --test tests/unit/*.test.js`; UI tests via `electron tests/ui/run.js`.
- Packaging: macOS via `electron-packager` (`build:mac`, arm64 and x64, `--app-bundle-id=local.pricetracker.app`). Windows via `electron-builder` (NSIS, portable, zip; x64). `asar: false`.
- Android: Capacitor 9 (`capacitor.config.json`, `android/`, `scripts/build-www.js`). Web/PWA: `www/`, `site/`.
- Platform flags: `src/platform/flags.ts` (`HAS_VCG` is true only on Android and web), `src/platform/bridge-desktop.ts`, `bridge.ts`.
- MT5 integration is desktop-only (macOS and Windows). README line 26 says the same.

### Q2. Current data, accounts and orders (existing integration)
| File | Role |
|---|---|
| `src/main/mt5.ts` | `createBridge(id)`: TCP server on `127.0.0.1:<port>`; the EA connects in. Exposes `start/stop/request/positions/deals/watch/trade/drawSync/status`. Also `findExpertDirs` (~388), `findWine` (~408), `planLaunch` (~443). |
| `src/core/mt5-protocol.ts` | `parseEAMessage`, the wire protocol (pure, unit-tested). |
| `mt5/PriceTrackerBridge.mq5` | 1249-line EA (v1.05+ read, v1.10+ trade). Dials out via `InpHost/InpPort/InpTimerMs`. |
| `src/main/mt5-accounts.ts` | Multi-account: one portable terminal folder plus one port per account, `MAX_ACCOUNTS = 8`. Saved logins are not copied to a new account. |
| `src/main/mt5-auto.ts` | `decide()`: auto-launch and watchdog policy (pure). |
| `src/main/main.ts` | `launchAccount` (~614), `mt5AutoCheck` (5 s timer), `mt5AutoQuit` on `before-quit`, add-account (~740-810), `win.on('close')` hides to tray (~205). |
| `src/main/ea-update.ts` + `src/core/ea-version.ts` | Copies and compiles a new EA when the version is old. |
| `src/main/trade-run.ts`, `src/core/mt5-trade.ts` | Order sending, off by default, demo-only until enabled. |
| `src/main/api.ts`, `src/main/price-tracker-mcp.ts` | Local API and MCP server. |
| `src/ui/setup/{Setup.svelte,content.ts}`, `src/ui/accounts/`, `src/ui/connect/` | Setup wizard (MT5 download link, `content.ts` lines ~14, 93-99), accounts and connect UI. |
- There is **no broker login screen**. `main.ts` line 810 tells the user to "login to the broker in that MT5 window". `mt5.ts` only reads `login/broker/server` from the EA's hello message (line 152).
- There is no generic data-provider interface. The source switch is `settings.source` (mt5, VCG on mobile and web, a Binance demo source).
- VCG (WebTrader scraping) was removed from desktop in commit 9d0161f for legal reasons. That is a signal the owner is already wary of scraping and redistribution risk.

### Q3. Where an embedded MT5 would fit
- **MT5 runtime manager (background process):** extend `launchAccount` / `planLaunch` / `findWine` in `src/main/mt5.ts` and `src/main/main.ts`. Add an app-owned Wine prefix under `app.getPath('userData')`, using the same `WINEPREFIX` pattern as `planLaunch`.
- **Provisioning step:** new module such as `src/main/mt5-runtime.ts` (download or locate Wine, run `wineboot`, install MT5, then call the existing `ea-update.ts`). Keep it pure and testable like `mt5-auto.ts`.
- **Login screen:** a new Svelte panel in `src/ui/connect/` or `src/ui/accounts/`, plus an IPC handler in `src/main/ipc.ts`. MT5 supports `/config:` with a `[Common]` section holding `Login=`, `Server=` and `Password=`. The app already passes `/config:<ini>` (`planLaunch` builds it). So login can be driven by the existing ini, with no Python.
- **Gate:** keep the existing "demo only" trade gating (`trade-run.ts`).

### Q4. Packaging and distribution today
- Mac: `electron-packager`, then in CI (`.github/workflows/build.yml`, job `mac`) ad-hoc signing (`codesign --force --deep -s -`) and a zip. No Developer ID, no notarization, no entitlements file in the repo. Windows: unsigned (`CSC_IDENTITY_AUTO_DISCOVERY: 'false'`).
- Effect of bundling Wine plus a prefix plus MT5:
  - **Size:** the bundled Wine is 381 MB; the whole MetaQuotes app is 720 MB. The current app is small. A bundled build would be several hundred MB per architecture.
  - **Signing/notarization:** Wine binaries need hardened runtime plus entitlements (JIT, unsigned executable memory, disable library validation). MetaQuotes' own bundle is signed by team 4LK8F7J843 with the `runtime` flag. Re-signing it under your own identity is possible but untested, and ad-hoc signing will trip Gatekeeper on the many nested binaries.
  - **Sandbox:** this app is not App Sandboxed (Electron-packager build, no entitlements), so spawning Wine with `spawn(..., {detached:true})` works as it does today. Mac App Store distribution would not allow it.
  - **Prefix:** a Wine prefix must live in writable user space, not inside the signed bundle. A prefix created on first run is about 1 GB.
  - **Architecture:** MetaQuotes' Wine is x86_64 and runs under Rosetta on Apple Silicon; the Mac build already ships arm64 and x64.

### Q5. Bridge choice
- **(b) MQL5 EA plus TCP: fits.** It is already implemented: framed protocol, reconnect with backoff, version negotiation (`caps`), trade and deals, multi-account ports, and unit tests (`tests/unit/mt5*.test.js`). It runs inside MT5, so no extra runtime in the prefix.
- **(a) Python `MetaTrader5` in Wine: does not fit.**
  - It needs a Windows Python and the `MetaTrader5` wheel inside the same prefix, which adds roughly 100 MB or more and a second IPC layer (the Node app would still need a socket or HTTP to the Python process).
  - The package attaches to a running terminal through IPC that has not been verified under Wine here.
  - The repo has no Python runtime except `tools/vcg_price_feed.py`, a dev tool.
  - It duplicates what the EA already does and breaks the existing protocol and tests.
- A ZeroMQ transport is unnecessary: the existing TCP loopback already works, and adding a native dependency to Electron has a cost.

### Q6. Local machine (nothing installed or changed)
- `uname -m`: arm64 (Apple Silicon). `sw_vers`: macOS 27.2.1.
- Rosetta: present (`com.apple.pkg.RosettaUpdateAuto`, `/Library/Apple/usr/share/rosetta`).
- `which wine wine64 wine-stable`: not found. `brew list | grep -i wine`: nothing.
- `/Applications/MetaTrader 5.app`: version 5.0.6275, bundle id `net.metaquotes.wine.MetaTrader5`, Wine at `Contents/SharedSupport/wine/bin/wine` (Mach-O x86_64, `wine-11.7`, no `wine64`). The prefix is `~/Library/Application Support/net.metaquotes.wine.metatrader5` and contains `drive_c/Program Files/MetaTrader 5`. A `terminal64.exe` and a `wineserver` are running now. This is the setup the app's `findWine` / `findExpertDirs` already target.

## 3. Open points (flagged, not decided)
1. **Target end users:** Mac only, or Mac plus Windows? On Windows, MT5 runs natively and Wine is not needed, so "embedded Wine" only matters on Mac. Linux and mobile are out of scope for MT5 today.
2. **Bundle MT5 or download at first run?** Bundling means redistributing MetaQuotes' binary. Downloading the official installer or the broker's installer at first run, with the user accepting the EULA, avoids that.
3. **Distribution to third parties?** Personal use on your own machines has almost no licensing exposure. Distributing to others brings in the MT5 EULA, the Wine LGPL obligations, notarization costs, and support load.

## 4. Recommended minimal proof of concept (no bundling, about 1-2 days)
Goal: demo account login and one quote, driven from the app with no manual MT5 steps.
1. **Reuse the existing MetaQuotes Wine** (`findWine` with `/Applications/MetaTrader 5.app`). In a scratch folder, check that this works: `WINEPREFIX=<tmp prefix> wine terminal64.exe /portable /config:<ini>` with `[Common] Login/Server/Password` of a demo account, plus `[StartUp] Expert=PriceTrackerBridge Symbol=EURUSD`. Check that `createBridge` logs "EA เชื่อมต่อแล้ว" with the right `login`.
2. **Add an IPC `mt5-login-demo`** in `src/main/ipc.ts` and a small form in `src/ui/connect/`. It writes the ini via `planLaunch` and `launchAccount`, and does not persist the password (match the existing no-password policy; pass it only via the ini, then delete the ini).
3. **Fetch a quote:** confirm a tick arrives through the existing `watch(['EURUSD'])` path and shows in the UI. This needs no new protocol code.
4. **Second PoC, only if bundling is wanted:** download Wine (for example a Gcenx/Whisky-style build) into `userData`, run `wineboot`, download the broker's `mt5setup.exe` at first run, and install silently (`/auto`). Measure time, disk use, and Gatekeeper behavior.
5. Test on a clean Apple Silicon user account. `mt5.test.js`, `mt5-accounts.test.js` and `mt5-auto.test.js` cover the pure parts.

## 5. Risks
- **Licensing (highest):** the MT5 EULA reportedly forbids sublicensing and transfer; I only read third-party summaries (cited in the prior report), not the full text. Get written permission from MetaQuotes or legal advice before bundling `terminal64.exe` for third parties. Downloading at first run is the safer design.
- **Notarization/signing:** the current ad-hoc signing is not enough for Gatekeeper on downloaded builds that include nested Wine binaries. A paid Apple Developer ID and notarization are needed for distribution.
- **Apple Silicon:** Wine runs under Rosetta; Apple has announced that Rosetta will be phased out in future macOS releases, so long-term Mac support depends on Wine builds that run natively on arm64 or on MetaQuotes keeping its app updated. (Verify the current schedule before committing.)
- **Fragility:** brokers' MT5 installers, custom server lists, WebView2 prompts, and Wine upgrades can break unattended setup. The existing code notes Mac multi-instance as "not tested on real hardware".
- **Credentials:** a login form means the app handles broker passwords. Keep them out of settings, logs and the ini after launch.
- **Size and support:** several hundred MB per build, plus support for Wine problems you do not control.
- **Trading safety:** keep the existing demo-only gate when adding login; a friendlier login raises the chance a non-expert user attaches a live account.

## 6. Recommendation
Do not bundle MT5. Keep the "user installs MT5" model and remove the friction around it: a one-click "install MT5" step that downloads the official or broker installer into an app-owned prefix at first run, the login form feeding the `/config:` ini, and the existing EA bridge. Decide the three open points above before starting the second PoC.
