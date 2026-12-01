# Mobile app: "login with web" and Google login do not work — investigation

Refs read: `origin/feat/v3-fixes` (774bc43), `origin/feat/price-tracker-app` / v3.0.0 (ac79d88), pre-v3 `c678cea` (v2.16.3). Nothing was checked out or modified.

## Summary

- **The app has no login of its own.** It has no Firebase Auth, no OAuth client and no backend. "เข้าสู่ระบบ VCG" (the "login with web" button) opens the third-party site **VCG WebTrader (`https://vcgmarkets.com/webtrader`)** inside a second native Android WebView, `VcgWebPlugin`. The user signs in to VCG there. The app then reads prices from that page's sockets.
- **The mobile build is Android only.** The repo has no `ios/` project. "Mobile" can mean either the Capacitor APK or the PWA/web build (`www/`, GitHub Pages) opened in a phone browser.
- **Google login fails by design, and the code already knows it.** Google refuses OAuth inside embedded WebViews (`disallowed_useragent`, the "This browser or app may not be secure" page). The plugin spoofs a desktop Chrome user agent and suppresses `X-Requested-With`, but it does not try to get around the block. When it detects the block page it closes the popup and shows a Thai dialog telling the user to log in to VCG with e-mail + password. The connect screen also says "ปุ่ม Google ใช้ในแอปไม่ได้ ใช้อีเมลแทน". This has been the behaviour since v2.6.4 (commit 5a87b2e).
- **The detection has a gap.** The block check only runs in the *popup* WebView. If VCG's Google button does a full-page redirect instead of a popup, the user lands on Google's error page inside the overlay and gets no explanation.
- **"Login with web" fails completely if the user ran the web/PWA build.** That build compiles the VCG login button in, but it has no native plugin. Tapping it only shows the toast "โหมดเว็บต่อ VCG ไม่ได้ — ใช้ข้อมูล Demo".
- **The v3 migration and merge did not change this flow.** `android/` and `capacitor.config.json` are byte-identical between c678cea, ac79d88 and 774bc43. `bridge.js` was ported to `src/platform/bridge.ts` with the same logic. The build still ships `capacitor.js` and still removes the CSP for the web/Android target.
- **Most of the brief's failure list does not apply.** The app owns no OAuth client, so SHA-1/SHA-256 fingerprints, Android/iOS client IDs, authorized domains, redirect URIs, deep-link schemes and the native Google Sign-In plugin are all irrelevant. VCG's Google OAuth client belongs to VCG, and only VCG can change it.

## 1. Where login lives, and which provider

| Piece | Location (origin/feat/v3-fixes) | What it does |
|---|---|---|
| Native WebView host | `android/app/src/main/java/io/guitardev/pricetracker/VcgWebPlugin.java` (whole file, `@CapacitorPlugin(name="VcgWeb")` l.43) | A second WebView plus a full-screen overlay with a "กลับไปที่แอป" bar (l.162-231). `start/show/hide/navigate/eval/getUrl/clearData` (l.239-320) |
| Plugin registration | `android/.../MainActivity.java` `registerPlugin(VcgWebPlugin.class)` | |
| JS driver | `src/platform/bridge.ts` l.116-180 `tick()`, l.242-246 `showTrader`, l.266-285 plugin start | Polls the URL and page every 3 s, detects the login form (`VCGI.LOGIN_STATE_JS`), shows the overlay when login is needed, hides it once the feed is connected (l.162) |
| Target URL | `src/vcg-inject.ts` l.5 `WEBTRADER_URL = 'https://vcgmarkets.com/webtrader'` | Third-party site, third-party auth |
| Buttons | `src/app/mobile.ts` l.170/197 (side menu "เข้าสู่ระบบ VCG" → `vcg.showTrader()`); `src/ui/connect/Connect.svelte` l.48/51 (`act('login')`) | |
| Build flag | `src/platform/flags.ts` `HAS_VCG = __VCG__`; `vite.config.mjs` l.24 `__VCG__: web` | VCG is compiled into the web/Android build only. The desktop build swaps in `bridge-desktop.ts` |
| Desktop | Electron hidden window (`src/main/*`). Same idea, separate code | Not part of the mobile problem |

The provider is VCG's own web login (e-mail + password, plus "Sign in with Google" on VCG's page). No auth code in this repo calls Firebase, `signInWithPopup` or `signInWithRedirect`. `android/app/build.gradle` l.62-67 only applies google-services when `google-services.json` exists, and that hook is for push notifications.

## 2. How the mobile build opens the login and comes back

- **In-app WebView, not the system browser.** `VcgWebPlugin.create()` adds the WebView to `android.R.id.content` as an overlay (l.229-230).
  - `configure()` l.84-102 sets a desktop Chrome UA (l.46/89), enables `setSupportMultipleWindows` and `JavaScriptCanOpenWindowsAutomatically` for sign-in popups (l.93-94), empties the `X-Requested-With` allow-list (l.97-99) and accepts third-party cookies (l.100-101).
  - Popups such as "Sign in with Google" get a child WebView via `onCreateWindow` (l.104-123).
