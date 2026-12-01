# Chart on mobile when there is no EA / MT5 signal

Read-only investigation. Question (Thai): "on mobile, how do I use it without an EA or MT5 signal? — the chart".

## Summary

- **Mobile never uses the EA or MT5.** The EA bridge is TCP `127.0.0.1` on a Mac/Windows PC only. In the Android/web build `window.vcg.capabilities` is `{ vcg: native, api: false, csv: false, files: !native }` (`src/platform/bridge.ts:220`), so `mt5` is undefined. The MT5 source is hidden and disabled (`src/app/extras.ts:108-109`, `:113`), and the Setup card says "ใช้ได้เฉพาะแอปบนคอม (Mac/Windows)" (`src/ui/setup/Setup.svelte:64`).
- **Mobile chart data comes from two sources.**
  - **VCG WebTrader (default).** A hidden native WebView logs in to VCG and relays chart history over Socket.IO. The user must log in once with email and password.
  - **Demo (Binance public data).** No login. It works on mobile and in a plain browser.
- **With no data the chart is empty, not crashed.** Chart history is requested with a 12 s timeout. When nothing arrives, the chart stays blank under a loading message. A full-screen connect panel covers it in VCG mode (details below). The panel's only no-login way out is "เริ่มใช้ Demo".
- **Fallbacks that exist on mobile:**
  - Demo source (manual switch).
  - IndexedDB candle cache (last 3000 bars, restored while waiting for data).
  - "ออฟไลน์ · ข้อมูลจากแคช" pill.
- **Fallbacks that do not work on mobile:**
  - Reference-price feed: MT5 source only, and crypto only.
  - Cache prefetch for other symbols: MT5 source only.
- **Gaps (a chart that only works with VCG or Demo):**
  - There is no automatic fall-back to Demo or to cached candles when VCG is down.
  - There is no manual candle import.
  - Demo prices are not broker prices. XAUUSD is PAXG, and EURUSD and GBPUSD are the `*USDT` Binance pairs.

## Evidence

### 1. Where chart data comes from

| Source | Path | Citation |
|---|---|---|
| Request routing | `chartReq()` picks one of Demo, the reference feed, or `vcg.requestChart` | `src/app/app-data.ts:27` |
| Initial load | `loadChart()` clears candles, shows "กำลังโหลดกราฟ…", sends the request, then calls `ui.cache.restore()` | `src/app/app-data.ts:29-39` |
| Android VCG | `sendChartReq` evals `VCGI.CHART_REQ_JS` in the hidden VCG WebView. It returns early if `!V \|\| !state.connected`; the request is stored in `lastChartReq` and re-sent once the connection is up | `src/platform/bridge.ts:131-136`, `:158-160` |
| Android VCG transport | Native plugin `VcgWeb` (`android/.../VcgWebPlugin.java`); polling `tick()` every 3 s | `src/platform/bridge.ts:137-185`, `:263` |
| Live ticks | `onQuotes` → `tickToCandle` builds or updates the last bar from bid | `src/app/app-data.ts:130-143`, `:171` |
| Demo | Binance REST klines + WebSocket (`PAXGUSDT` for XAUUSD) | `src/app/extras.ts:28-90`, `setSource` at `:90` |
| Cache | IndexedDB `price-tracker`, key `source\|symbol\|tf`, saved after load (`pushChartData`), last 3000 bars | `src/app/extras.ts:122-165`, `src/app/app-data.ts:66-71` |
| Firebase | Not used for chart data. I found nothing in the chart path. | open: did not grep the whole repo for Firebase |

The default source is `HAS_VCG ? 'vcg' : 'mt5'` (`src/state.ts:88`). `HAS_VCG` is `true` only in web/Android builds (`vite.config.mjs:24`, `src/platform/flags.ts:5`). A saved `mt5` source on mobile is rewritten to `vcg` (`extras.ts:113`). In a plain browser (`native` false) VCG is disabled and the app falls to Demo (`extras.ts:24-26`).

### 2. What the user sees on mobile with no data

- **VCG source, not connected**
  - `renderConnect` shows the full-screen `#connect` overlay (`src/ui/connect/connect.ts:28-31`; CSS `style.css:422`, `inset:0; z-index:30`).
  - It appears after 2.5 s of boot or when the stage is `login` (`connect.ts:29`; first call forced by `setTimeout(renderConnect, 2600)` in `app-data.ts:226`).
  - It covers the chart until prices flow. Status text depends on state:
    - no internet: "ไม่มีอินเทอร์เน็ต…" (`connect.ts:40`)
    - login needed: "ยังไม่ได้เข้าสู่ระบบ" (`connect.ts:43`)
    - logged in but no prices: "login แล้ว กำลังรอราคา…", then "…ลองกดเชื่อมต่อใหม่" after 45 s (`connect.ts:44`)
  - Mobile actions include log in, retry, and the Demo shortcut.
- **First run:** the native login overlay opens automatically if the app has never connected (`bridge.ts:269-271`).
- **Chart loading text.** `loadChart` sets "ยังไม่ได้ข้อมูลกราฟ — ตรวจสอบว่า login แล้ว …" after 12 s (`app-data.ts:37`).
  - **Wrong text for mobile:** in non-VCG mode (e.g. after fallback to MT5) the text says "ตรวจสอบว่า MT5 เปิดอยู่และ EA เชื่อมต่อแล้ว". That text is wrong on mobile, but on mobile `source` is VCG or Demo, so it only appears if the source is somehow `mt5`/`demo` with a stalled load.
