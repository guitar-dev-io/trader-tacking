# Implementation Plan: broker login + remote MT5 channel

Work only in `/Users/anuwat.t/_private/trader-tacking/.worktrees/broker-login-remote` (branch `feat/broker-login-remote`, base a3763b8). Commit work on this branch in the worktree. Never merge into main and never push, so the user reviews the branch. Baseline today: `npm test` 282 pass, `npm run typecheck` clean. The same content is split into FEAT-001..003 JSON files in this folder (`features/`, `context.json`, `task.json`); the FEAT files carry the detailed steps.

## Decisions

**First-run MT5 download: OUT of this pass.** Reasons: (1) the EULA acceptance flow and legal review are unresolved (the background report marks redistribution as `[ไม่แน่ใจ]`); (2) on macOS MT5 is a Wine bottle, so a download means running a .pkg/DMG or creating a bottle, which cannot be verified on this machine without altering the user's install; (3) broker installers differ, and there are no checksums or signatures to verify. This pass ships the minimum: the login form works with an existing MT5 install, and when `planLaunch` returns `missing: 'terminal64.exe'|'wine'` the form shows the existing Setup link (https://www.metatrader5.com/en/download). Follow-up: open the official installer in the browser, user accepts the EULA there, app then detects it.

**Stage 2 transport: direct connection to the desktop host with application-layer end-to-end encryption (no relay).**

| Option | Security | Setup for non-expert | Cost |
|---|---|---|---|
| A. Direct LAN, host listens on its own port, payload sealed with NaCl box | Good: no third party; works over plain HTTP because encryption is in the payload, not TLS; paired device keys, revocable | Low on home Wi-Fi: toggle on, paste a code | Free |
| B. Tunnel (Tailscale / Cloudflare Tunnel / WireGuard) | Good, but the user installs and learns another program, which is what the user wants to avoid | High | Free to low |
| C. Hosted relay | Needs a server we run, TLS and abuse handling; relay sees metadata; E2E still required | Lowest for the user (works anywhere) | Recurring server cost plus operations; user ruled out cloud hosting in this stage |
| D. TLS self-signed on host | Needs cert generation (no Node built-in) and a browser warning for the web client; Android needs pinning | Medium to high | Free |

