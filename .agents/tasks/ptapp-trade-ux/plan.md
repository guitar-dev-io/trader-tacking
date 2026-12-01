# Implementation Plan: port trade-ux onto ptapp-trade-ux

Worktree: `/Users/anuwat.t/_private/trader-tacking/.worktrees/ptapp-trade-ux` (branch `ptapp-trade-ux`, base 40864cd). Use absolute paths or `cd` into it; relative paths land in the parent checkout. Never push, never merge, never touch `feat/price-tracker-app` or `.worktrees/ptapp-merge`. No restructuring of the workflow: this is one coherent change, so the existing implement/review loop runs it.

## Key finding

The base's trading core is not different from the trade-ux parent. `git diff 82be1f9 HEAD` over `src/app/trading.ts`, `src/core/mt5-trade.ts`, `src/ui/trade/*`, `src/ui/tabs/Positions.svelte`, `src/app/positions.ts`, `src/core/mt5-protocol.ts`, `mt5/PriceTrackerBridge.mq5`, `index.html`, `tests/ui/trading-scenario.js`, `tests/unit/mt5-trade.test.js` is empty. The base's only differences from 82be1f9 in the trade area are `src/main/mt5.ts` and `src/ui/overlay.ts`, and the patch touches neither. The merge conflicted because the histories differ, not the content. I ran `git diff 82be1f9 trade-ux -- . > /tmp/tx.patch` (600 lines, 11 files, the two commits d626e41 + a3508a2) in the worktree, and `git apply --check /tmp/tx.patch` passes with no conflicts. So the port is "apply the reference diff on top of the base's own trading files". It is a plain working-tree patch: no merge, no cherry-pick, and the base trading core keeps its structure (the diff only adds to it).

## What each piece needs (base vs. missing)

1. Docked order bar. Base has only `OrderTicket.svelte` as a side-panel form with a direction dropdown, mounted once in `src/app/positions.ts` `ticketPanel()` under `#positions-panel`. Missing: bar variant (`variant: 'bar'|'panel'` prop, SELL/BUY with live bid/ask, options fold for type/price/count/spacing, fold state in localStorage `ptOrderBarFolded`, big DEMO/LIVE badge, warning-styled buttons on LIVE), `<div id="order-bar">` in `index.html` after the chart wrap, and a second mount in `ticketPanel()`. Mobile (`body.mobile`) shows only the panel variant, desktop only the bar. Files: `src/ui/trade/OrderTicket.svelte`, `src/app/positions.ts`, `index.html`. Safety stays in place: `show` still requires `cfg.enabled`; `go(side)` only calls `ui.trading.open` which goes to `request()` and the confirmation window; `validateBatch` (10 lots, 20 orders), exposure, LIVE typed word are untouched.
2. Partial close. Base already has the wire command `CLOSE|ticket|vol` and EA `TradeClose`/`TradeVolume` (min lot, step, max, 10-lot cap, "larger than the position"), plus `validateItem` close branch (>0, 0.01 step, 10 lots, `posVol`). Missing: symbol min lot / lot step on the app side (positions JSON carries neither), the checks against them, and the UI. Add: optional `vmin`/`vstep` on `Position` (`src/core/mt5-protocol.ts`); EA `SymbolMoneyJson` appends `"vmin"` and `"vstep"` read-only (`mt5/PriceTrackerBridge.mq5`, not compiled here); `CloseItem.vmin/vstep` + exported `checkLotSpec(v, vmin, vstep)` called at the end of the close branch of `validateItem`, and `bindToSnapshot` copies `vmin`/`vstep` from the account's position (`src/core/mt5-trade.ts`; the main process `src/main/trade-run.ts` already calls `bindToSnapshot`, so the main-side re-check gets it for free); `closePart(ticket, volume)` and `closePct(ticket, pct)` (25/50/75, rounded down to the lot step) in `src/app/trading.ts`, both through `request()`, exported on the api; per-row partial-close inputs in `Positions.svelte`. Older EA without vmin/vstep: the app check is skipped and the EA still validates.
3. Per-row detail line. Base shows SL loss figure only. Missing: ticket, open time, SL price, TP price ('-' when 0), swap. File: `src/ui/tabs/Positions.svelte` (keep the SL loss figure). No data change: `Position` already has `sl`, `tp`, `swap`, `time`, `ticket`.
4. One toolbar. Base has separate bulk bar buttons. Missing: a single toolbar visible only when rows are selected, with clearer labels (close selected / close all / set TP-SL). File: `src/ui/tabs/Positions.svelte` (handlers `closeSelected`, `closeAll`, `setSltp` unchanged in `trading.ts`).

