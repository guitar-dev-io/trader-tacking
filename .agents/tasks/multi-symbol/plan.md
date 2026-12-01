# Implementation Plan: multi-symbol support

Worktree: `/Users/anuwat.t/_private/trader-tacking/.worktrees/multi-symbol` (branch `feat/multi-symbol`, base `6dfb195` = `origin/feat/price-tracker-app`). Use absolute paths; relative paths land in the parent workspace.
FEAT artifacts (same work, split for the coder steps): `/Users/anuwat.t/_private/trader-tacking/.agents/tasks/multi-symbol/task-multi-symbol/` (`task.json`, `context.json`, `features/FEAT-001.json`, `features/FEAT-002.json`). The FEAT files hold the full step detail; this file is the overview, the decisions and the Digest.

## What already exists (read in the code)

- **Watchlist (list view):** ราคา tab, `src/ui/tabs/Watchlist.svelte` mounted by `src/ui/tabs/market-view.ts`, fed by `src/app/app-data.ts`. It already shows many symbols with Bid / Ask / % and supports add (free-text `#add-form` / `#add-input`, upper-cased, duplicate check through `duplicateOf`) and remove. The list is stored in main's `settings.json` `symbols` (`src/main/main.ts` addSymbol/removeSymbol).
- **Separate charts:** the Dashboard page (`src/pages/dashboard/*`) has chart widgets. Each one is its own lightweight-charts instance of one symbol/timeframe, laid out in a 12-column grid, dragged and resized, saved in localStorage `dash.layout`. At most `MAX = 6` live chart feeds at once (`model.svelte.ts`, slots `w1…w6`).
- **EA:** `WATCH|A,B,…` already streams ticks for many symbols and calls `SymbolSelect` (adds them to Market Watch), `HIST`/`SUB` serve any symbol. The hello lists only Market Watch names (`SymbolsTotal(true)`, capped at 300), so symbols the broker offers but that are not in Market Watch cannot be found or picked today.

So the gap is choosing from **every symbol the broker offers** (oil / dollar index names differ per broker) plus a direct path from the watchlist to a separate chart. The plan adds exactly that.

## Decisions on the open points

| Open point | Decision | Source |
|---|---|---|
| How many separate charts at once, and the arrangement | The existing Dashboard: a 12-column grid of chart widgets the user can drag, resize and save as named layouts, up to **6 live charts** (`MAX = 6`). A new "เปิดกราฟแยก" button on each watchlist row adds that symbol as a chart widget. At the limit, a toast explains it and no widget is added. | Code: `src/pages/dashboard/model.svelte.ts` (`MAX = 6`, `W12`), `feeds.ts` (`freeSlot`), `ChartBody.svelte` (existing "กราฟสดได้สูงสุด 6 กราฟ" message) |
| Do indicators, drawings and alerts carry over to each added chart? | **Unchanged.** The main chart already keeps drawings per symbol (`drawings:<SYMBOL>`), alerts per symbol (`alerts[].symbol`, checked against every quote) and one indicator list for all symbols. Picking a watchlist row switches the main chart to that symbol with all of this. Dashboard chart widgets stay as they are now: candles, countdown, link groups and the optional HTF overlay, with no indicators or drawings. Clicking the symbol name in a widget opens it in the main chart. Nothing new is added to the widgets. | Code: `src/app/app-core.ts` `drawingsKey`, `src/app/app-data.ts` `checkAlerts`/`switchSymbol`, `ChartBody.svelte`, commit a73c5f3 ("one indicator list for all symbols as before") |
| Do non-MT5 data sources need multi-symbol support too? | They already have it: watchlist and Dashboard work the same for Demo (Binance) and Android VCG. The new broker-list picker is **MT5 only**, because only MT5 has a broker catalog. With another source the add box stays free text, exactly as now. | Code: `src/pages/dashboard/feeds.ts` `request()` (demo / ref / vcg), `src/platform/bridge.ts` `addSymbol`, `src/platform/flags.ts` |
| Stored data | No stored shape changes. Watchlist names stay upper-case in `settings.json` `symbols`, and new chart widgets use the existing `dash.layout` widget shape. So no migration code is added. Upgrade tests (unit + UI) prove that v3.0.0 data loads unchanged. | Code: `src/main/settings-migrate.ts`, `model.svelte.ts` |
| Name resolution for symbols outside Market Watch | Market Watch answer first, exactly as `resolve()` does today. The catalog is tried only when Market Watch has no match. Existing users keep the same broker names. | Code: `src/main/mt5.ts` `resolve`, test `resolve maps watchlist names to broker MT5 names` |
| Base branch | Kept `feat/price-tracker-app` (6dfb195), as the user confirmed. After setup, `origin/feat/v3-fixes` moved 2 small commits ahead (b9ab142: title-bar click fix, touches `tests/ui/run.js` +2 lines and adds `tests/ui/titlebar-scenario.js`). That is not a different live line, so I did not switch. The finalize/merge step should expect a trivial overlap in `tests/ui/run.js`. | `git log 6dfb195..origin/feat/v3-fixes` |

