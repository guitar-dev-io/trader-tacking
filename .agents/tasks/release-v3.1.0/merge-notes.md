# release-v3.1.0 merge notes

Method: cherry-pick of 6dfb195..feat/multi-symbol onto origin/feat/v3-fixes (ad18a90), linear history.
03d9a69 ("integration check", message-only, no file changes) became empty and was skipped.

## Conflicts
| Commit | File | v3-fixes side | multi-symbol side | Resolution |
|---|---|---|---|---|
| 02d7f9f | scripts/build-core.mjs (NODE_ONLY) | added 'candles', 'drawing-ops' | added 'symbol-catalog' | union of all three |
| 11c9f0a | src/pages/dashboard/index.ts (DASH API return) | feeds() reports `min` (BTCUSD zero-bar fix) | exports `addChart` | kept `addChart` and the `min` feeds() |
| 11c9f0a | tests/ui/run.js | titlebar-scenario call | multi-symbol-scenario call | kept both, in that order |
| a54c23f | scripts/build-core.mjs (NODE_ONLY) | list from above | added 'mt5-trade' | union, ends `..., 'symbol-catalog', 'mt5-trade'` |
Other commits (93d0640, 82be1f9) applied cleanly (82be1f9 auto-merged tests/ui/run.js).

## Preserved v3-fixes items, how verified
Files for most items were not touched by the 6 cherry-picked commits (`git diff ad18a90 HEAD --stat` shows no change to LICENSE, src/app/calendar-source.ts, src/chart/widget-drawings.ts, src/core/candles.ts, tests/ui/titlebar-scenario.js, tests/ui/zero-bars-scenario.js).
- #journal-btn "ผลการเทรด": src/pages/journal/index.ts:115-116 (id, title, tb-lbl text).
- #dash-btn "แดชบอร์ด": src/pages/dashboard/index.ts:115 (id, tb-lbl).
- #sym-title shrink: style.css:44 (min-width:0; overflow:hidden).
- title-bar click fix: tests/ui/titlebar-scenario.js present and still wired in tests/ui/run.js:1114.
- Drawings on dashboard widgets: src/chart/widget-drawings.ts present, unchanged; drawings-scenario.dashboard wired at run.js:829.
- Hide/show drawings: "แสดงที่ซ่อนไว้" in widget-drawings.ts and dashboard.css (.dash-drawvis).
- BTCUSD zero-bar fix: src/core/candles.ts unchanged; zero-bars-scenario wired at run.js:827; feeds() `min` kept.
- Layout button: index.html:77 #layout-btn.
- Forex Factory opt-in off by default: src/app/calendar-source.ts unchanged (header says off by default, restricted: true).
- LICENSE: no diff vs ad18a90.

## Build check
`npm ci` then `npm run typecheck`: tsc x2 and svelte-check, 0 errors, 0 warnings. Full test run left to a later step.
