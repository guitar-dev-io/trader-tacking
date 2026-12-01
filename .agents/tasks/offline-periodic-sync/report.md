# Report: offline mode + periodic sync (branch feat/offline-periodic-sync, base 19e2bbd)

## Assumptions / defaults (plan.md)
- **Stored offline:** candles of the current symbol/TF (existing, last 3000 bars) + up to 5 other watchlist symbols at the current TF (500 bars each, MT5 source only) in the IndexedDB `candles` store, capped at 60 entries (oldest `saved` evicted). Calendar and headlines were already cached in localStorage. Journal already works offline. Quotes/positions/balance are live-only.
- **Interval:** default 15 min, configurable in Settings > เน็ต / ความเสถียร: ปิด / 5 / 15 / 30 / 60 (`store` key `sync` = `{on, everyMin, prefetch}`), plus a prefetch checkbox and a "ซิงก์ตอนนี้" button (forces a calendar refresh). A 60 s tick runs a sync when due; a sync also runs when connectivity returns to online. Nothing is fetched while offline.
- **UX:** no modal/toast added. `#sync-pill` in the titlebar, hidden unless offline/limited AND the chart was restored from cache ("ออฟไลน์ · ข้อมูลจากแคช <age>"); its tooltip shows the last sync age; click opens Settings > conn (last sync time shown there). Hidden on the narrow mobile titlebar (`body.m2`).
- Deviation from plan: prefetch requests use `inclusive:false` (no live SUB on the `sync` slot, so it never leaves a subscription). The calendar step (`NEWS.refresh`) is non-forced for scheduled syncs, forced for the manual button.

## Files changed
New: src/core/offline-sync.ts, src/app/offline-sync.ts, tests/unit/offline-sync.test.js.
Edited: scripts/build-core.mjs, src/app.ts, src/app/extras.ts (CACHE: list/putFor/savedAt/prune, `S.cachedAt`), src/app/app-data.ts (`sync` slot branch, `S.cachedAt = 0`), src/ui/registry.ts, src/ui/settings/Settings.svelte, index.html, style.css, mobile.css, tests/ui/run.js (1 check), README.md.
Also edited: src/app/learn.ts (not in the plan, not a protected path): sim order ids were `Date.now()`, so two orders placed in the same millisecond shared an id and closing one removed both. This made the existing UI check "practice: bulk close losers / BE / close all" fail on my branch (consistently) while passing at base; ids are now monotonic.

## Forbidden-path edits
None.

## Results
- `npm run typecheck`: pass (0 errors, 0 warnings).
- `npm test`: 146/146 pass (7 new offline-sync tests).
- `npm run test:ui` after change: 70/74 passed. New check "offline sync: titlebar pill ..." is `ok`.

| UI test failing after change | also fails at 19e2bbd? |
|---|---|
| tools section: buttons, CSV toggle and API line render | yes |
| smart alerts: preset button in the ราคา tab adds a Demand/Supply-zone rule | yes |
| smart alerts: simulated candle into the zone → toast + history entry | yes |
| suite crashed (null `.click`, after the smart-alerts checks; later tests never run) | yes |

At base, `claude: perf measurement` (timeout) failed once in 5 runs (flaky); it did not fail on my branch in the final run. Baseline output: ui-baseline.txt.