## Items

- [ ] 1. **EA 1.09: list every broker symbol (read-only).** Bump `#property version` to "1.09" and the hello `"build":109`, add the `"syms"` cap, and add `SYMS|id`. `SendSymbols` sends `SymbolsTotal(false)` entries `[name, description, path]` in chunks of 200 as `{"t":"syms","id","n","done","list"}`, with an `EscTxt` helper. Update the two tests that pin build 108.
      Files: `mt5/PriceTrackerBridge.mq5`, `tests/unit/ea-update.test.js`, `tests/unit/mt5-drawings.test.js`
      Verify: `npm test`: ea-update and mt5-drawings pass with 109. The EA cannot be compiled here (no MetaEditor), so this is listed for live verification.

- [ ] 2. **Protocol + pure catalog module.** Add the `syms` message, the `SYMS` command and `supportsSymbols(caps)` to `src/core/mt5-protocol.ts`. Create `src/core/symbol-catalog.ts` (`CatalogEntry`, `SymbolCatalog`, `fromWire`, `groupOf`, `ALIASES`, `QUICK`, `searchCatalog`) and add `'symbol-catalog'` to `NODE_ONLY` in `scripts/build-core.mjs`. New `tests/unit/symbol-catalog.test.js`. Depends on nothing.
      Files: `src/core/mt5-protocol.ts`, `src/core/symbol-catalog.ts` (new), `scripts/build-core.mjs`, `tests/unit/symbol-catalog.test.js` (new)
      Verify: `npm test`: symbol-catalog tests pass (น้ำมัน → USOIL/UKOIL first, เงิน/silver → XAG first, ดอลลาร์ → USDX first).

- [ ] 3. **Bridge + IPC.** In `src/main/mt5.ts`: `resolveWith` (Market Watch first, then catalog). Per-bridge catalog state. Send SYMS on hello when the cap is present. Collect the chunks. When the list is complete, re-WATCH (only if the list changed) and re-request chart slots whose resolved name changed. Add the Market Watch 5000-limit hint on `unknown`, `symbols()`, and `status().catalog`. Add `catalog?` to `Mt5Status`, the `'mt5-symbols'` channel (ipc.ts, main.ts handler, preload `mt5Symbols`), and new fake-EA tests in `tests/unit/mt5.test.js`. Depends on 2.
      Files: `src/main/mt5.ts`, `src/main/types.ts`, `src/main/ipc.ts`, `src/main/main.ts`, `src/main/preload.ts`, `tests/unit/mt5.test.js`
      Verify: `npm run typecheck` clean; `npm test`: all pass, including the new catalog, old-EA and resolveWith tests.

- [ ] 4. **Symbol picker in the watchlist.** New `src/ui/tabs/SymbolPicker.svelte`: a popup under `#add-input` with a source line, the Thai quick chips and searchable broker rows. A pick goes through `form.requestSubmit()`, so the existing duplicate check and add path still apply. `mountSymbolPicker` goes in `market-view.ts` and is wired in `app-data.ts` (MT5 only). Styles go in `side-panel.css`. Depends on 2 and 3.
      Files: `src/ui/tabs/SymbolPicker.svelte` (new), `src/ui/tabs/market-view.ts`, `src/app/app-data.ts`, `src/ui/tabs/side-panel.css`
      Verify: `npm run typecheck` clean; UI checks in item 7.

- [ ] 5. **Watchlist → separate chart.** Add a `data-act="chart"` button per row in `Watchlist.svelte` (`api.chart`). Add `wlApi.chart` in `app-data.ts`. Add `DASH.addChart(sym)` in `src/pages/dashboard/index.ts`: no duplicate widget, a toast at `MAX`, open the Dashboard, then add a chart widget with `{ symbol, tf: S.tf }`. Add the `.wl-ch` style in `side-panel.css` / `style.css`. Depends on nothing in 1–4 (independent), but do it after 4 to keep one UI commit.
      Files: `src/ui/tabs/Watchlist.svelte`, `src/ui/tabs/market-view.ts`, `src/app/app-data.ts`, `src/pages/dashboard/index.ts`, `src/ui/tabs/side-panel.css`, `style.css`
      Verify: `npm run typecheck` clean; existing dashboard + side-panel UI checks still pass (item 7).

