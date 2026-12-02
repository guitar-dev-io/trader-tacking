# Broker login form and encrypted read-only remote channel (feat/broker-login-remote), pass 2

The branch adds an in-app broker login that uses a temporary `/config` ini, an off-by-default encrypted read-only host channel, and a web/Android client for that channel. The blocking item from pass 1, the whole-file reformat of `src/main/mt5.ts`, is fixed: the file now differs from the base by 2 added lines, the `toWinePath` export and its doc comment. The ini TTL is 5 minutes (`LOGIN_INI_TTL_MS = 300000`). The client key-storage limit is documented in `src/platform/remote-client.ts`. No new blocking concern was found in credential handling, the remote channel or the demo-only gate.

Watch for: (1) the web/Android device secret key is in plain `localStorage`, a documented limit (confirmed); (2) a LAN host can cancel a pending pairing code by sending 5 bad secrets (confirmed, accepted by the user); (3) the login form accepts live servers, but the trade path still enforces the live switch (confirmed, informational).

**Verdict**: APPROVED

## High-level view

Credentials: the password exists only in `pricetracker-<id>-login.ini` in the account's `config` folder. The file is written with mode 0600 after any old copy is removed. It is deleted when the EA reports the requested login, after 5 minutes, on spawn error, at quit, and by a sweep at app start. Logs carry the nickname, server, login number and ini path. Error text is passed through `redact`, and the IPC reply holds only step text.

Remote channel: it binds 0.0.0.0 only while `settings.remote.enabled` is true, and refuses to start without a safeStorage key store (Linux `basic_text` counts as unavailable). Pairing uses a 128-bit one-time secret with a TTL and 5 tries. Each request is sealed and carries a counter and a timestamp. The counter floor is the host start time, so recorded requests cannot be replayed after a restart. Only the 7 `READ_METHODS` are reachable, and every other name is answered `forbidden` before a hook runs.

Demo-only gate: neither login nor remote touches the MT5 trade path. The ini is built from the account's regular secret-free ini, which keeps `AllowLiveTrading=0` and `AllowDllImport=0`. The remote hooks are quotes, symbols, status, positions and deals. `runTrade` stays the only trade entry.

<details>
<summary>Issues (3)</summary>

1. **Client device key in plain `localStorage`** (confirmed, non-blocking) — on web any script on the host origin can read it, and on Android only `allowBackup=false` protects it. The limit is documented in code. Move to Android Keystore or encrypted Preferences later.
2. **Pairing code can be cancelled from the LAN** (confirmed, non-blocking, accepted) — 5 bad secrets lock the pending code. The user must create a new code. The Settings card now shows the cancellation. This is a nuisance, not a leak.
3. **Live servers accepted by the login form** (confirmed, informational) — only the UI text recommends demo. The ini keeps `AllowLiveTrading=0` and orders go through `runTrade`, so the live gate still applies. Consider a warning when the server name does not look like a demo.

</details>

<details>
<summary>Details</summary>

## Login ini lifecycle

A password typed in the form reaches the host through `mt5-login`. It is validated (digits-only login, server character set, 1-64 characters, no CR/LF/NUL) and written once to the ini. The remaining exposure is the time the file sits on disk, up to 5 minutes if the EA never reports the requested login, for example after a wrong password. A crash leaves the file until the next start sweep. The sweep covers only account data dirs known from settings, so a removed account's leftover ini would not be found (possible, low impact).

## Remote channel exposure

The channel is plain HTTP on the LAN with sealed bodies, so the host only leaks what the sealed replies carry. `/app/*` serves the built web client without authentication, with realpath containment and a dotfile block. Failed authentication and wrong pairing secrets count toward a per-IP block (5 in a minute, 5 minutes). The stale-timestamp case also counts, which was kept by decision. The host secret key is stored only through safeStorage, and `remote.json` is written with mode 0600 and kept outside `settings.json`.

## Demo-only gate

Search of the diff shows no call from login or remote code to the trade functions. Remote hooks reuse `apiHooks` read members. Remote trading is documented as an open decision that would need `runTrade` with host-side `TradeDeps`.

</details>

<details>
<summary>File map</summary>

Full diff: `git diff a3763b8...HEAD`. Login: `src/main/mt5-login.ts`, `main.ts`, `mt5-auto.ts`, `LoginForm.svelte`. Remote host: `src/main/remote.ts`, `remote-store.ts`, `src/core/remote-proto.ts`. Client: `src/core/remote-client-core.ts`, `src/platform/remote-client.ts`, `bridge.ts`, Android config. Tests: `tests/unit/*`.

</details>
