# Optional SL and send-anything plain text for Trade Signal Sender (pass 2)

SL, entry, side and symbol are now optional on every send path (single line, multi-line, short pieces, multi-field form). Side rules (SL vs entry, add points vs entry/SL, TP vs entry) run only when both compared values are known. Text that is not a trade piece or line is sent as typed to every configured room, with no header or date, and leaves the stored order context untouched. Trade-looking text that breaks a side rule sends nothing and returns the specific rule error. Plain text keeps `allowed_mentions {parse: []}`, the code-block wrapper and the ``` neutralising, and gets a length cap (1992 with Discord, 4096 Telegram only) with a Thai note. Passcode, optional-room and destination logic are untouched, and the coder reports `npm test` passing with mocked fetch and no deploy.

Pass 1 findings are resolved: side words need a price to count as a trade (`long term`, `buy the dip`, `b` are plain), all-piece multi-line text such as `b 47\nb 48` is now plain text, the add-point error no longer mentions Entry when only SL is known, and the README example header is fixed. One pass 1 finding is still open: the quick-mode Symbol field was removed.

Watch for: the quick-mode Symbol input and the remembered `ts.symbol` are still deleted, which the task did not ask for; short pieces no longer inherit a header symbol, so `b 47` goes out as a bare `🟢 BUY` unless the symbol is typed in the text (confirmed). A long multi-line piece list can pass the input cap but exceed Discord's 2000 characters after templating (likely).

**Verdict**: NEEDS_CHANGES

## High-level view

Optionality lives in the shared validators: each side check is skipped when either value is missing, so the full line, multi-line, piece and form paths follow one rule set. The "SL required" and "send entry first / SL before send" errors are gone, and `b 47`, `sl 40`, `เติม 45` and `tp 60` each send alone. The multi-field form no longer marks Symbol, Entry or SL as required, and the server rejects only a form with no content at all.

The plain-text fallback is a branch in the text handler. Anything that does not parse as a piece, a piece list or a priced trade line goes out verbatim. The response then carries `plain: true` and no `context`, and the client updates the stored order only when `context` is present, so free text typed between pieces does not disturb the order. A price-less side word is plain text, and a priced line that violates a side rule is a hard error instead of plain text.

The change also removes the quick-mode Symbol field and the persisted symbol default. That is outside the request and drops the header symbol that pieces used to inherit. The user can still type a symbol (`b xauusd 47`), and it then stays in the order context, but anyone who relied on the saved field loses it.

<details>
<summary>Issues (2)</summary>

1. **Quick-mode Symbol field removed (confirmed, blocking)** — restore the optional Symbol input and `ts.symbol` persistence in quick mode, send it as the fallback for pieces and quick lines (empty means no symbol), and change the test at `send.test.mjs:174` that asserts the field is ignored. The task asked for symbol to be optional, not removed.
2. **Templated multi-line output can exceed Discord's limit (likely)** — the cap checks the raw input (1992), but each short line expands in the template (`tp 60` becomes `TP ใหม่: 60`, `b 47` becomes `จุดเข้า: 47`). A few hundred pieces under the cap can exceed 2000 and get a Discord 400 while Telegram succeeds. Either check the formatted message length against the same cap or cap the number of lines.

</details>

<details>
<summary>Details</summary>

## Symbol removal in quick mode

The diff drops the `<input id="qsym">`, its `localStorage` key `ts.symbol`, the `symbol` field in the quick request body, and the `symbolFallback` parameter of `applyPiece` and `applyLines`. Before this change a user who set XAUUSD once got `🟢 BUY XAUUSD` on every first piece. Now the header is `🟢 BUY` unless the symbol is typed in the text. The README now states this as intended ("ไม่มีช่อง Symbol ในโหมดด่วน"), and the coder lists it under Decisions in `samples.md`, but none of the requirements in the task call for it. Making Symbol optional (so `b 47` works) is satisfied by an empty field; deleting the field is extra scope and a visible behavior regression for a signal channel where the instrument matters to readers. The multi-field form still has an optional Symbol input, so the two modes are now inconsistent.

## Side-word detection and plain-text boundary

The second commit tightens classification. `parsePiece` accepts a side word only with a price right after it, and `parseQuick` returns null for any line with no entry, SL, TP or add price. `b`, `buy`, `long term`, `buy the dip` and `sell in may` therefore go out as typed. Residual behavior: a word plus number sent with a BUY/SELL button press (for example `close 55` with BUY) is still rendered as a trade with symbol CLOSE, because the button supplies the side. The README documents this.

Multi-line text where any line is not a piece, or where an entry line is not alone on line one, is sent whole as plain text.

## Length cap measured on input, not on the sent message

`LIMIT` is compared with the trimmed input length before parsing. For plain text that equals the sent length. For templated multi-line text the sent message is longer than the input. Each line grows (`b 47` becomes `จุดเข้า: 47`, repeated `sl 40` lines become `SL ใหม่: 40`), and the header and date line are added. A text of about 330 `tp 60` lines is 1990 characters of input and about 3900 after templating. Discord answers 400, which shows as a per-room error, while Telegram accepts it up to 4096. The cap's error text promises "ไม่ได้ส่งอะไร", which is not true in this case when only one room fails.

## Test coverage

Not tested: the formatted-length overrun above. The UI changes (placeholder, hint, `required` removal, unchanged Enter/Shift+Enter and BUY/SELL buttons) have no automated test and were verified by reading the HTML diff only.

</details>

<details>
<summary>File map</summary>

All four files are under `trade-signal-sender/`; no secrets, no deploy config. Full diff: `git -C trade-signal-sender diff 16046fc HEAD` (commits `fa2cdcd`, `407edc6`).

- `functions/api/send.js`: optional-everything validators, plain-text branch, length cap, response shape for plain text
- `public/index.html`: new placeholder and hint, Symbol/Entry/SL not required in the form, quick-mode Symbol input removed, order bar tolerates missing values, plain responses leave order alone
- `test/send.test.mjs`: new cases for optional values, plain text, caps, passcode and rooms
- `README.md`: optional-SL behavior, plain-text rules, length caps, piece table

</details>
