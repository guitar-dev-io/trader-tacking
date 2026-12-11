# Trade UX branch comparison (order-ticket-ux, ptapp-trade-ux, trade-ux)

Main = c3b2f6a (v3.2.1 + "update package"). All commands were read-only (`git diff`, `git merge-tree --write-tree`).

## Summary

- **trade-ux and ptapp-trade-ux are the same work.** `ptapp-trade-ux` (cce8090) is `trade-ux` (d626e41 + a3508a2) squashed and rebased onto a newer base. The 11 changed files and the added/removed lines are identical. Merging either into main gives the same tree (`739217de…`). Keep `ptapp-trade-ux`, drop `trade-ux`.
- **order-ticket-ux is a different, smaller change.** It restyles the existing form-style `OrderTicket.svelte` (2 files, +69/-23). It adds no partial close, docked bar or row details.
- **Overlap:** only `src/ui/trade/OrderTicket.svelte` and `tests/ui/trading-scenario.js`. The two designs contradict each other. ptapp-trade-ux replaces the form with a docked one-row bar, and order-ticket-ux makes the form friendlier.
- **Conflicts:** each branch merges into main cleanly. `order-ticket-ux` + `ptapp-trade-ux` conflict in `OrderTicket.svelte` and `tests/ui/trading-scenario.js`.
- **Main has none of this.** Main still has the old form ticket and the bulk-close bar. It has no `closePart`/`closePct`.
- **Nothing in ptapp-trade-ux or trade-ux is missing from order-ticket-ux's side, or the reverse, except in the one overlapping file.** ptapp-trade-ux is a strict superset in scope. order-ticket-ux has a few UI ideas that ptapp-trade-ux's bar lacks (see below).

## Evidence

### Divergence

| branch | commits | date | behind main | merge-base | merges into main |
|---|---|---|---|---|---|
| order-ticket-ux | b337383 | 2026-12-02 | 6 | recent | clean |
| ptapp-trade-ux | cce8090 | 2026-12-02 | 17 | 40864cd | clean |
| trade-ux | a3508a2, d626e41 | 2026-12-01 | 40 | 82be1f9 | clean |

- `git diff main trade-ux` shows 266 files changed, because the branch is old. `git diff main...trade-ux` (the branch's own work) is 11 files, +273/-78. This is the same as ptapp-trade-ux.
- `trade-ux` is not an ancestor of `ptapp-trade-ux`: the commit was recreated, not merged.

### Feature list

**order-ticket-ux** (b337383): `src/ui/trade/OrderTicket.svelte`, `tests/ui/trading-scenario.js` (one-line change).
- Buy/Sell segmented buttons.
- Market/Limit/Stop segmented control, with a hint per type (`typeHint`).
- Lot stepper (`bump`) and chips (`LOTS = 0.01…1`).
- Multi-order section folded in `<details class="ot-multi">`.
- Send button coloured by side (`.ot-send.buy/.sell`).
- Live Bid/Ask line.
- Entry price placeholder taken from `ref`.

**ptapp-trade-ux / trade-ux** (the same 11 files):
- `src/ui/trade/OrderTicket.svelte`: docked one-row order bar (`variant: 'bar' | 'panel'`). It has symbol, lot, SL, TP, SELL/BUY buttons with live bid/ask, a DEMO/LIVE badge, an "options" area (type, price, number of orders, spacing), and a fold state stored in localStorage `ptOrderBarFolded`. `build(side)` and `problemOf(side)` validate both directions. The mobile layout keeps a panel form.
- `index.html`: +2 lines, which mount the bar under the chart.
- Partial close:
  - `src/app/trading.ts`: `closePart(ticket, volume)` and `closePct(ticket, pct)`, which round down to the lot step.
  - `src/core/mt5-trade.ts`: `checkLotSpec(v, vmin, vstep)`. `CloseItem` gains `vmin`/`vstep`.
  - `src/app/positions.ts`, `src/core/mt5-protocol.ts`, `mt5/PriceTrackerBridge.mq5`: carry the symbol's min lot and lot step. **The EA file changed, so users must reinstall or recompile the EA for exact lot-spec checks.** Without it, the check is skipped.
- `src/ui/tabs/Positions.svelte`:
  - One toolbar (`.pos-bar`) that appears only when rows are selected.
  - Per-position "ปิดบางส่วน" row: 25/50/75% buttons and a lot input.
  - A detail row per position: SL/TP price, ticket, open time, swap. This is the a3508a2 content.
- Tests: `tests/unit/mt5-trade.test.js` (+17), `tests/ui/trading-scenario.js` (+86), `tests/ui/run.js`.

### Overlap and unique features

| feature | order-ticket-ux | ptapp-trade-ux = trade-ux |
|---|---|---|
| Docked order bar | no | yes |
| One-click SELL/BUY with bid/ask | partly (side buttons plus a send button) | yes |
| Partial close, lot-spec check, EA change | no | yes |
| One selection toolbar, position row details | no | yes |
| Lot stepper and chips | yes | no |
| Type hint text (Buy Limit and so on) | yes | no |
| Folded multi-order | yes (`<details>`) | yes (behind "ตัวเลือก") |
| Fold the whole bar and remember it | no | yes |

### Merge checks (`git merge-tree --write-tree --name-only`)

- main + order-ticket-ux: clean (`63afb88…`).
- main + ptapp-trade-ux, main + trade-ux: clean, same tree (`739217d…`).
- order-ticket-ux + ptapp-trade-ux: CONFLICT in `src/ui/trade/OrderTicket.svelte` and `tests/ui/trading-scenario.js`. Other conflicts reported in `tests/ui/run.js` and `tests/unit/mt5-trade-bridge.test.js` came from the merge-base differing, not from the branches' own edits.

### Main's current state

`git log main -- src/ui/trade/OrderTicket.svelte` stops at the earlier "trading UI - bulk close, SL/TP, order ticket" commit (93d0640). Main's `trading.ts` has no `closePart`. Nothing from these branches is in main.

## Recommendations

1. **Delete or ignore `trade-ux`.** It duplicates `ptapp-trade-ux` and is 40 commits behind. This matches the user's rule "too old, don't merge".
2. **Merge `ptapp-trade-ux` first.** It is the larger feature (partial close, docked bar, row details) and merges cleanly. Run `npm`'s unit tests and the UI scenario (`tests/ui/run.js`) before merging. It needs a new release, and the EA must be reinstalled for the lot-spec check.
3. **Do not merge `order-ticket-ux` as is.** After ptapp-trade-ux lands, it conflicts and mostly styles a form that the bar replaces. If you want its ideas, port them by hand onto the bar's "options" area or the mobile `panel` variant:
   - lot stepper and chips,
   - type hint text,
   - side-coloured send button.
   This is optional. If it matters, rebase `order-ticket-ux` onto the merged main and resolve `OrderTicket.svelte` manually. Otherwise delete the branch.
4. If the user prefers the simpler form ticket and not the bar, the opposite choice is valid: merge only `order-ticket-ux`, which is 2 files and low risk. This gives up partial close and row details, which exist only in ptapp-trade-ux.

Not verified: I did not build or run any tests on these branches (read-only brief).
