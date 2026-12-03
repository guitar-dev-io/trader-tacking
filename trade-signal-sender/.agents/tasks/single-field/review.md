# Single-field quick mode with server-side line parser

Quick mode ("โหมดด่วน") now shows Passcode plus one text input. The user types a line such as `XAUUSD buy 2350 sl 2340 tp 2370`. The browser posts `{passcode, text, side?, destinations}`. A new `parseQuick` in `functions/api/send.js` turns the text into symbol, side, entry, SL and TP. The result goes through the unchanged `validate()`, so SL/TP side checks stay on the server. The normal multi-field form is untouched.

Watch for: (1) `send.js` was reformatted wholesale to a no-semicolon style, which buries about 40 lines of real change in a 283-line diff (confirmed, non-blocking). (2) Three PNGs under `.agents/tasks/drawings-everywhere/` are modified in the range and are unrelated (confirmed, non-blocking).

**Verdict**: APPROVED

## High-level view

Parsing lives on the server and is order-tolerant. Keywords (`sl`, `tp`, `entry`, `@`, Thai equivalents) bind to the following number, and the first bare number is the entry. Side can come from the text or from the BUY/SELL button. If both are present and disagree, the request is rejected. If neither is present, it is rejected.

The passcode check runs before any parsing, destination validation is unchanged, and quick-mode requests still carry the browser's destination overrides. The parsed values are merged into the body and sent through the existing `validate()`, so wrong-side SL and TP are rejected exactly as before.

Tests cover the requested cases: valid variants, missing SL, wrong-side SL and TP, garbage input, and text combined with browser destinations. The README documents the syntax with examples.

<details>
<summary>Issues (3)</summary>

1. **Whole-file reformat of send.js** (confirmed) — prettier-style rewrite (semicolons removed) mixed with the feature. The test file still uses semicolons. Consider splitting the reformat into its own commit or reverting it.
2. **Unrelated screenshot changes** (confirmed) — three PNGs in `.agents/tasks/drawings-everywhere/` differ from the base. Drop them from this change.
3. **Thin parser coverage for keyword variants** (likely) — no tests for `entry`/`เข้า` keywords, duplicate fields (`sl 1 sl 2`), or negative/odd numbers. The code rejects duplicates, but only the code shows it.

</details>

<details>
<summary>Details</summary>

## Parser design and failure modes

`parseQuick` lowercases the text, treats `: = ,` as spaces and splits `@` into its own token. It then walks the tokens. Side words set the side, and two conflicting side words fail. A keyword consumes the next token, which must match `^\d+(\.\d+)?$`, and a duplicate keyword fails. A bare number is the entry, and a second bare number fails. The first remaining token matching the symbol pattern becomes the symbol, and any other token fails the whole parse. This fail-closed approach suits a tool that posts to trading channels: unknown words are never skipped. Thousands separators and negative numbers are rejected, and the README says so. Specific messages are returned for missing symbol, entry and SL. Everything else gets the generic "อ่านไม่ออก" error with an example.

The glued form `sl2340` is handled by splicing the token array in place while iterating. It works and is covered by a test. The pattern only applies when the alphabetic prefix is a known keyword, so symbols like `US30` are not mangled.

## Side resolution and server contract

When `text` is a string, the handler parses it, then reconciles side. The text side and the button side must not conflict (400). If neither exists, it returns 400 with a hint. The merged body is `{...body, ...q.value, side}`, which overrides any client-supplied symbol, entry, sl or tp. That is correct here, since the text is the source of truth. SL and TP direction checks then run in the unchanged `validate()`. Tests assert 400 for BUY with SL above entry, SELL with SL below entry, and BUY with TP below entry, and assert no outbound fetch happens on rejection.

## Passcode and destinations

Passcode verification still precedes parsing, and destination validation and fallback to env vars are unchanged. A test confirms a valid browser webhook is used with `text`, and a non-Discord host is rejected without any fetch.

## Client behaviour

In quick mode the form's required flags on symbol, entry and SL are dropped so the hidden fields don't block submit. Enter submits through `requestSubmit()` without a submitter, so only a side typed in the text applies. The hint under the input says this. The last text is stored in localStorage (`ts.q`). It contains only prices and a symbol, which is low sensitivity.

</details>

<details>
<summary>File map</summary>

- `README.md`: new quick-mode syntax section with examples and constraints
- `functions/api/send.js`: `parseQuick`, `text` handling in the handler, whole-file reformat
- `public/index.html`: single text input, quick-mode CSS and submit logic
- `test/send.test.mjs`: parser and endpoint cases
- `.agents/tasks/drawings-everywhere/*.png`: unrelated binary changes

Full diff: `git diff b7026d2...HEAD`

</details>