- **Return to the app is by polling, not a callback.** The app needs no deep link, custom scheme or app link. `bridge.ts tick()` sees the feed connect and calls `v.hide()` (l.160-162). The user can also press "กลับไปที่แอป" or Back (`handleBack` l.323-327).
  - `AndroidManifest.xml` has only the MAIN/LAUNCHER intent filter, and that is correct for this design.
  - `capacitor.config.json` has no server/scheme overrides (default `https://localhost`) and `allowMixedContent: false`.
- **The only system-browser path is the "เปิดหน้า VCG ใน Chrome" button** in the Google-block dialog (`VcgWebPlugin.java` l.146-149), which fires `ACTION_VIEW https://vcgmarkets.com/webtrader`. The Chrome session it creates is not shared with the app's WebView cookies. It exists only so the user can set a VCG password ("ลืมรหัสผ่าน") and then log in inside the app with e-mail + password.

## 3. Failure reasons

| # | Reason | Evidence | Status |
|---|---|---|---|
| R1 | **Google blocks OAuth in embedded WebViews** (`disallowed_useragent` / "เบราว์เซอร์หรือแอปนี้อาจไม่ปลอดภัย"). The UA spoof does not help: Google detects WebViews by other signals | `VcgWebPlugin.java` l.129-153 (`checkGoogleBlock`), comment l.129-130 "We don't try to get around that"; `bridge.ts` l.274; `Connect.svelte` l.43 | **Confirmed from code** as known, intended behaviour. This is almost certainly the "login google ไม่ได้" report. It cannot be fixed inside a WebView |
| R2 | **Block detection only covers popups.** `checkGoogleBlock` is wired into the popup's `WebViewClient` (l.111-116) but not the main WebView's client (l.168-189). If VCG redirects to Google in the main frame, the user sees Google's raw error page with no dialog. The `/rejected`, `disallowed_useragent` and `signin/oauth/error` patterns (l.134) may also miss newer Google error URLs | Code | Gap **confirmed from code**. Whether VCG uses a popup or a redirect **needs the device Log tab** (the main frame logs `เปิดหน้า <url>`, `bridge.ts` l.270; popups are not logged) |
| R3 | **User is on the web/PWA build, not the APK.** `HAS_VCG` is true for `--mode web`, so the login button renders. `native` is false, so `V` stays null and `showTrader` only toasts "โหมดเว็บต่อ VCG ไม่ได้ — ใช้ข้อมูล Demo" | `vite.config.mjs` l.24; `bridge.ts` l.47 (`native`), l.242-246, l.282-285; `mobile.ts` l.170; `Connect.svelte` l.27-30 shows the "เวอร์ชันเว็บใช้ข้อมูล Demo" card instead | Behaviour **confirmed from code**. Whether this is the user's case **needs the user to say how they installed it** (APK, or a website / "Add to Home Screen") |
| R4 | **Native plugin missing or broken in the APK.** If `getPlugin` throws, or `window.Capacitor` is absent, tapping login toasts "ส่วนเชื่อมต่อ Android ไม่ทำงาน — ส่งภาพแท็บ Log ให้ผู้พัฒนา" | `bridge.ts` l.254-265, l.281, l.244-245 | Possible, not seen. `capacitor.js` is still copied and injected (`vite/app-plugin.mjs` l.36, l.63). **Needs the Log tab** ("เริ่มโปรแกรม (Android) … plugins: …" line, l.279) |
| R5 | **Overlay opens but is not visible.** `show()` reports `visible`, `w` and `h` | `VcgWebPlugin.java` l.276-298; `bridge.ts` l.119-126 logs `overlay visible=false` as error | Unlikely, since this code is unchanged since v2.x. **Needs the Log tab** |
| R6 | **E-mail login succeeds but the app never "returns".** Return depends on the feed connecting (`CONNECTED_JS`). If VCG changed its page or sockets, the overlay stays up and the stage stays `login`/`connecting` | `bridge.ts` l.141-162, l.176-177 | **Needs device logs** (stage lines `สถานะหน้า VCG: …`, l.154) |
| R7 | **User closed the overlay; auto re-open is suppressed for 60 s** | `bridge.ts` l.173 | The manual button still forces it open (l.243), so this alone does not explain "can't log in" |
| R8 | CSP blocking the auth domain | `vite/app-plugin.mjs` l.24 removes the CSP for web/Android; VCG loads in a separate native WebView that the app CSP does not cover | **Ruled out (code)** |
| R9 | `signInWithPopup`/`signInWithRedirect` unsupported in Capacitor | Not used anywhere | **Not applicable** |
| R10 | Missing native Google Sign-In plugin, SHA-1/SHA-256, Android/iOS OAuth client IDs, authorized domains, redirect URIs (`capacitor://localhost`, `http://localhost`) | The app has no OAuth client; Google OAuth belongs to VCG's site | **Not applicable**. The user has no Firebase or Google Cloud console settings to check for this app |
| R11 | Missing deep-link scheme | The return path is polling (§2) | **Not applicable** |
| R12 | Electron-only code paths | Desktop uses `bridge-desktop.ts` (alias, `vite.config.mjs` l.25). The Android path is the self-contained `bridge.ts` | **Ruled out (code)** |
| R13 | iOS | No `ios/` folder and no iOS job in `.github/workflows/build.yml` | If the user is on an iPhone, only the PWA exists, and R3 applies |

