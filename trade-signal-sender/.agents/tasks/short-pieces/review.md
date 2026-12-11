# Short single-piece quick messages with client-held order context

Quick mode now accepts one short piece per send (`b 47`, `s 47`, `เติม 45`/`add 45`, `sl 35`, `tp 60`). Each piece goes to Telegram and Discord as its own short message with a header (side and symbol), the Bangkok date/time, and one line for that piece. The server stays stateless. The browser keeps the current order in localStorage, sends it as `context` on every request, and replaces it with the `context` the server returns after a send that succeeds in both rooms. The server validates each piece against that context. The input clears and refocuses after a send, and a reset (the "ออเดอร์ใหม่" button, or typing `ใหม่`/`new`/`reset`) clears the order.

Watch for: after a send that reaches only one room, the context is not advanced, so resending posts a duplicate piece to the room that already got it (confirmed, documented trade-off). A later commit (98d8928) adds multi-line input, which the task did not ask for (confirmed).

**Verdict**: APPROVED

## High-level view

Validation lives in the server (`parsePiece`, `validateContext`, `applyPiece` in `functions/api/send.js`). The client only stores and echoes the order. Add points must lie between entry and SL, SL must be on the correct side and beyond every add point, and TP must be opposite to SL. A piece sent with no order, including an SL before any entry, gets a clear error and sends nothing. Pieces are checked before the existing full one-line parser, so full lines, passcode and destination handling are unchanged.

The coder's recorded result is `npm test -> all tests passed` for both commits. I did not re-run the suites. The new tests use the existing mocked fetch and fixed clock. They cover the user's exact sequence (b 47, เติม 45, เติม 40, sl 35), tp, SL moves, SELL mirrors, no-context errors, ordering and bounds errors, a tampered context, passcode and destination rules, and the button/text side conflict. The README has a short-piece section with the user's examples.

<details>
<summary>Issues (3)</summary>

1. **Partial-send divergence** — if only one room accepts a piece, the client keeps the old context and the input, so a resend duplicates the message in the room that already got it. Consider a per-room retry or a warning (non-blocking, likely).
2. **Unrequested multi-line mode** — commit 98d8928 adds `applyLines`, switches the input to a textarea and changes Enter handling. It is tested and documented but outside the requested scope. Confirm it is wanted (non-blocking, confirmed).
3. **Context only partly validated** — `validateContext` does not check that the client's sl/tp/add are consistent with the side. A tampered context can only affect the sender's own messages, so this is low risk (non-blocking, possible).

</details>

<details>
<summary>Details</summary>

### Stateless server, client-held order

The client sends `context` and the server returns the updated one on every successful send, including full one-line messages, which now also set the current order. A bad context returns 400 with a message to press "ออเดอร์ใหม่". The context is untrusted input. It is validated for side, symbol format, positive entry, add-point count (max 5) and numeric sl/tp, but not for sl/tp/add ordering against the side. Because the context only shapes the sender's own message and the passcode gate is unchanged, this is a low risk.

### Partial delivery

On a 502 where only one of Telegram/Discord succeeded, the context is not advanced and the input is kept so the user can retry. This is safe against a lost piece but duplicates the piece in the room that succeeded. The README says the input is kept "if both rooms fail". The code also keeps it when only one fails, so the wording is slightly narrower than the behavior.

### Multi-line mode (98d8928)

The latest commit adds multi-line input with one piece per line, and an `applyLines` helper that requires an entry first and an SL, and sorts add points. It changes Enter to Shift+Enter handling. It is not part of this task, and it does not weaken the single-piece path. The tests and README were updated for it.

</details>

<details>
<summary>File map</summary>

All changes are inside `trade-signal-sender/`. Full diff: `git show d7a7833 98d8928`.

- `functions/api/send.js`: piece parser, context validation, piece application, response `context`
- `public/index.html`: symbol field, order status bar, reset button, context storage, clear and refocus
- `test/send.test.mjs`: piece tests with mocked fetch and fixed clock
- `README.md`: short-piece flow section with the user's examples

</details>