- **Chart error** (`chartError`): shown as "โหลดกราฟไม่สำเร็จ: … — กำลังลองใหม่" if no candles, else a warning toast (`app-data.ts:75-80`). The text says it retries; I found no retry timer for VCG in this function. Open: the retry may live in the VCG page script (`vcg-inject`, not read).
- **Crash:** no crash path found. `toCandle`/`valid` filter bad bars (`app-data.ts:49-55`) and `tickToCandle` ignores a null bid (`app-data.ts:132`).
- **Stale data:** if the connection drops after load, the chart keeps old candles and the header shows the last quote. The only signal is the `net` level (stale after `net.staleSec` = 45 s with no tick; `bridge.ts:228`) and the connect overlay does not return once `connected` was true.
  - Open: how `netState` surfaces "stale" in the UI (`src/ui/net.ts`, not read).
- **Cached chart.** `restore()` shows the cached bars immediately while `pendingHistory` and clears the loading text (`extras.ts:150-160`). So a mobile user with an earlier session sees the last cached chart under the connect overlay.
  - The offline pill ("ออฟไลน์ · ข้อมูลจากแคช …") shows only when `state !== 'online'` and `S.cachedAt > 0` (`src/app/offline-sync.ts:26-35`).
  - `connectivity()` input for VCG is `connStatus.connected !== false` (`offline-sync.ts:22`).

### 3. Existing fallbacks

| Fallback | Works on mobile? | Evidence |
|---|---|---|
| Demo (Binance) via source pill or the connect-panel button | Yes | `extras.ts:90-98`, `connect.ts:30`, `app-data.ts:216`, `src/ui/setup/source-pill.ts:50-55` |
| IndexedDB candle cache restore | Yes (per source, symbol, TF) | `extras.ts:122-165`; key includes `S.source`, so Demo and VCG caches are separate |
| Periodic cache prefetch (watchlist symbols) | **No**, `S.source === 'mt5'` only | `offline-sync.ts:60` |
| Reference price from Binance when MT5 is down | **No**: needs `S.source === 'mt5'` and crypto only; off by default | `ref-feed.ts:3-6`, `:142` (`want = enabled && S.source === 'mt5' …`) |
| Manual price / candle input | None found | no code path |
| Bar Replay and paper account | Yes, work from loaded candles, not live | README "ฝึกเทรด"; `S.replay` guards at `app-data.ts:41`, `:113`, `:131` |
| Auto switch VCG → Demo on failure | None | `setSource` runs only on user action or on start-up capability check (`extras.ts:24-26`) |

### 4. Related finding

- The README says the drawn-lines-to-MT5 objects are "ไม่ขึ้นในแอป MT5 มือถือ" (`README.md`). The user may mean the MT5 phone app. The EA cannot run in the MT5 phone app, so there is no mobile EA signal at all.
- Working tree has unresolved merge state (`UU package.json`, `UU scripts/build-core.mjs` in `git status`). This is unrelated to the chart but blocks building until resolved.

## Options for a usable mobile chart without EA/MT5 (trade-offs)

1. **Use Demo today (no code).** Zero cost; XAUUSD is PAXG, so prices differ from the broker; forex is only `*USDT` pairs; the data is fine for practice and pattern reading but not for live trading decisions.
2. **Make cached candles the default when VCG is down (small).**
   - Do not cover the chart with the full-screen connect panel when `S.cachedAt > 0` or candles exist. Show the existing offline pill plus a "Demo" button instead.
   - Pros: reuses `CACHE.restore`, `offline-sync` pill, `connectView` model.
   - Cons: only symbols and timeframes viewed before are cached; the cache is per source.
3. **Auto-fallback VCG → Demo after N seconds (small-medium).**
   - Reuse the `loadTimeout` (`app-data.ts:36`). Badge the chart like `ref-feed` does ("ไม่ใช่ราคาโบรกเกอร์").
   - Cons: silently showing non-broker prices is risky; it needs a clear badge and an opt-in like `refWhenClosed`. Behaviour change, so needs user sign-off.
4. **Extend the reference feed to the VCG source on mobile (medium).** Today it is MT5-only (`ref-feed.ts:142`). Crypto only; gold and forex have no free source with clear terms (`ref-feed.ts:6-8`), so it would not cover XAUUSD.
5. **Prefetch cache for VCG on mobile (small).** Drop the `S.source === 'mt5'` condition at `offline-sync.ts:60` so the watchlist is cached for offline viewing. Needs VCG chart requests on slot `sync` to work; the `onChart` router already handles `slot === 'sync'` (`app-data.ts:110`). Open: not tested on Android.
6. **Remote relay: PC → phone (large).** PC app has a Local API and SSE on `127.0.0.1:8787` (README); a LAN/relay mode would let the phone read MT5 data from the desktop app. `lan` exists as a setting field (`bridge.ts:42`) but the Android bridge sets `api.enabled: false` and has no client. Needs auth, network design and a security review.
7. **Manual CSV/JSON candle import (medium).** Offline study on any symbol. No source exists; needs a parser and a new source id.

Recommended order: 2, then 5 (both low-risk), then 3 with an explicit badge if the user wants an automatic chart. Option 1 is the immediate answer for the user.

## Open items

- Whether the VCG chart request retries after `chartError` (`vcg-inject` not read).
- How `src/ui/net.ts` shows the stale state in the mobile UI.
- Behaviour on a real device was not tested; this is static code reading only.
- Firebase: not seen in the chart pipeline; no repo-wide check was done.
