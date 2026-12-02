# Final report: feat/broker-login-remote

## Branch state (checked with `git -C .worktrees/broker-login-remote`)
- Branch `feat/broker-login-remote`, 5 commits on base `a3763b8` (same as local `main`, so `main` is untouched and nothing is merged).
- No remote branch of that name exists and the branch has no upstream, so nothing is pushed.
- Commits: `5f1f180` feat(mt5) login form, `3b5772b` feat(remote) host, `72fd672` feat(remote) web/Android client, `6e6450a` and `223a8ef` review fixes.
- Working tree is not clean: `android/app/capacitor.build.gradle` and `android/capacitor.settings.gradle` are modified. `npm run android:sync` regenerates them and drops `capacitor-app`, because `@capacitor/app` is missing in the worktree's `node_modules`. They are generated files and were left uncommitted on purpose. Run `git checkout` on those two files before merging, or ignore them.
- No signing, notarization or CI release config was touched.

## What was done
1. **In-app broker login (desktop only).** A form (server, login, password) sends IPC `mt5-login`. The host starts the account's MT5 with a temporary `/config` ini (`Login`, `Password`, `Server`, `KeepPrivate`, plus the usual secret-free startup block with `AllowLiveTrading=0` and `AllowDllImport=0`). The ini has mode 0600. It is deleted when the EA reports the requested login, after 5 minutes, on spawn error, at quit, and by a sweep at app start. A running terminal is refused, never closed. A compile-time flag `HAS_BROKER_LOGIN` keeps the code out of the web and Android bundles. Also fixed: the win32 start command now quotes paths containing `& ( ) ^`.
2. **Encrypted read-only remote channel (host).** It is off by default and binds 0.0.0.0 only while enabled. It uses tweetnacl box encryption, one-time pairing (128-bit secret, TTL, 5 tries), a replay guard, a per-IP rate limiter, and a device store whose host secret key is encrypted with safeStorage. Only 7 read methods are reachable. `api.ts` is unchanged and no trade or command method is exposed. It adds a Settings card.
3. **Web and Android client.** It covers pairing, a sealed long-poll loop with backoff, and a revoked state. The bridge has a new source `host`, with a pairing card in Connect and Setup and a source pill. Android has a cleartext network security config and `allowBackup=false`.
4. **Review fixes.** The `mt5.ts` whole-file reformat was reverted (2 added lines remain), the ini TTL was raised to 5 minutes, the client key-storage limit is documented, and Settings now shows a pairing-cancelled message. Clock skew is reported on stale requests.

## Verified
- Last run on the final commit `223a8ef`, from the worktree: `build:core`, `npm test` (339 pass, 0 fail), `typecheck`, `build:renderer`, `build:www`, `android:sync`. All exited 0.
- Test count history: 282 baseline, then 295, 332 and 339 as the features landed.
- `www` contains no `mt5Login`, `mt5-login` or `LoginForm`. The desktop bundle has no remote-client code. Only inert Connect card markup remains.
- Local end-to-end run: the synthetic host `tools/remote-e2e-host.js` served `www` at `/app/`. In Chromium, a pasted pairing code paired, quotes moved and a chart bar formed (screenshot `feat-003-web-host-quotes.png`, not in git). The unit e2e also received 3 quote events through the real host module.

## Not verified
- **Manual MT5 demo login.** No demo credentials were available, so no real MT5 launch or login ran. Unconfirmed: whether MT5 under Wine accepts a server name without a port, and behavior on a real Windows machine (win32 fixtures only).
- **Android Gradle build.** `gradlew assembleDebug` was not attempted and the SDK was not checked. `android:sync` ran, but no real device, WebView or `CapacitorHttp` path was exercised.
- `npm run test:ui` was not run.
- Not run: a real Electron session with safeStorage, the Settings card and Setup host path clicked in the UI, a real MT5 as remote host, a packaged build, and the https PWA mixed-content message in a browser.

## Remaining risks
- **Client key storage.** The device secret key is in plain `localStorage` on web and Android. A script on the host origin can read it. On Android only `allowBackup=false` protects it. This is documented in code. A later change could move it to Android Keystore or encrypted Preferences.
- **Pairing DoS from the LAN.** Anyone on the LAN can cancel a pending pairing code with 5 bad secrets. The user must create a new code. This is a nuisance, not a leak, and was accepted.
- **Live servers.** The login form accepts live servers, and only the UI text recommends demo. `AllowLiveTrading=0` and the `runTrade` gate still apply. A warning for server names that do not look like demo would help.
- **Plain HTTP.** The channel runs over plain HTTP on the LAN with sealed bodies. Cleartext is allowed app-wide on Android until it is narrowed to a fixed host.
- **Ini on disk.** After a wrong password the ini stays up to 5 minutes. A crash leaves it until the next start. The sweep misses accounts already removed from settings.
- **EA must already be installed.** `mt5-login` does not copy or compile the EA. Without it MT5 logs in but nothing attaches, and the ini only goes away on the timeout.
- **KeepPrivate=1.** MT5 itself remembers the password in its own encrypted store. The UI says the app does not keep it, not that MT5 forgets it.
- **Stale password text.** `Settings.svelte` (about line 303) and `setup/content.ts` (about line 110) still say the password is typed only in MT5.
- **Host-source chart.** There is no history endpoint. The chart starts empty and the first live tick seeds the bar.
- **Clock skew.** A client clock more than a few seconds behind the host gets `replay` after a host restart. A skew over 120 s gets `stale`, and stale also counts toward the IP block (kept by decision).
- **Package lock.** npm changed the root `license` line in `package-lock.json` from MIT to the `package.json` value. It is harmless.

## Open decisions
- **Pairing method.** Currently a pasted code. QR pairing is deferred.
- **Hosted relay.** The remote channel works only on the LAN or through a user-provided tunnel. No hosted relay exists, so use away from home needs a decision on whether to build one.
- **Remote trading behind the demo-only gate.** Remote is read-only. Allowing orders would need `runTrade` with host-side `TradeDeps`, and a decision on keeping it demo-only.
- **EULA and first-run download.** Whether the app downloads MT5 or Wine on first run, and the licence terms for that, are not decided.
- **Notarization, signing and packaging `www/` for release.** Not touched. How the web client reaches the host's `/app/` in a packaged release is open, as is the signing and notarization setup.
- **Relay hosting.** If a relay is built, where it runs and who pays and operates it are open.
- Smaller choices: keep or drop `KeepPrivate`, keep or restrict live-server login, and keep cleartext Android traffic or move to domain config.

## Review verdict
**APPROVED** (pass 2). The pass 1 blocker, the `mt5.ts` reformat, is fixed. The non-blocking findings are the plain `localStorage` device key, the LAN pairing cancel, and live servers accepted by the login form. No new concern was found in credential handling, the remote channel or the demo-only gate.
