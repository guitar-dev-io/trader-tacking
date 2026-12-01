# Implementation Plan: offline mode + periodic sync

Worktree: `/Users/anuwat.t/_private/trader-tacking/.worktrees/offline-periodic-sync` (branch `feat/offline-periodic-sync`, base 19e2bbd). Use absolute paths and `git -C <worktree>`; never push to main or feat/price-tracker-app; push only the new branch, no force.

The work is one coherent feature, so it stays a single plan. The existing code → review loop and the final push step implement it. No FEAT restructuring.

## Commands (from package.json / README / docs/MIGRATION.md)
- Install (the worktree has no node_modules): `npm ci`
- Typecheck: `npm run typecheck` (`tsc -p tsconfig.json && tsc -p tsconfig.tools.json && svelte-check --fail-on-warnings`)
- Unit tests: `npm test` (the `pretest` hook runs `npm run build:core`, then `node --test tests/unit/*.test.js`). One file: `npm run build:core && node --test tests/unit/offline-sync.test.js`
- UI tests: `npm run test:ui` (`build:renderer` + `build:www` + `electron --no-sandbox tests/ui/run.js`). It exits non-zero on any `FAIL` line or console error. Output is `ok  name` or `FAIL name`.

## What exists today (read, not assumed)
- `src/app/extras.ts` `CACHE` (IndexedDB db `price-tracker`, store `candles`, key `source|symbol|tf`, value `{saved, candles}`, last 3000 bars). `save()` is called from `pushChartData` (app-data.ts) and `restore()` from `loadChart`. Restore only runs while `S.pendingHistory`. Nothing marks the chart as "from cache", there is no age display, no eviction, and only the viewed symbol/TF is ever cached.
- `NEWS` (calendar, `store` key `news.cache`, refresh hourly) and `HEADLINES` (`src/app/news.ts`, key `headlines.cache`, refresh every 5 min) already cache in localStorage.
- Journal (`src/main/journal-store.ts`) already syncs every 5 min (`SYNC_EVERY`) and shows the stored copy offline (`openLast`). No change needed there.
- Connectivity: `src/ui/net.ts` handles `window` online/offline events and `vcg.onNet` (`NetReport.level`: ok/slow/stale/down/offline) and drives the `#net` titlebar pill. `connStatus` (src/state.ts) has `connected`.
- Pure logic goes in `src/core/*.ts`, is listed in `NODE_ONLY` in `scripts/build-core.mjs`, compiles to `gen/<name>.js` and is tested from `tests/unit/*.test.js` (pattern: `tests/unit/risk-rules.test.js`).
- Prefs live in `store` (localStorage JSON) via `store.get/set`. Settings are in `src/ui/settings/Settings.svelte` (`f` state object, `save()`, section `data-sec="conn"`).
- Chart slots: `vcg.requestChart({... slot})`. Main-process and bridge code is slot-generic (`slotOwner[o.slot||'main']`, `lastChartReq[slot]`). Dashboard uses `w1..w6`, MTF uses `mtf`. `vcg.onChart` in app-data.ts routes by slot and sends any unknown slot to the main chart handler, so a new slot needs its own branch.

## Chosen defaults and assumptions (user did not specify)
1. **What is stored for offline use:** (a) candles for the current symbol/TF (already) plus the candles of up to 5 other watchlist symbols at the current TF, 500 bars each, in the existing IndexedDB `candles` store; (b) economic calendar and headlines (already cached in localStorage, now refreshed on the same schedule); (c) journal (already offline-capable, unchanged). Not stored: quotes, positions, balance (live-only, shown as unavailable offline). Entries are capped at 60. The oldest `saved` entries are evicted.
2. **Sync interval:** default **15 min**. Configurable in Settings → connection section, choices Off / 5 / 15 / 30 / 60 min, persisted under `store` key `sync` as `{ on, everyMin, prefetch }` (defaults `{on:true, everyMin:15, prefetch:true}`). A scheduler tick runs every 60 s and runs a sync when due. A sync also runs immediately when connectivity changes from offline/limited to online.
3. **Offline definition:** `offline` = `navigator.onLine === false` or net level `offline`. `limited` = data source not connected (MT5 EA not connected, or `connStatus.connected` false) or net level `down`/`stale`. Otherwise `online`. Nothing is fetched while offline.
4. **Offline UX:** no new modal or toast (net.ts already toasts online/offline). A small `#sync-pill` in the titlebar next to `#net`:
   - hidden when online and the chart is live,
   - "ออฟไลน์ · ข้อมูลจากแคช <age>" when offline/limited and the chart was restored from cache,
   - "ซิงก์ล่าสุด <age>" as the tooltip while online.
   Clicking it opens Settings → connection section, which also shows last sync time, the interval selector and an "ซิงก์ตอนนี้" button.