- [ ] 6. **Dashboard widget settings use the catalog.** In `Pop.svelte`, `symList` becomes `$state` and merges `vcg.mt5Symbols()` names, with descriptions as datalist labels. Depends on 3.
      Files: `src/pages/dashboard/Pop.svelte`
      Verify: `npm run typecheck` clean.

- [ ] 7. **Tests + screenshots.** Mock `'mt5-symbols'` in `tests/ui/run.js` and wire the new `tests/ui/multi-symbol-scenario.js` after the side-panel scenario. Part A covers the picker, chips, add, keyboard pick, duplicate, 5-row watchlist with prices, remove, row → main chart, Market Watch fallback text, no picker for Demo, separate charts with their own slots/candles, no duplicate widget, and the 6-chart limit. Part B loads old saved data in a seeded fresh window (old `dash.layout`, alerts, drawings) and adds a chart. Add `tests/unit/upgrade-multi-symbol.test.js` (v3.0.0 `settings.json` symbols unchanged, `changed === false`). Copy the screenshots. Depends on 1–6.
      Files: `tests/ui/run.js`, `tests/ui/multi-symbol-scenario.js` (new), `tests/unit/upgrade-multi-symbol.test.js` (new)
      Verify: `npm run typecheck`; `npm test` (fail 0); `npm run test:ui`: all `multi-symbol:` checks ok, and the only failure allowed is the pre-existing clipboard check `pine: … Copy puts it on the clipboard`. Then `cp tests/ui/out/multi-symbol-*.png /Users/anuwat.t/_private/trader-tacking/.agents/tasks/multi-symbol/screenshots/` and view the PNGs.

Commit per FEAT locally (FEAT-001 = items 1–3, FEAT-002 = items 4–7). Never push.

## Only verifiable against a live MT5 / Brex Capital connection

- The EA compiles in MetaEditor, and the auto-update replaces build 108 with 109 (`ea-update.ts` copy + compile).
- `SymbolsTotal(false)` on Brex returns the real list, and what Brex names oil, the dollar index and silver (e.g. `USOIL…`, `USDX…`, `XAGUSD…` with the Brex suffix). Also whether the descriptions match the Thai shortcuts.
- `WATCH` → `SymbolSelect` succeeds for symbols that were not in Market Watch, and ticks arrive. The 5000 Market Watch limit hint can appear.
- Transfer time and size of the catalog for a large broker list (chunks of 200), and that the first prices are not delayed.

## Digest

Commands (verified on the base today, in the worktree):
- `npm run typecheck` → `svelte-check found 0 errors and 0 warnings`.
- `npm test` (runs `build:core` first) → `# tests 234 / # pass 234 / # fail 0`.
- `npm run test:ui` → `286/287 passed`. The only FAIL is `pine: modal shows a v6 script with lines/labels + Thai/English steps; Copy puts it on the clipboard`, a known flaky check that reads the shared macOS clipboard (see commit a73c5f3 message). It also fails on the base. It takes about 5 minutes; run it in the background (`nohup … > /tmp/ms-ui.log 2>&1 &`).

