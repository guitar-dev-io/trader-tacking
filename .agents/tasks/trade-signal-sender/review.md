# Standalone trade signal sender for Cloudflare Pages

A new `trade-signal-sender/` folder holds a static form (`public/index.html`) and one Pages Function (`functions/api/send.js`). The form posts symbol, side, entry, SL and optional TP and note to `/api/send`. The function checks a passcode, validates the values, and sends the same text to Telegram and Discord. The commit touches only files under the new folder, so the existing app is unmodified. All secrets are read from `env` in the function.

Watch for: (possible) the passcode has no rate limit, so it can be brute-forced. (confirmed, minor) A request body of JSON `null` makes the function throw and return a generic 500. `wrangler pages dev` was not run.

**Verdict**: APPROVED

## High-level view

The change is self-contained. The client holds no tokens. The function reads `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `DISCORD_WEBHOOK_URL` and `ACCESS_PASSCODE` from env. It fails closed with a 500 when the passcode is unset, and it compares passcodes through SHA-256 digests.

Validation runs on the server. BUY requires SL below entry, SELL requires SL above entry, and TP must be on the profit side. A failure on one channel does not block the other. The response is 502 with per-channel results. The README lists the env var names and gives both Git and CLI deploy steps.

<details>
<summary>Issues (3)</summary>

1. **No passcode throttling** (possible) — the shared passcode can be guessed repeatedly. Use a long passcode, or add a Cloudflare rate-limiting rule or Access in front.
2. **`null` JSON body** (confirmed, minor) — `body.passcode` throws when the body is `null`, which gives an unhandled 500. Guard with `body && typeof body === 'object'`.
3. **Pages runtime not exercised** (likely) — tests use a mocked fetch and Node, and wrangler was unavailable. Run `npm run dev` once before relying on it.

</details>

<details><summary>Details</summary>

## Secret handling and access gate

Secrets exist only in the function and in `.dev.vars`, which is gitignored. `.dev.vars.example` contains placeholders only. Error strings returned to the client are `HTTP <status>` or `network`, so the Telegram URL containing the bot token is never echoed. Discord messages disable mentions with `allowed_mentions: {parse: []}` and sanitize backtick fences. The passcode is the only barrier against anyone posting to the rooms. It is a single shared secret with no attempt limiting.

## Tests

Tests cover success with both URLs and the message format, 401 for a bad passcode, 400 for an SL on the wrong side, 500 for missing env, and 502 for a partial failure. Not tested: SELL validation, TP validation, the unconfigured-channel path, and a malformed or `null` body.

</details>

<details><summary>File map</summary>

All files are under `trade-signal-sender/`. Full diff: `git show 635657a`.

- `functions/api/send.js`: passcode check, validation, Telegram and Discord send
- `public/index.html`: form and client script
- `README.md`: deploy steps and env var names
- `test/send.test.mjs`: mocked-fetch tests
- `package.json`, `.gitignore`, `.dev.vars.example`: tooling and local config

</details>
