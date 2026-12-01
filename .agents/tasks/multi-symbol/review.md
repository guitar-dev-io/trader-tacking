# Broker symbol picker and per-symbol dashboard charts for MT5 (review pass 2)

The change lets the user pick any symbol the MT5 broker offers, not only the ones already in Market Watch. Oil, the US dollar index and silver are the main targets. EA 1.09 answers a new read-only `SYMS` command with every symbol of the account (name, description, path) in 200-row chunks, and the bridge uses that list as a fallback when a name doesn't resolve in Market Watch. The watchlist add box gets a picker with Thai quick chips (น้ำมัน / ดอลลาร์ / เงิน (Silver) / ทองคำ). Each watchlist row gets a "เปิดกราฟแยก" button that adds the symbol as its own Dashboard chart widget, up to the existing 6-chart limit. Commit 321485f fixes all four findings from pass 1, and this pass found no new blocking concern.

Watch for: the EA has not been compiled, and its real `SymbolsTotal(false)` output on Brex has not been seen. Both still need the live check that the plan lists (**confirmed** as untested here).

**Verdict**: APPROVED

## High-level view

The EA and the protocol move together. `#property version "1.09"` matches the hello `"build":109`, and the hello carries the new `syms` cap. The bridge sends `SYMS` only when that cap is present, so an EA at 1.08 or older gets the same commands as before, and the picker falls back to the Market Watch names with a Thai hint to update the EA. Market Watch resolution still runs first, so existing users keep the same broker names.

The picker sits on the existing add path. A pick fills the input and submits the form, so the upper-casing and the duplicate check still run, and stored names keep the v3.0.0 upper-case form. The picker now reads the primary account's catalog, which is the account that quotes the watchlist. With Demo or Android VCG the add box stays free text. Ranking now strips the lower-case broker suffix from both the name and the last path segment, so the น้ำมัน chip lists only `USOILbrex.` and `UKOILbrex.`, and the updated screenshot shows exactly that.

Separate charts reuse the Dashboard grid and its 6 live-feed slots. The button opens the existing widget when that symbol already has a chart. At the limit it shows a Thai toast, unless the new chart would share a feed that is already live. Widget settings offer the broker list of the widget's own account, with descriptions as datalist labels.

Old data is covered. A unit test loads v3.0.0 `settings.json` with `changed === false`, and a UI scenario loads an old `dash.layout`, alerts and drawings, then adds a chart. The recorded results after the fix commit are typecheck clean, `npm test` 244/244 and `test:ui` 301/302. The only failure is the known flaky pine clipboard check, which also fails on the base. All three screenshots exist and match the described behavior. UI text is Thai, apart from product terms (symbol, Market Watch, EA, widget) that the app already writes in English.

<details>
<summary>Issues (2)</summary>

1. **EA 1.09 not compiled, Brex catalog not seen** (non-blocking): MetaEditor isn't available here, so the `EscTxt` loop, `SendSymbols` and the auto-update from build 108 to 109 are unverified. Run the plan's live checklist on Brex: compile, confirm the hello shows build 109, and check that the oil, USDX and XAG names and descriptions match the chips.
2. **Chart-limit check is still an estimate** (non-blocking, likely, low impact): `addChart` counts widget keys instead of asking `feeds`, and the shared-feed exemption only matches a widget with no `acc`. A bounce widget pinned to an account still blocks a chart that would share its symbol and TF. Use `feeds`/`freeSlot()` directly if this case shows up.

</details>

<details><summary>Details</summary>

### Pass 1 findings and their fixes

The oil-chip defect is fixed in `searchCatalog`: the path's last segment goes through the same suffix strip as the name (`Indices\USDXbrex.` becomes `INDICES\USDX`), so the `XBR` alias no longer matches the dollar index. The unit test now asserts that neither `น้ำมัน` nor `oil` returns a `USDX` row, and the UI check requires the rows to be exactly `["USOILbrex.","UKOILbrex."]`.

The watchlist picker calls `vcg.mt5Symbols()` without an account. In `main.ts`, `bridgeOf()` with no id picks the primary account through `ACC.pickAccount`, so the picker lists the names that the watchlist's quoting account has. `Pop.svelte` now passes the widget's `o.acc`, and an empty value also falls back to the primary account.

`EscTxt` in the EA now replaces every character below 0x20 with a space after `Esc`, so a broker description with a stray control byte can no longer break a `SYMS` chunk.

`addChart` lets a chart through at the limit when `${sym}|${S.tf}|` is already among the live keys. This only applies to bounce widgets, because a chart widget on the same symbol is opened and flashed before the count runs. The exemption key ends in `|` (no account), so a bounce widget with an `acc` doesn't count as shared (issue 2).

### Test coverage

Covered: chunked `SYMS` with a re-WATCH and a HIST re-request using the broker name, an old EA without `SYMS` plus the Market Watch fallback, `resolveWith` order, Thai and English aliases including the no-USDX oil assertion, the v3.0.0 settings load, the UI picker flow (chips, keyboard pick, duplicate), the 5-row watchlist with prices, separate chart widgets with their own slots, the 6-chart toast, and the old-layout upgrade window. Not tested: a malformed or never-finished `SYMS` stream, the multi-account picker and Pop account choice, and the shared-feed exemption at the limit.

</details>

<details>
<summary>File map</summary>

- `mt5/PriceTrackerBridge.mq5`: version 1.09 / build 109, `syms` cap, `SYMS` handler, `SendSymbols`, `EscTxt` (all control characters)
- `src/core/mt5-protocol.ts`: `syms` message, `SYMS` command, `supportsSymbols`
- `src/core/symbol-catalog.ts` (new): wire parsing, groups, Thai aliases, quick chips, search with suffix strip on name and path
- `scripts/build-core.mjs`: builds `symbol-catalog` for Node tests
- `src/main/mt5.ts`: catalog state, `resolveWith`, `WATCH` dedupe, re-requests, `symbols()`, `status().catalog`, Market Watch limit hint
- `src/main/{types,ipc,main,preload}.ts`: `catalog` status field, `mt5-symbols` channel
- `src/ui/tabs/SymbolPicker.svelte` (new), `market-view.ts`, `side-panel.css`: picker popup
- `src/ui/tabs/Watchlist.svelte`, `style.css`: per-row chart button
- `src/app/app-data.ts`: picker wiring (primary account), `wlApi.chart`
- `src/pages/dashboard/index.ts`: `addChart`, `flashWidget`, shared-feed exemption
- `src/pages/dashboard/Pop.svelte`: broker list of the widget's account in the symbol datalist
- `tests/unit/*`, `tests/ui/multi-symbol-scenario.js`, `tests/ui/run.js`: build 109 pins, catalog/bridge/upgrade tests, UI scenario and mock

Full diff: `git -C /Users/anuwat.t/_private/trader-tacking/.worktrees/multi-symbol diff 6dfb195...HEAD`

</details>
