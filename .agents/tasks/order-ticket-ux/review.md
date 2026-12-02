# Order ticket redesign: side/type buttons, lot stepper, folded multi-order

The order ticket in `OrderTicket.svelte` changes from a dense multi-column grid to a single-column stack. Direction and order type are now segmented buttons. Lot has a −/+ stepper with preset chips. SL and TP sit side by side with "(ราคา)" hints. Multi-order is folded into a `<details>` block. The send button is coloured by side and labelled "Buy XAUUSD · ตรวจและส่ง…". The diff touches only the Svelte component and one UI test line. Validation (`built`/`problem`), the `go` handler, the confirmation dialog path, the LIVE/DEMO badge, the disclaimer and the `show` gating are unchanged. The EA and bridge are untouched. The commit records typecheck 0 errors, 282/282 unit tests, and UI tests passing except one pre-existing pine clipboard failure.

Watch for: the multi-order block collapses while the user edits it (likely); the stepper's step size is inconsistent at 1 and 0.1 (confirmed, minor).

**Verdict**: APPROVED

## High-level view

The redesign is presentation only. Every control still writes the same form state, and the preview, limit errors and `ui.trading.open(...)` call are unchanged, so the 10 lot and 20 order limits and the mandatory confirmation dialog stay in force. The stepper clamps to MAX_LOTS but the text validation still backs it up.

The one test edit swaps a select value change for a click on the Limit segment, which is required by the new control and keeps the same coverage.

The multi-order `<details>` auto-opens when n ≠ 1 and is bound only through that expression, so it closes again when n is set back to 1. The after screenshot looks dimmed, probably a capture artefact. Phone layout is covered only by the single-column design and was not separately shown.

<details>
<summary>Issues (3)</summary>

1. **Multi-order block collapses mid-edit** (likely) — `open={nz(f.n) !== 1 || undefined}` removes the attribute when n returns to 1, so the n and step inputs vanish while the user is editing them. Make the open state sticky, for example with a local `bind:open` flag set once n ≠ 1.
2. **Stepper boundary behaviour** (confirmed, minor) — `bump` picks the step from the current value, so −1 from 1 gives 0.01 (clamped) and −1 from 0.1 gives 0.01. Use the step below the boundary when decrementing.
3. **After screenshot looks dimmed** (possible) — confirm that no overlay was present at capture, and that the phone layout was checked.

</details>

<details>
<summary>Details</summary>

## Collapsing multi-order block

The `<details>` element's `open` is driven only by `nz(f.n) !== 1`. A user who opens it manually and enters 3 keeps it open. Typing 1 again, or clearing and retyping, flips it closed and hides the focused input. There is no safety impact, because the hidden values still feed the preview, which stays visible, and the confirmation. The only cost is usability.

## Lot stepper

`bump` clamps to [0.01, MAX_LOTS] and rounds to two decimals. Step size depends on the current value: 0.01 below 0.1, 0.1 up to 1, 1 from 1 up. Decrementing from exactly 0.1 or 1 therefore jumps to the floor instead of the previous step. The cap never exceeds the limit, and typed values above 10 still hit the inline error and disable send.

</details>

<details>
<summary>File map</summary>

- `src/ui/trade/OrderTicket.svelte`: new markup and styles
- `tests/ui/trading-scenario.js`: clicks the Limit segment instead of setting a select

Full diff: `git diff 309e4d9...HEAD` in `.worktrees/order-ticket-ux`.

</details>
