# Drawings app → MT5, phase 1 (branch feat/drawings-to-mt5)

## ⚠ Decision for the user: the drawings will NOT show on MT5 mobile

The user's reason for this feature was "some people look at it on mobile". Chart objects, including ones an EA creates, exist only in the desktop terminal that holds the chart. They do not reach the MT5 phone app. The desktop part is finished, but it does not give the user mobile viewing.

Evidence:
- A broker help page lists what syncs between devices: balance, positions, orders, history. It lists what does not: chart settings, **trend lines, drawings, Fibonacci**, custom indicators and **Expert Advisors**. Its example: a trend line drawn on a tablet does not appear on the desktop. [Valutrades: Important Considerations for Using MT4/MT5 on Multiple Devices](https://valutrades.zendesk.com/hc/en-gb/articles/7532117885839-Important-Considerations-for-Using-the-MT4-MT5-Platform-on-Multiple-Devices)
- The mobile app has its own on-device analysis objects (its own tools). [MetaTrader 5 mobile help](https://www.metatrader5.com/en/terminal/help/mobile_trading), [iPhone/iPad release notes: text objects, ruler](https://www.metatrader5.com/en/releasenotes/terminal/2387)
- I found no MetaQuotes statement that says objects sync through the broker server. The verdict rests on the broker help page and on the absence of any such feature in the official mobile help. It is not tested on a phone. A 2-minute test on a real phone would settle it (step 8 below).
- EAs do not run on MT5 mobile, so an EA cannot draw there.

Options for mobile (not built):
1. Keep this feature for desktop only. It still helps traders with several desktop MT5 accounts.
2. For phones, use the app itself (Android app and web already exist in this repo) with the drawings export/import.
3. Phone push alerts. The MT5 mobile app does receive `SendNotification` pushes from an EA (the EA can send them to the user's MetaQuotes ID). Alerts on a drawn line would work on mobile, but that is a different feature.

## Investigation of the code

- Drawings are stored per symbol under `drawings:<SYMBOL>` (`src/chart/drawings.ts`, `Drawing` in `src/chart/types.ts`). Points are `{time, price}`. Drawings are not tied to a timeframe, so one set shows on every timeframe.
- Time is stored as "chart time" = UTC + the display offset `TZ` (`src/app/app-core.ts`). `time: 0` means "any time" (hline). `src/core/drawings-io.ts` already converts to UTC on export, and phase 1 uses the same convention.
- The bridge converts MT5 time with the `offset` field of the hello message (server time − GMT, rounded to 15 min, measured when the EA connects). Bars arrive as `server − offset` = UTC. The EA converts drawing times back with the same `g_offset`.
- Symbols: the app uses generic names (XAUUSD). `resolve()` in `src/main/mt5.ts` maps them to the account's broker name (XAUUSD.m, XAUUSDbrex.). Each bridge (one per account) resolves against its own symbol list, so every account gets its own broker name.

## What was built

**Protocol** (`src/core/mt5-protocol.ts`, `src/core/mt5-drawings.ts`). The new app → EA lines are one per line, split by `|`:
```
OBJ|sym|key|KIND|t1|p1|t2|p2|t3|p3|color|width|style|size|text   (times UTC s, text %-escaped)
OBJSYNC|id|sym|key1,key2,…   → EA deletes its objects of sym that are not listed; replies {"t":"objs","id","s","charts","del"}
OBJCLR|id|sym|*              → EA deletes everything the app created (sym or all charts); same reply
```
- Backward compatible. An old EA (1.05) ignores the unknown commands. The app only sends when the hello `caps` contains `draw` (EA ≥ 1.06), and otherwise shows "EA รุ่นเก่า". An old app never sends them, so a new EA with an old app behaves as before.
- `key` is the app's drawing id and the object is `PTD_<key>`. A later MT5 → app direction can reuse the keys, and objects that start in MT5 can get another prefix, without changing these messages.

**EA 1.06** (`mt5/PriceTrackerBridge.mq5`):
- Bumped to 1.06 / build 106, so `ea-update.ts` redeploys it to EA 1.05 installs. Hello caps now include `draw`.
- Only `PTD_*` objects are created, changed or deleted. Nothing else on the chart is touched. The file has no trading calls, and a unit test checks that.
- Objects are shown on **all timeframes** (`OBJ_ALL_PERIODS`) of **every open chart of the symbol**. They are not selectable, so a drag in MT5 cannot silently be overwritten; the user edits them in the app. The tooltip is `Price Tracker: <sym>`.
- `OBJSYNC` also removes `PTD_*` objects left on a chart that has changed symbol since (tooltip symbol ≠ chart symbol).
- The EA does nothing for a symbol that has no open chart. The app resends on symbol switch (it syncs the open symbol) and with "ส่งตอนนี้".
- The EA does not delete objects on `OnDeinit`, so an EA update/reload does not wipe the drawings.

**App**:
- `src/core/mt5-drawings.ts` is the pure, unit-tested mapping and line format.
- `src/main/mt5.ts` has `drawSync` / `drawClear` per bridge. It resolves the broker symbol, waits for the EA's answer (8 s), and skips a resend when nothing changed. The cache is cleared when the EA reconnects. `src/main/main.ts` has the IPC handler `mt5-draw`; it validates the objects again (`sanitizeObjs`) and sends to one chosen account or to every enabled one.
- `src/app/mt5-drawings.ts` (renderer) checks every 1.5 s whether the mapped drawings of the open symbol changed. It sends only on a change, so dragging, undo or import produce one message. Nothing is sent while the setting is off.
- Settings → การเชื่อมต่อ: a checkbox **"ส่งเส้นที่วาดในแอปไปแสดงบนกราฟ MT5"**, **default OFF**, an account select (all connected / one account), "ส่งตอนนี้", the last result, and **"ลบทุกอย่างที่แอปสร้างใน MT5"**. The text there states that it does not sync to mobile.
- README updated: the EA never trades (no trading code) and 1.06 can draw `PTD_` objects when enabled. `site/index.html` and `site/privacy.html` still say the EA is "read-only"; I did not touch them (outside the brief). They should be reworded before release, because the privacy page makes the claim.

## Mapping

| App tool | MT5 object | Note |
|---|---|---|
| hline | OBJ_HLINE | |
| vline | OBJ_VLINE | dashed |
| trend | OBJ_TREND | |
| ray | OBJ_TREND with RAY_RIGHT | |
| rect | OBJ_RECTANGLE | outline only (a filled box would cover candles) |
| channel | OBJ_CHANNEL | 3 points, same geometry as the app (parallel through point 3) |
| text | OBJ_TEXT | newlines become spaces; font size is kept |
| arrowUp / arrowDown | OBJ_ARROW_UP / OBJ_ARROW_DOWN | |

**Skipped:**
- fib, fibext: OBJ_FIBO / OBJ_EXPANSION exist, but the app's custom levels would need level-by-level mapping. Candidate for phase 1b.
- long, short: the risk-reward box has no single object.
- brush: free-hand has no object.
- callout: the text box with an offset has no direct equivalent.
- Drawings from Claude or the journal (`claude`, `by`) are not sent.
- Invalid drawings (missing points, NaN) and anything past 300 objects per symbol are skipped. The settings result line lists the skipped tools.

## Answers to the open points

- **Mobile**: not shown on mobile (see the top of this report).
- **Timezone**: the app sends UTC (chart time − `TZ`). The EA adds its server−GMT offset (`g_offset`, measured at connect, the same offset used for bars). Known limit: the offset is the current one, so an old point from before a broker DST change is off by 1 h, and a EA connected across a DST change keeps the old offset until it reconnects. Bars have the same limit.
- **Multiple accounts**: each account has its own bridge, port and symbol list. By default drawings go to every connected account whose EA is ≥ 1.06; the setting can pick one account. Each account resolves the broker symbol itself and caches what it already has.
- **MT5 permissions**: nothing needs to be enabled. Creating chart objects needs no "Allow algorithmic trading", no DLL and no WebRequest beyond the 127.0.0.1 setup the EA already uses. If the user turned off algo trading, the EA's chart objects still work. In the EA's Inputs → Common tab, the "Allow Algo Trading" box can stay off.
- **Debounce**: ≤ 1 message set per 1.5 s, and only on change. The main process also skips an unchanged resend.

## Not done / limits

- **The MQL5 code could not be compiled here** (no MetaEditor). It was reviewed by reading against the MQL5 docs; the first thing to do on a real MT5 is compile (F7) or let auto-update compile it, and read the Experts log. Likely places for a compile warning: the `datetime &tm[]` array parameters and `ObjectName(cid, i, -1, -1)`.
- Phase 2 (MT5 → app) is not built.
- Objects only appear on charts that are open for that symbol.

## Verification (base 63e07c2 in baseline.md)

- `npm run typecheck`: pass, 0 errors, 0 warnings.
- `npm test`: 157/157 pass (base 146; +11 new tests in `tests/unit/mt5-drawings.test.js`: mapping, tz, invalid input, 300 cap, line format and escaping, sanitize, prefs, protocol, EA source checks, bridge against a fake EA, old-EA refusal). `tests/unit/ea-update.test.js` now expects build 106.
- `npm run test:ui`: 70/74, the same 4 failures as the base (tools section; 2 × smart alerts; suite crash). Nothing new.

## Manual test on a real MT5 (desktop, Mac/Windows)

1. Start the app. Let auto-update install EA 1.06 (status shows "EA 1.06", or Settings → "อัปเดต EA"). If it asks for a manual compile: MetaEditor → open `PriceTrackerBridge.mq5` → F7, and expect 0 errors. Report any error text.
2. In MT5 open a chart of the symbol that the app is showing (e.g. XAUUSD) with the EA on it (any other chart of that symbol also gets the lines).
3. App: Settings → การเชื่อมต่อ → tick "ส่งเส้นที่วาดในแอป…", Save. Draw a horizontal line, a trend line, a ray, a rectangle, a channel, a text and an arrow. Within about 2 s they should appear in MT5, at the same prices, on every timeframe.
4. Time check: the vertical line / trend start should sit on the same candle in both apps (change the app's timezone setting and repeat to confirm tz handling).
5. Drag a line in the app. The MT5 line moves. Delete it in the app. It disappears in MT5. Press Ctrl+B in MT5: the objects are named `PTD_<id>`; the user's own MT5 objects are not touched or deleted.
6. Switch the app to another symbol and back. Drawings of the open symbol are present. Switch the MT5 chart's symbol: the old `PTD_` objects go away at the next send (stale cleanup).
7. Settings → "ลบทุกอย่างที่แอปสร้างใน MT5": all `PTD_*` objects vanish; the user's own objects stay. Untick the setting: nothing is sent any more.
8. With 2 accounts running: choose "ทุกบัญชี" and check both terminals, then pick one account and check that only that one gets updates. On the phone: open the same account in MT5 mobile and confirm the lines do **not** appear (confirms the verdict above).
9. EA safety: the Experts log shows no trade messages; the Trade tab stays empty.