Chosen: **A**. It meets the "no extra programs" goal, costs nothing, and keeps secrets off third parties. Because the payload is encrypted independently of TLS, the same channel can later run through B (user's own VPN) or C without redesign. Design points that follow from the code read: `crypto.subtle` is unavailable on a plain-HTTP page, so use pure-JS `tweetnacl`; browsers block https→http mixed content, so the host serves the built `www/` at `/app` for the web client; Android uses CapacitorHttp (already enabled) with a cleartext network config, and the client uses long-poll instead of SSE/EventSource (flagged as unverified under CapacitorHttp in `.agents/tasks/lan-relay-desktop-to-mobile.md`). `src/main/api.ts` is not extended: it has no TLS, serves the token on `/`, and uses CORS `*` and one all-powerful token, so the remote channel is a separate module `src/main/remote.ts`.

## Open decisions for the user (not decided silently)

1. **Pairing/auth method.** Default implemented: one-time pairing code (128-bit secret, 120 s expiry, single use, 5 tries) shown in the app, pasted on the client; the client then holds its own key pair and the host keeps a revocable device list. Alternatives: QR scan (needs a QR library and a camera plugin on Android, left out), short PIN (weaker, needs PAKE), account login (needs a server).
2. **Hosted relay.** Not built. Needed only for use outside the home network without the user's own VPN. Decide whether to run one (cost, operations, privacy statement). The protocol is relay-ready because it is end-to-end encrypted.
3. **Remote trade commands vs the demo-only gate.** Default: remote clients are read-only. The host exposes only `hello, quotes, symbols, status, positions, deals, poll`; any other method (including trade) is refused before reaching any hook, and a test asserts it. If the user later wants remote trading, it must call `runTrade()` in `src/main/trade-run.ts` on the host with the host's own `TradeDeps` (so the master switch, accepted terms and demo/live check apply there) behind a separate host-side switch that defaults off.
4. Smaller points: web build served by the host requires adding `www/` to the desktop package (a release-config change, not done); Android pairing storage and `allowBackup`; whether to enable cleartext globally on Android or restrict to a fixed host name; QR pairing.

## Ordered items

- [ ] 1. **FEAT-001 Broker login (stage 1).** Pure module `src/main/mt5-login.ts` (validation, temporary login ini, `/config` swap, cleanup scheduler), IPC `mt5-login` in `src/main/ipc.ts` and `main.ts`, preload method, `src/ui/accounts/LoginForm.svelte` mounted in `AccountsPanel.svelte` and linked from the Connect mt5 card. Password lives only in a `0600` ini `config/pricetracker-<id>-login.ini`, deleted when the bridge reports the requested login, on 90 s timeout, on spawn error, at quit and at startup sweep. Refuse when the account's terminal is already running. Windows path verified/fixed by win32 fixtures (terminal64.exe direct, quoting of `/config:` paths with spaces). Ini keeps `AllowLiveTrading=0`; `trade-run.ts` untouched.
      Files: `src/main/mt5-login.ts`, `src/main/ipc.ts`, `src/main/main.ts`, `src/main/preload.ts`, `src/ui/accounts/LoginForm.svelte`, `src/ui/accounts/AccountsPanel.svelte`, `src/ui/connect/Connect.svelte`, `tests/unit/mt5-login.test.js`, `tests/unit/mt5.test.js`, `tests/unit/mt5-auto.test.js`
      Verify: `npm test` (282 + new pass), `npm run typecheck`, `npm run build:renderer`, `npm run build:www`. Optional manual run with `/Applications/MetaTrader 5.app` only with a demo login and no MT5 running; otherwise record "not run".
      Commit locally.

- [ ] 2. **FEAT-002 Remote host (stage 2, host side).** Needs nothing from item 1. `npm install tweetnacl`; `src/core/remote-proto.ts` (pairing code, sealed envelopes, replay/rate limits, read-method allow-list; add to `NODE_ONLY` in `scripts/build-core.mjs`), `src/main/remote-store.ts` (keys via Electron `safeStorage`, devices in `userData/remote.json`), `src/main/remote.ts` (off-by-default server: `/remote/v1/pair`, `/rpc`, `/poll` long-poll, `/app/*` static `www/`), IPC and a Settings card (enable, create pairing code, device list, revoke). `api.ts` unchanged.
      Files: `package.json` (dependency only), `scripts/build-core.mjs`, `src/core/remote-proto.ts`, `src/main/remote-store.ts`, `src/main/remote.ts`, `src/main/main.ts`, `src/main/ipc.ts`, `src/main/preload.ts`, `src/main/types.ts`, `src/ui/settings/Settings.svelte`, `tests/unit/remote-proto.test.js`, `tests/unit/remote.test.js`, `tests/unit/remote-store.test.js`
      Verify: `npm test`, `npm run typecheck`, `npm run build:renderer`, `npm run build:www`; local e2e inside the tests: a client built from the same proto module pairs with the real server on a random port (fake hooks, synthetic ticks) and receives ≥3 quote events; forbidden methods never reach hooks.
      Commit locally.

- [ ] 3. **FEAT-003 Web/Android client (stage 2, client side).** Depends on item 2. `src/platform/remote-client.ts`, `window.vcg` remote methods and `capabilities.remote` in `src/platform/bridge.ts`, new `host` source in `src/state.ts`, `src/app/app-data.ts`, setup/connect/settings UI, `HAS_REMOTE` flag (`src/platform/flags.ts`, `vite.config.mjs`), Android `network_security_config.xml` plus manifest and backup exclusion. Charts are built from ticks (no new history endpoint this pass).
      Files: `src/platform/remote-client.ts`, `src/platform/bridge.ts`, `src/platform/flags.ts`, `vite.config.mjs`, `src/state.ts`, `src/app/app-data.ts`, `src/ui/connect/*`, `src/ui/setup/*`, `src/ui/settings/Settings.svelte`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/res/xml/network_security_config.xml`, `tests/unit/remote-client.test.js`
      Verify: `npm test`, `npm run typecheck`, `npm run build:renderer`, `npm run build:www`, `npm run android:sync`; local e2e: real host with synthetic quotes, web build opened at `http://127.0.0.1:<port>/app`, pair, watchlist shows moving quotes (screenshot saved here). Gradle build only if an Android SDK exists.
      Commit locally.

- [ ] 4. **Convergence loop (max 2).** Fixer runs cross-FEAT integration (full build + tests) then fixes review findings; independent reviewer focuses on credential handling (password only in temp ini, never in logs/settings/IPC pushes/URLs), remote-channel security (pairing, replay, key storage, rate limits, no read-method leaks such as logs/screenshots/settings), and the demo-only gate (no remote or login path reaches `mt5.trade` except via `runTrade`; login ini has `AllowLiveTrading=0`). Verdict file: `/Users/anuwat.t/_private/trader-tacking/.agents/tasks/broker-login-remote/verdict.json`.

- [ ] 5. **Final report step (existing).** Lists what was done, what was verified (and what was not: no demo credentials → manual MT5 login run, Android build without SDK), remaining risks and open decisions, and the not-done release items below.

## Not done in this pass (list only)

- macOS: Developer ID signing, hardened runtime entitlements, notarization and stapling for the new network listener; Windows: code signing and SmartScreen reputation; CI release workflow unchanged.
- Packaging: add `www/` to the desktop package (`build:mac` ignore regex excludes `www`; electron-builder `files`) and run `build:www` before packaging, so the host can serve `/app` in release builds.
- EULA/legal review for any MT5 download or redistribution; hosted relay; QR pairing; remote trading; chart history endpoint for remote clients; existing `api.ts` LAN weaknesses (token embedded in `/`, CORS `*`, no TLS) are left as documented in `.agents/tasks/lan-relay-desktop-to-mobile.md`.

## Digest

Verified: build `npm run build:core && npm run build:renderer && npm run build:www`; tests `npm test` (282 pass today), `npm run typecheck` clean (tsc ×2 + svelte-check 0/0). Unit tests load `../../gen/main/*.js` (pretest = `build:core`).

| File | Block to change | Covering test |
|---|---|---|
| `src/main/mt5.ts` | `planLaunch({expertsDir,platform,appBundles,symbol,period,wineCandidates,account})` ~l.443 (export the darwin `win()` path helper if reused); `findWine` | `tests/unit/mt5.test.js` |
| `src/main/mt5-accounts.ts` | `accountIni(a,{symbol,period})` ~l.114, `accountFiles(dataDir,a)`, `presetBytes` (reuse; secret-free, keep unchanged) | `tests/unit/mt5-accounts.test.js` |
| `src/main/mt5-auto.ts` | `startCmd(plan,platform,{withEA,min})` (win32 verbatim `cmd /c start` quoting; check `/config:` quoting only) | `tests/unit/mt5-auto.test.js` |
| `src/main/main.ts` | `handle('mt5-launch')` l.487, `writeStartFiles` l.467, `readyPlan`/`launchAccount` l.~645-665, `mt5AutoCheck`, `before-quit` l.1007, settings defaults l.93, quote path l.~139 (`api.broadcast('quote')`), `apiHooks` l.236 | new `mt5-login.test.js`, `remote.test.js` |
| `src/main/ipc.ts` | `InvokeMap` (add `mt5-login`, `remote-*`), `StepsResult` import | typecheck |
| `src/main/preload.ts` | `api` object (add `mt5Login`, `remote*`) | typecheck |
| `src/main/trade-run.ts` | `runTrade` (unchanged; reference only) | `tests/unit/mt5-trade-bridge.test.js` |
| `src/main/api.ts` | unchanged | `tests/unit/api.test.js` |
| `src/ui/accounts/AccountsPanel.svelte`, `src/ui/connect/Connect.svelte` (`MT5_STEPS`, `cn-safe` text), `src/ui/settings/Settings.svelte` | mount form / update text / remote card | `svelte-check`, `npm run build:renderer` |
| `src/platform/bridge.ts` | `window.vcg = {...}` ~l.218 (`capabilities`, `on('quotes')`) | remote-client test, `npm run build:www` |
| `src/platform/flags.ts`, `vite.config.mjs` (`define` l.24) | add `HAS_REMOTE` like `__VCG__` | `npm run build:renderer`/`build:www` |
| `src/state.ts` l.88, `src/app/app-data.ts` | source default, source switch, `tickToCandle` ~l.130 | existing tests, web e2e |
| `scripts/build-core.mjs` | `NODE_ONLY` list: add `remote-proto` | `npm test` |
| `android/app/src/main/AndroidManifest.xml` | `<application>` attrs (`allowBackup`, `networkSecurityConfig`) | `npm run android:sync` |
| New: `src/main/mt5-login.ts`, `src/main/remote.ts`, `src/main/remote-store.ts`, `src/core/remote-proto.ts`, `src/platform/remote-client.ts`, `LoginForm.svelte`, `network_security_config.xml` | see FEAT files | `tests/unit/mt5-login.test.js`, `remote-proto.test.js`, `remote.test.js`, `remote-store.test.js`, `remote-client.test.js` |

Not read in full (coder opens when editing): `src/platform/bridge.ts`, `src/app/app-data.ts`, `Settings.svelte`, `AccountsPanel.svelte`, `src/main/main.ts` outside the cited ranges.