## Steps

- [ ] 1. Install dependencies in the worktree (it has no `node_modules`).
      Run `npm ci` in the worktree (needs network; if it fails, `ln -s /Users/anuwat.t/_private/trader-tacking/.worktrees/trade-ux/node_modules node_modules` is the fallback, and do not commit it; check `git status` shows no `node_modules`).
      Verify: `npm run typecheck` passes on the untouched base.

- [ ] 2. Record the baseline at 40864cd before changing anything.
      Run `npm test` and `npm run test:ui` and save the output under `/tmp/ptapp-base-*.log`. Note exactly which checks fail (expected: only the 'pine' clipboard one, tests/ui/run.js ~line 1062; its drawings-io check) and the pass counts. This is the evidence for "known failure also fails at base".
      Verify: the logs exist; typecheck and unit tests are green.

- [ ] 3. Apply the reference diff for the source files.
      `git -C /Users/anuwat.t/_private/trader-tacking diff 82be1f9 trade-ux -- index.html mt5/PriceTrackerBridge.mq5 src > /tmp/tx-src.patch`, then in the worktree `git apply --check /tmp/tx-src.patch && git apply /tmp/tx-src.patch`. Changed files: `index.html`, `mt5/PriceTrackerBridge.mq5`, `src/app/positions.ts`, `src/app/trading.ts`, `src/core/mt5-protocol.ts`, `src/core/mt5-trade.ts`, `src/ui/tabs/Positions.svelte`, `src/ui/trade/OrderTicket.svelte`. Then read the result against the checklist below and fix anything the patch does not do. Do not edit `src/main/*`, and do not touch the base's guards.
      Verify: `npm run typecheck` passes (tsc and svelte-check with `--fail-on-warnings`), `npm test` passes.

- [ ] 4. Apply the reference tests.
      `git diff 82be1f9 trade-ux -- tests > /tmp/tx-tests.patch`, `git apply --check`, apply. Files: `tests/unit/mt5-trade.test.js` (partial close: over volume, below min lot, wrong step, no spec = no extra rule, `bindToSnapshot` binds vmin/vstep), `tests/ui/trading-scenario.js` and `tests/ui/run.js` (SELL/BUY go through the confirmation with `mt5Trade` mocked and nothing sent before "ยืนยัน", partial close through confirmation, toolbar visibility, fold, LIVE styling, row detail line with SL/TP set and not set). Read them: if a case below is missing, add it.
      Verify: `npm test` passes with the new tests; `npm run test:ui` passes except the known 'pine' check, and that check failed in step 2 too.

- [ ] 5. Confirm the safety checklist by reading the final code (and by tests where they exist), without changing behavior:
      trading off by default and bar hidden while `cfg.enabled` is false; rules acceptance/notice unchanged (`TERMS_VERSION`, `TRADE_NOTICE` still shown in the bar); BUY/SELL only call `ui.trading.open` (no `vcg.mt5Trade` in `OrderTicket.svelte`); max 10 lots, 20 per bulk, exposure, LIVE typed word, `trade-run.ts` and EA validation unchanged; no secrets in logs; mobile keeps the panel form; only the partial-close/ticket/toolbar UI changed in `Positions.svelte` (git diff of that file shows nothing unrelated to dashboard/journal).
      Verify: `git diff 40864cd --stat` lists only the 11 files above (plus none under `src/main`).

- [ ] 6. Full done check, commit, report.
      Run `npm run typecheck && npm test && npm run test:ui`. Commit all changes on `ptapp-trade-ux` (e.g. `feat: trade UX on the price-tracker-app trading core - docked order bar, partial close, row details, one toolbar`), body notes: ported from trade-ux d626e41 + a3508a2, `.mq5` not compiled (no MetaEditor here; the added `vmin`/`vstep` `StringFormat` has two new `%s` with two matching `Num()` arguments), needs a DEMO test. Do not push. Report `git rev-parse HEAD` and the test counts versus the baseline.