5. Existing behaviour is unchanged when the user does nothing: the defaults only add background cache refreshes. If the data source is `vcg` or `demo`, prefetch is skipped (VCG token lifetime and Binance rate use are not our business) and only the calendar refresh runs.
6. Files that must not be touched: src/chart/countdown.ts, src/core/bar-close.ts, src/chart/link.ts, src/core/mtf-link.ts, data-trust.ts, backtest-stats.ts, src/ui/backtest/, src/app/ref-feed.ts, RefPriceToggle.svelte, src/pages/news/*, src/chart/ind-*.ts, src/ui/indicators/, Watchlist.svelte, wl-symbols.ts, side-panel.css. None of them are needed by this plan. `src/app/news.ts` and `src/app/extras.ts` are committed files and are fine to edit (only `news.ts` read access is needed, so avoid editing it).

## Steps

- [ ] 0. Baseline. In the worktree run `npm ci`, then `npm run typecheck`, `npm test`, `npm run test:ui` at the untouched HEAD 19e2bbd. Save the UI output to `/Users/anuwat.t/_private/trader-tacking/.agents/tasks/offline-periodic-sync/ui-baseline.txt` (list every `FAIL` line). Do not fix pre-existing failures.
      Files: none.
      Verify: typecheck and unit tests pass. The UI FAIL list is recorded. If `test:ui` cannot run (no display or Electron missing), record why.

- [ ] 1. Add the pure core module `src/core/offline-sync.ts` and register it. Exports:
      `SYNC_CHOICES = [0,5,15,30,60]`, `DEFAULT_SYNC`, `normalizeSyncPrefs(raw)` (fills gaps and snaps junk to defaults: `everyMin` not in choices → 15, `on`/`prefetch` non-boolean → true);
      `connectivity({ navOnline, sourceConnected, netLevel })` → `'online'|'limited'|'offline'` (rules in Assumption 3);
      `isDue(lastAt, now, everyMin)` (everyMin 0 → false, lastAt 0/falsy → true, else `now - lastAt >= everyMin*60000`);
      `ageLabel(ms)` Thai text: <60 s "เมื่อสักครู่", then "N นาทีที่แล้ว", "N ชม.ที่แล้ว", "N วันที่แล้ว";
      `isStale(savedAt, now, tfSec)` (age > 2 × tfSec);
      `pickPrefetch({ symbols, current, savedAt, now, everyMin, max = 5 })` → symbols other than `current` whose entry is missing or due, oldest first, capped at `max`;
      `pruneKeys(entries: {key, saved}[], max = 60)` → keys to delete, oldest first.
      Add `'offline-sync'` to `NODE_ONLY` in `scripts/build-core.mjs`. Header comment follows the style of `src/core/risk-rules.ts`. Pure: no DOM, no Date.now (take `now` as a parameter).
      Files: src/core/offline-sync.ts, scripts/build-core.mjs
      Verify: `npm run build:core` produces `gen/offline-sync.js`, `npm run typecheck` passes.

- [ ] 2. Add `tests/unit/offline-sync.test.js` (requires `../../gen/offline-sync.js`, `node:test` + `node:assert`, same style as risk-rules.test.js). Cases: normalize defaults and junk (`everyMin: 7`, `on: 'x'`, undefined); connectivity matrix (nav offline, net level offline, source not connected, net down/stale, all ok); `isDue` (off, never synced, just under and exactly at the interval); `ageLabel` boundaries (59 s, 60 s, 59 min, 60 min, 36 h); `isStale`; `pickPrefetch` (excludes current, skips fresh, orders oldest first, honours max, empty list); `pruneKeys` (under cap → [], over cap → oldest first, exact count).
      Files: tests/unit/offline-sync.test.js
      Verify: `npm run build:core && node --test tests/unit/offline-sync.test.js` passes, then `npm test` passes in full.

- [ ] 3. Extend the candle cache in `src/app/extras.ts` `CACHE` (depends on 1). Add to the returned object: `list()` (all `{key, saved}` via a cursor on the store), `putFor(source, symbol, tf, candles)` (same shape as `save()`: bars sliced to 3000, `time - TZ`, then calls prune), `savedAt(symbol, tf)`, and a private `prune()` that deletes the keys returned by `pruneKeys(list, 60)`. `restore()` also sets `S.cachedAt = c.saved`. Clear it where `S.pendingHistory` is set to false with live data (in `onChartMsg` history branch in `src/app/app-data.ts`, set `S.cachedAt = 0`). Import `pruneKeys` through `src/legacy/core.ts` or direct from `../core/offline-sync` (check how `src/app/*.ts` import other `src/core` modules, e.g. risk-rules in `src/app/risk-guard.ts`, and copy that pattern). Add the new methods to the `cache` type in `src/ui/registry.ts`.
      Files: src/app/extras.ts, src/app/app-data.ts (one line), src/ui/registry.ts
      Verify: `npm run typecheck` passes, `npm test` passes.

- [ ] 4. Add the scheduler `src/app/offline-sync.ts` and import it in `src/app.ts` right after `./app/smart-alerts` (it may only import earlier modules; use `ui.*` for later ones). Behaviour:
      - `prefs` from `store.get('sync')` through `normalizeSyncPrefs`; `ui.sync = { prefs, set(p), runNow(), status(), onMsg(m), reschedule() }` (add the type to `src/ui/registry.ts`).
      - State `lastSyncAt` (store key `sync.last`), `state` from `connectivity(...)` using `navigator.onLine`, `connStatus.connected` (for source `mt5`, `connStatus.mt5.connected`) and the last net level (subscribe to `netState` from `src/ui/net.ts`; net.ts is evaluated earlier through `ui/settings` or app imports, check that it is already imported before this module, otherwise import it, as a leaf import it is safe).
      - A 60 s `setInterval` tick: if `prefs.on && state !== 'offline' && isDue(lastSyncAt, now, prefs.everyMin)` run `runNow()`.
      - `window` `online` event and offline/limited → online transition: `runNow()`.
      - `runNow()`: skip if offline or already running. Tasks in order: `NEWS.refresh(true)` (import from `./extras`); then, if `prefs.prefetch && S.source === 'mt5'`, for each symbol from `pickPrefetch(...)` request `vcg.requestChart({ symbol, candleType: tf().type, to: new Date().toISOString(), inclusive: true, limit: 500, slot: 'sync', account: chartAccount() })` one at a time. `onMsg(m)` takes the `history.candles`, runs `toCandle/valid/dedupe` (exported from app-data.ts) and stores them with `CACHE.putFor`. Each request has an 8 s timeout and then moves to the next symbol. Set `lastSyncAt`, log with `vcg.log('info', ..., null, 'sync')`.
      - In `src/app/app-data.ts` `vcg.onChart` add a branch before the main-chart fallback: `else if (m.slot === 'sync') ui.sync?.onMsg(m);` so prefetch data never reaches the main chart.
      - Pill: `render()` sets `#sync-pill` text, class and title from `state`, `S.cachedAt` and `lastSyncAt` (using `ageLabel`); re-render on state change and every tick. Click → `ui.settings?.open('conn')`.
      Files: src/app/offline-sync.ts (new), src/app.ts, src/app/app-data.ts (onChart branch), src/ui/registry.ts
      Verify: `npm run typecheck` passes. `npm run build:renderer` succeeds. `npm test` passes.

- [ ] 5. Add the pill markup and style. In `index.html` add `<span id="sync-pill" class="hidden" role="button" tabindex="0"></span>` immediately before `<div id="net">` (index.html line 27). In `style.css` after the `#net` rules (line ~220) add `#sync-pill` styles (muted small text, `.offline` uses `--warn`, `cursor: pointer`). Add `body.m2 #sync-pill { display: none !important; }` to `mobile.css` next to the `#net #net-text` rule, so the narrow titlebar is not crowded.
      Files: index.html, style.css, mobile.css
      Verify: `npm run build:renderer` succeeds.

- [ ] 6. Settings UI in `src/ui/settings/Settings.svelte` (depends on 4). In the `conn` section after the "เกณฑ์แจ้งเตือนเน็ตช้า" block add an `<h4>ซิงก์อัตโนมัติ / โหมดออฟไลน์</h4>` with: checkbox `id="st-syncon"`, `<select id="st-syncevery">` over `SYNC_CHOICES` (0 shown as "ปิด"), checkbox `id="st-syncpf"` ("เก็บราคาย้อนหลังของ symbol ใน watchlist ไว้ดูตอนออฟไลน์"), a line with last sync time, and button `id="st-syncnow"` calling `ui.sync?.runNow()`. Add `syncon/syncevery/syncpf` to the `f` state object and its loader (near line 35/59), and in `save()` call `ui.sync?.set({ on, everyMin, prefetch })` (which persists and reschedules). Thai labels, same markup classes (`row`, `chk`, `muted`) as the neighbouring controls.
      Files: src/ui/settings/Settings.svelte
      Verify: `npm run typecheck` passes (svelte-check with `--fail-on-warnings`: label/for and a11y attributes must match neighbours).

- [ ] 7. UI test: add one scenario to `tests/ui/run.js`, copying the pattern of an existing scenario that opens Settings (find one with `st-` ids): assert `#sync-pill` exists, the Settings `conn` section contains `#st-syncevery` with value `15` on a fresh profile, and no new console errors. Add a short section to README.md "ความสามารถ" list: one line describing offline cache + periodic sync and its default.
      Files: tests/ui/run.js, README.md
      Verify: `npm run test:ui` shows the new check as `ok` and no FAIL line that is not in `ui-baseline.txt`.

- [ ] 8. Final verification and report. Run `npm run typecheck`, `npm test`, `npm run test:ui`. Commit in logical commits (core+test; cache+scheduler; UI) with the repo's message style (`git log --oneline` shows plain Thai/English sentences). The push step then pushes `feat/offline-periodic-sync` to origin (no force, no merge). The report must list: every UI test that fails after the change, and for each whether it is in `ui-baseline.txt` (failed before the change at 19e2bbd). Also state any edit to a protected path (expected: none).
      Verify: typecheck and `npm test` pass; UI failures after ⊆ baseline failures.

## Digest

| File | Block to change | Test |
|---|---|---|
| src/core/offline-sync.ts (new) | whole module, exports listed in step 1 | tests/unit/offline-sync.test.js (new) |
| scripts/build-core.mjs | `NODE_ONLY` array, line 12: append `'offline-sync'` | `npm run build:core` |
| src/app/extras.ts | `const CACHE = (() => {...})()` at line 121; add `list/putFor/savedAt/prune`, `restore()` sets `S.cachedAt` | typecheck, UI suite |
| src/app/app-data.ts | `vcg.onChart(...)` line ~101: add `slot === 'sync'` branch; in `onChartMsg` history branch (`S.pendingHistory = false`) set `S.cachedAt = 0` | typecheck, UI suite |
| src/ui/registry.ts | `ui.cache` type (extend), new `ui.sync` type | typecheck |
| src/app/offline-sync.ts (new) | scheduler, prefetch, pill render | covered by the pure-function tests plus the UI scenario |
| src/app.ts | add `import './app/offline-sync';` after `./app/smart-alerts` (line 29) | `npm run build:renderer` |
| index.html, style.css, mobile.css | `#net` markup line 27; `#net` rules style.css 217-220; mobile.css line 7 | UI scenario |
| src/ui/settings/Settings.svelte | `f` state (line 32), loader (~line 59), `save()` (line 77), `conn` section (line 320-333) | typecheck, UI scenario |
| tests/ui/run.js | new scenario | `npm run test:ui` |

Verified while planning: the repo has no AGENTS.md or CONTRIBUTING.md. Commands come from package.json. Build uses esbuild for `src/core` (`scripts/build-core.mjs`) and Vite for the renderer. I did not run typecheck or tests (step 0 does). Which tests pass today is therefore unknown until step 0 records it. The prior agent states typecheck and unit tests pass and the full UI suite does not.

Risks: the `sync` slot must be accepted by the VCG and demo paths. Prefetch is limited to `S.source === 'mt5'`, where `slotOwner`/`lastChartReq` are slot-generic. If `ui.demo.requestChart` or the Android bridge ignore the slot, nothing breaks because prefetch does not run for those sources. `tf().type` and `chartAccount()` are exported from `app-core` / `accounts` (used the same way in `loadChart`).
