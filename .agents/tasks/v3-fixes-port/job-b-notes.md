# Job B notes (features 5–7)

Branch `port/v3-fixes-job-b` (worktree `.worktrees/v3-fixes-port-b`), base 774bc43, tip **fa02cbe**. Not pushed.

| Commit | What |
|---|---|
| 9def682 | feat(indicators): feature 5 |
| 3287c3e | feat: reference prices (feature 6) |
| 8da0f50 | feat(side panel): feature 7 |
| fa02cbe | test(ui): scenarios clean up after themselves (setup guide closed, indicators removed) |

## 5. Indicator picker UI for the 105-indicator library: done
- What was ported: `src/chart/ind-chart.ts`, `ind-model.ts` and `ind.css`, plus `IndicatorPicker.svelte` and `IndicatorSettings.svelte`. They replace the old 11-item menu, legend and settings code in `chart.ts`.
  - The picker has search in Thai and English, categories, favourites and recently used.
  - Settings cover inputs, colour, width, levels, the pane and "บันทึกเป็นค่าเริ่มต้นของตัวนี้".
  - Panes can share, reorder, hide and resize.
  - Also ported: Pine export of chart indicators, the Claude `indicator` command, the MCP `get_indicator` tool and `indicatorsOnChart` in analysis.
- EA 1.08 / build 108 sends tick volume as a 6th bar field. The main process (`candlesOf`) and the renderer (`toCandle`) pass it through. The `"draw"` capability is kept.
- **Kept v3 behaviour:** one indicator list for all symbols (store key `inds`).
- **How old lists are migrated (differs from the plan):** old-format lists are converted in memory and written in the new format only on the first change (`inds.v` = 2).
  - The plan said to rewrite `inds` on load. That made `upgrade-scenario`'s "restore v2.16.3 backup: every saved key is back with the saved values" check fail, because `inds` came back changed.
  - With in-memory migration, `upgrade-scenario.js` passes unchanged.
  - The script-delete path in `chart.ts` now saves through `persist()`, so it writes `inds.v` too.
- Donchian: for migrated lists the library's extra `mid` output starts switched off (`OLD_OUTPUTS`), so an upgraded chart still shows two lines. The 6 panes and 22 series in upgrade-scenario are unchanged.
- **Tests added or changed:**
  - `tests/ui/indicators-scenario.js` is now wired into `run.js` (the WIP never wired it).
  - The two per-symbol checks were replaced by "one list for all symbols — switching symbol keeps the same indicators".
  - Migration check, now with Donchian: it covers the in-memory read, the first save and the reload.
  - `PT.IND_CHART.reload/build/tz` were added for the tests. `PT.TZ` and `PT.buildIndicators` did not exist, so the WIP test crashed.
  - The live-tick budget went from 60 to 100 ms. It measured 46–69 ms on this shared machine.
  - Unit tests: `pine-indicators.test.js`, `mcp.test.js`, and `ea-update` / `mt5-drawings` (build 108, tick_volume).
- **Dropped:**
  - Per-symbol lists (`inds@<SYMBOL>`), "save as default list" (`inds.default`) and the per-symbol pane-size key. They would change v3 behaviour and the brief does not ask for them.
  - The WIP indicators-scenario's per-symbol and "save as default" checks.

## 6. Reference prices when MT5 is closed: done
- `src/app/ref-feed.ts` plus a Settings toggle "แสดงราคาอ้างอิงเมื่อ MT5 ปิด". It is opt-in and off by default.
- Coverage: Binance data for crypto only; gold and forex show "ไม่มีราคาอ้างอิง".
- Where it shows: the main chart (badge, header pill and price-axis title) and the dashboard widgets (`wd-ref` badge).
- What it never touches: it is chart-only. It writes no quotes, no cache and no API/Claude push, and fires no bar, signal or bounce alerts. Claude's candles get a note.
- The orders panel shows "ข้อมูลล่าสุดจาก MT5 (ค้าง)". It sits after v3's credit `@const` lines, and v3's `pos-acct` markup is kept.
- Privacy text was updated in the in-app page and `site/privacy.html`: the Demo/Binance line and a new section 4 bullet.
- **Tests added:** `tests/ui/ref-scenario.js`. It runs on the desktop window before "desktop: no console errors"; the WIP ran it after `A.w.destroy()`, which was a bug.
  - The Binance WebSocket is stubbed, so the suite makes no network calls.
  - The `fetch-json` fixture serves `__klines`. The `__calFetches` counting for Forex Factory is unchanged, and the FF opt-in checks stay ok.
  - Checks: off by default, gold/forex have no reference, BTC shows badged Binance candles, quotes are never written, the orders panel is marked stale, and MT5 coming back reloads the broker candles.
- Dropped: nothing from the feature itself.

## 7. Right-hand side panel polish: done (only what d4fc7d0 did not cover)
- **Already covered by origin/feat/mt5-panel-ui-polish (d4fc7d0, merged via 675d633)**, so these WIP rules were dropped from `side-panel.css`:
  - `#positions-panel .pos-h` in the shared header rule
  - `.pos-h b`
  - the `.pos-acct` grid, `.pos-acct > span`, `.pos-acct b` and `.pos-acct .pos-cur`
  - `.pos-risk`
  `positions.css` keeps styling all of these. d4fc7d0's toast and risk-banner rules are untouched.
- **Ported:**
  - Watchlist: one row per broker symbol with the broker name under it, a merge button, no duplicate adds, "ไม่มีในโบรกเกอร์" / "รอข้อมูล…" instead of dashes, a bid flash that fades (none with reduced motion), a sticky header.
  - Alert form and list: symbol chip, validation, ≤/≥ rows with distance and a delete button, and alerts saved under a broker name are listed.
  - Orders: wallet icon and a calm empty-history state.
  - Section header icons (list, bell, plug), the news teaser clamp and the footer.
- **Tests added:** `tests/ui/side-panel-scenario.js`. It asserts the account row stays `flex` (d4fc7d0), not the WIP `grid`, and saves the screenshot `tests/ui/out/side-panel.png`.
  - The "missing at the broker" row uses AUDNZD, because BTCUSD already has a quote from the dashboard checks earlier.
  - The existing `icons:` and `layout: toolbar does not overlap side panel` checks stay ok.
- Dropped: the CSS listed above (already covered, different design).

## Verification (worktree, tip fa02cbe)
- `npm run typecheck`: clean.
- `npm test`: 203/203.
- `npm run test:ui`: 242–243/244. Every indicators, reference, side-panel, upgrade and restore check passes. Logs are in `logs/job-b-ui-*.log`.
  - Remaining failure, also at the base: `pine: … Copy puts it on the clipboard`. After the copy, the macOS clipboard still held the user's own text (`pbpaste` showed the same 27/39 chars as `copied`). The same failure appears at 774bc43 (`logs/job-b-base-774bc43-ui.log`: 206/208, copied=39).
  - Runs that overlapped another worktree's UI suite (`overlap=1` in the log) also hit focus and visibility timing checks that pass when the suite runs alone: claude perf, dashboard feeds, news tooltip, bid flash, journal capture. All of them run outside Job B's code except the bid flash.
- Untested (needs real hardware): EA 1.08 self-update on real MT5 terminals and real tick volume from a broker. Binance REST and the stream were only exercised with fixtures and a stub.
