# Date/time and entry + add-point template for trade-signal-sender

The change adds an Asia/Bangkok `dd/mm/yyyy HH:mm` line to every signal, replaces the message with one template (side/symbol, date, จุดเข้า, จุดเติม 1..n, SL, optional TP, optional Note), and accepts add points in quick text and in the full form. Telegram and Discord share one `buildMessage` output, and Discord wraps it in a code block. The coder's commit message records `npm test` passing, and I did not re-run it.

Watch for: the date check accepts impossible dates such as 31/02/2025 (confirmed, minor). A commit-bundled stray review artifact sits under `trade-signal-sender/.agents` (confirmed, minor).

**Verdict**: APPROVED

## High-level view

One server-side template feeds both channels. The date is stamped in the server from an injectable clock and is overridable only through the full form's optional field.

Add points are parsed in quick mode with keywords (`add`, `avg`, `เติม`, `จุดเติม`, and `จุดเข้า` as an entry alias). The full form takes them as a space or comma separated field. Both paths go through the same `validate`, which checks that each point is numeric, unique and strictly between entry and SL, then sorts them nearest-first. The side/SL/TP rules, passcode check and destination handling are unchanged. Tests use mocked fetch and a fixed clock, and the README documents the template and syntax. Only `trade-signal-sender` is touched.

<details>
<summary>Issues (2)</summary>

1. **Calendar-invalid dates pass** (confirmed, minor) — the regex accepts 31/02/2025 or 30/02. Optionally validate with a real date check.
2. **Stray artifact in commit** (confirmed, minor) — `trade-signal-sender/.agents/tasks/single-field/review.{md,json}` came in with this feature commit. Optionally drop them.

</details>

<details>
<summary>Details</summary>

## Datetime override surface

The server honors `datetime` from any request body, including quick-text requests posted directly to the API. The UI sends only `passcode` and `text` in quick mode, so the README claim "quick mode always uses auto time" holds for the UI but not for direct API callers. The caller is already passcode-authenticated, so this has no security impact. No test covers a quick-mode body that carries `datetime`.

## Add-point validation

Quick mode caps points at 5 across repeated keywords. The form path caps at 5 too, and the tests cover non-numeric, negative, duplicate, boundary-equal-to-entry/SL and wrong-side points for BUY and SELL. They also cover the Bangkok day rollover at UTC 18:05. Because the check runs after the existing SL and TP checks, existing error precedence is preserved.

</details>

<details>
<summary>File map</summary>

- `functions/api/send.js`: Bangkok formatter, template, add-point parsing and validation, datetime override
- `public/index.html`: add-point and datetime form fields, quick placeholder and hint
- `test/send.test.mjs`: fixed clock, template equality for Telegram and Discord, add and datetime cases
- `README.md`: template and syntax docs
- `.agents/tasks/single-field/*`: stray, unrelated

Full diff: `git show a83625b`

</details>