## 4. Did v3 or the framework migration change the flow?

No functional change:
- `git diff --stat c678cea origin/feat/v3-fixes -- android capacitor.config.json` is empty, so `VcgWebPlugin.java`, the manifest and `MainActivity` are identical.
- `git diff --stat ac79d88 origin/feat/v3-fixes` on all flow files (android, platform, vcg-inject, mobile, connect, vite, index.html) is empty. v3.0.0 and v3-fixes behave the same.
- The JS was ported from `bridge.js` to `src/platform/bridge.ts`, keeping the same `showOverlay`, `showTrader`, `googleBlocked`, `getPlugin` fallback and first-run auto-show. `mobile.js` became `src/app/mobile.ts`, with the login button now behind `HAS_VCG`. `WEBTRADER_URL` is unchanged.
- The build moved from `scripts/build-www.js` (file copy) to Vite plus `vite/app-plugin.mjs`. That plugin still injects and copies `capacitor.js` and `version.js` and still strips the CSP. Vite's module entry is deferred, so it runs after the classic `capacitor.js` tag.

The Google limitation dates from v2.6.3/2.6.4 (14fe3d8, 5a87b2e). It is not a regression.

## 5. Recommendations

Three of these options can work; three can't:

- **A. Keep e-mail + password and make the limitation unmissable (recommended).**
  1. Run `checkGoogleBlock` in the main WebView's `onPageStarted`/`onPageFinished` too.
  2. Broaden the match to any `accounts.google.com` error or rejection page.
  3. Optionally inject CSS/JS that hides or marks VCG's "Sign in with Google" button inside the overlay and shows a banner: "ใช้อีเมล + รหัสผ่าน; ถ้าสมัครด้วย Google ให้ตั้งรหัสผ่านผ่าน 'ลืมรหัสผ่าน' ใน Chrome".
  - Trade-off: Google sign-in still won't work, but users stop hitting a dead end. The change is small and limited to `VcgWebPlugin.java` and `vcg-inject.ts`. A hidden button may break if VCG changes its markup.
- **B. Make the web/PWA build honest.** When `!native`, hide or replace the "เข้าสู่ระบบ VCG" side-menu entry (`mobile.ts` l.170) with "VCG ใช้ได้ในแอป Android", plus an APK download link, instead of a button that only toasts an error. Trade-off: trivial change. It changes what users see in the web build.
- **C. Chrome Custom Tab / system browser for the VCG login.** Google allows it, but cookies and the session stay in Chrome and never reach the app's WebView. The app would also need VCG to hand a token back through a deep link, and VCG offers no such API. **Not viable.**
- **D. Native Google Sign-In (Credential Manager / Capacitor Google Auth plugin).** That would produce a Google token for *our* OAuth client, which VCG's site would not accept. **Not viable.**
- **E. Further UA or header spoofing to slip past Google.** Against Google policy and unreliable. The code explicitly declines to do it. **Not recommended.**
- **F. Long term:** if VCG offers an official API or OAuth flow for third-party apps, use it with AppAuth and a Custom Tab plus an app link. That requires VCG.

## What the user needs to provide or check

1. **Platform and install:** Android APK (which version: 3.0.0 or a v3-fixes build, shown in Settings/About), or the website / PWA (including iPhone)?
2. **What exactly happens** when tapping "เข้าสู่ระบบ VCG": nothing, a toast (what text?), the VCG page opens, or the Google page shows an error. Does the "Google ไม่อนุญาตให้ login ในแอป" dialog appear?
3. **The in-app Log tab** (เพิ่มเติม → Log): a screenshot of lines tagged `app`, `auth` and `webtrader`. These cover the "เริ่มโปรแกรม (Android) … plugins:" line, "สถานะหน้า VCG: …", "เปิดหน้า <url>", "overlay visible=…" and "Google บล็อก…". This is usually enough, without adb.
4. If deeper logs are needed: `adb logcat | grep -i -E "chromium|Capacitor|VcgWeb|pricetracker"` while reproducing. The main app WebView can be inspected at `chrome://inspect`. The VCG WebView is only inspectable if `WebView.setWebContentsDebuggingEnabled(true)` is set, and that is not in the code today.
5. **Does the user's VCG account have a password?** If they signed up with Google, they need to open vcgmarkets.com in Chrome, use "ลืมรหัสผ่าน" with the same e-mail to set one, then log in in the app with e-mail + password.
6. **No Firebase or Google Cloud console checks apply.** The app has no OAuth client of its own.