Files:
- `mt5/PriceTrackerBridge.mq5`: `#property version "1.08"` (line ~26). The hello `StringFormat("{\"t\":\"hello\",\"v\":3,\"build\":108,\"caps\":[\"pos\",\"deals\",\"balance\",\"acct\",\"draw\"],…` is in `EnsureConnected()`. `HandleCommand(string line)` dispatches `PING/WATCH/HIST/POS/DEALS/OBJ/OBJSYNC/OBJCLR/SUB` and has the command doc comment block above it. `Esc(string s)` escapes `\` and `"`. `SendLine(string s)` returns false on a send error. `MarketWatchJson()` = `SymbolsTotal(true)` capped at 300. Covered by: `tests/unit/ea-update.test.js` line ~7 (`assert.equal(b, 108)`) and `tests/unit/mt5-drawings.test.js` line ~85 (`bundledBuild(src), 108`, regex `\"build\":108`, `\"draw\"`).
- `src/core/mt5-protocol.ts`: `EAMessage` union, `parseEAMessage` allow-list `['hello','tick','bars','bar','pos','deals','err','unknown','objs','pong']`, `EACommand` and `EA_COMMANDS`, `isReadOnlyCommand`. Covered by mt5 tests.
- `src/core/ea-version.ts`: `bundledBuild` reads `#property version "X.YY"` → X*100+YY. No change.
- `scripts/build-core.mjs`: `NODE_ONLY = ['ea-version', 'mt5-protocol', …, 'layout']` → gen/<name>.js (CJS).
- `src/main/mt5.ts`: `createBridge(id)` with `st` state (`reqId`, `pending`, `last`, `unknown`, `dealWait`/`objWait` waiter maps). `handle(line)` switch: `hello` sets `st.info`, calls `watch(k.symbols())` and resends `Object.values(st.last).forEach(request)`. `tick` emits quotes for `m.s` plus aliases. `unknown` logs the suffix hint. `res = (sym) => resolve(sym, st.info ? st.info.symbols : [])`. `request(o)` sends `HIST|rid|res(sym)|TF|limit|to` and `SUB` when `o.inclusive`. `watch(symbols)` clears `unknown`/`alias` and always sends `WATCH|…`. `status()` builds `Mt5Status`. Exported `resolve(symIn, list)` (exact → case-insensitive → shortest alnum prefix) and `createBridge`. Covered by `tests/unit/mt5.test.js` (fake EA pattern, `resolve maps watchlist names…`), `tests/unit/mt5-accounts.test.js`, `tests/unit/mt5-drawings.test.js`.
- `src/main/types.ts`: `interface Mt5Status { listening; connected; broker; server; symbols; eaVersion; eaBuild; unknown; port; lastTick; login?; currency?; company?; offset? }`.
- `src/main/ipc.ts`: `InvokeMap` (e.g. `'mt5-deals': [[from, to?, account?], Deal[]]`).
- `src/main/main.ts`: `handle('mt5-deals', (_e, from, to, account) => (account ? bridgeOf(account) : prim()).deals(from, to));` at line ~550. `bridgeOf(id)` returns the account's bridge or `idle`. `addSymbol` upper-cases and stores in `settings.symbols`. No change there.
- `src/main/preload.ts`: `mt5Deals: (from, to?, account?) => invoke('mt5-deals', from, to, account),` (line ~80).
- `src/main/settings-migrate.ts`: `applySavedSettings(defaults, s)` → `{ settings, changed, vcgRemoved }`. No change. Covered by `tests/unit/upgrade-v2.16.3.test.js` (`bundle()` + `DEFAULTS()` helpers at the top).
- `src/app/app-data.ts`: `$('add-form').onsubmit` (line ~186) upper-cases, runs `duplicateOf`, then `vcg.addSymbol(s)` and `switchSymbol(s)`. `const wlApi = { pick, rm, star, fmt }` (line ~181). Imports `pages` from '../pages/registry' and `chartAccount` from './accounts'. Covered by `tests/ui/side-panel-scenario.js`.
- `src/ui/tabs/market-view.ts`: `wlView`, `wlMeta`, `duplicateOf(sym, symbols)`, `showWatchlist(snap, api)` mounts Watchlist once, `sameSymbol(a, b)`.
- `src/ui/tabs/Watchlist.svelte`: `api: { pick; rm; star; fmt }`. The last `<td>` holds the `x` button `data-act="rm"`. `Icon` with `bare`.
- `src/ui/tabs/side-panel.css` line ~32–33: `#wl .star, #wl .x {…}` and the hover rules. `style.css` line ~95: `#wl .x, #wl .star { background: none; border: none; … }`.
- `src/pages/dashboard/index.ts`: `DASH` IIFE with `add(type, opts)` (push, save, flushSync, scroll + `.flash`, toast `เพิ่ม … แล้ว`), `open()`, `close()`, `ensure = lazyMount(...)`. The returned object `{ open, close, onMsg, add, remove, layout, isOpen, feeds, setEdit, isActive, cfg, PRESETS, TYPES }`. Covered by the run.js dashboard block (lines ~767–810).
- `src/pages/dashboard/model.svelte.ts`: `MAX = 6`, `TYPES.chart.opts = { symbol: S.symbol, tf: 3 }`, `mk`, `PRESETS['ทองคำ']` (4 charts: XAUUSD tf3, XAUUSD tf2, EURUSD tf3, BTCUSD tf3 + quotes/sessions/news). `dash.layout` = `{ cur, layouts }`.
- `src/pages/dashboard/Pop.svelte`: `const symList = [...new Set([...S.symbols, ...connStatus.mt5.symbols, 'XAUUSD', …])]` and `<datalist id="dash-syms">`.
- `tests/ui/run.js`: mocks at lines ~60–90 (`ipcMain.handle('mt5-deals', () => [])`, `ipcMain.on` no-ops for add/remove-symbol). `open()` gives `{ w, js, send, shot, errs }`, and `shot` writes `tests/ui/out/<name>.png`. Scenarios are required at lines ~451, 812–816, 1091–1096 (`side-panel-scenario` at ~1093). `walk(n, sec, start, vol, seed)` makes candles.
- `tests/ui/upgrade-scenario.js`: `boot(seed)` opens a fresh-partition BrowserWindow, seeds localStorage on a blank file:// page, loads `dist-renderer/index.html`, and sends status/chart. `tests/fixtures/v2.16.3/localStorage.json` has `alerts` and `drawings:XAUUSD`.