## Tests to add or confirm (from the reference; add any that are missing)

Unit (`tests/unit/mt5-trade.test.js`): partial close larger than the position is refused; below the symbol's min lot refused; not on min + n x step refused (e.g. 0.25 with vmin 0.1 / vstep 0.1); valid partial close accepted; no vmin/vstep = no extra rule (old EA); `bindToSnapshot` copies `posVol`, `vmin`, `vstep`; `validateBatch` carries the error.
UI (`tests/ui/trading-scenario.js`, run through `tests/ui/run.js`, `mt5Trade` mocked, never real orders): bar shown only when trading is on and desktop; SELL and BUY open the confirmation window and `mt5Trade` is not called until "ยืนยัน" (LIVE needs the typed word); direction dropdown gone; options toggle hides/shows type, price, count, spacing; fold persists; LIVE badge and warning style; partial close lot input and 25/50/75 open the confirmation, and a bad size opens it as blocked with the reason; toolbar hidden with no selection and visible with one; row detail line shows ticket, time, SL price, TP price, swap, and '-' for SL/TP not set (add a position with sl=0, tp=0 if the fixture lacks one); the SL loss figure still shows.

## Digest

Build/test commands (from package.json): `npm run typecheck` (tsc -p tsconfig.json, tsc -p tsconfig.tools.json, svelte-check --fail-on-warnings); `npm test` (pretest builds core; `node --test tests/unit/*.test.js`); `npm run test:ui` (build:renderer + build:www + `electron --no-sandbox tests/ui/run.js`). Not run yet: the worktree has no `node_modules`; the base pass counts are unknown until step 2. Reference-reported counts at trade-ux: unit 269/0, ui 354/355 with only 'pine' failing.

| File | Block to change | Covered by |
|---|---|---|
| `src/core/mt5-protocol.ts` | `interface Position` (line ~42-45): add `vmin?`, `vstep?` | unit `mt5-trade.test.js` |
| `src/core/mt5-trade.ts` | `CloseItem` interface; new `checkLotSpec` before `checkTicket`; close branch end of `validateItem` (`return null` -> `return checkLotSpec(...)`); `bindToSnapshot` close branch `{ ...it, posVol: p.vol }` -> add vmin/vstep | unit `mt5-trade.test.js` |
| `src/app/trading.ts` | add `closePart`, `closePct` after `closeSelected`; add both to `api` (line ~149) | `tests/ui/trading-scenario.js` |
| `src/ui/trade/OrderTicket.svelte` | rewrite whole component (83 lines today): `variant` prop, `build(side)`, SELL/BUY, options, fold | `tests/ui/trading-scenario.js` |
| `src/app/positions.ts` | `ticketPanel()` (~line 133): mount panel variant with `props: { variant: 'panel' }`, plus a second mount into `#order-bar` | `tests/ui/trading-scenario.js` |
| `index.html` | add `<div id="order-bar"></div>` before `#bottombar` (~line 90) | `tests/ui/trading-scenario.js` |
| `src/ui/tabs/Positions.svelte` | row detail line, partial close controls, one toolbar | `tests/ui/trading-scenario.js` |
| `mt5/PriceTrackerBridge.mq5` | `SymbolMoneyJson` (~line 478): add `vmin`, `vstep` (cannot be compiled here) | none (no compiler); read only |
| `tests/unit/mt5-trade.test.js`, `tests/ui/trading-scenario.js`, `tests/ui/run.js` | new cases above | themselves |

Verified while planning: `git apply --check` of the whole 600-line reference diff on the base worktree passes; the base `trading.ts`/`mt5-trade.ts`/`OrderTicket.svelte`/`trade-store.ts` were read in full; `src/main/trade-run.ts` calls `bindToSnapshot` then `validateBatch` and `checkExposure`; EA `TradeClose`/`TradeVolume` already enforce position size, min lot, step, max and the 10-lot cap; `body.mobile` is set by the app before mount (`src/app/layout.ts`, `mobile.ts`). Not verified: any build or test result (no `node_modules` yet).
