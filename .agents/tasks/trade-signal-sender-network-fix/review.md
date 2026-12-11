# Review: trade-signal-sender network fix (ae12dea..16046fc)

Verdict: APPROVED. No blockers.

Scope: `git diff ae12dea..HEAD` is one commit (16046fc) touching only
trade-signal-sender/{README.md, functions/api/send.js, public/index.html, test/send.test.mjs}.

Root cause: `post()` passed `redirect:'error'` to fetch. Workers rejects that value with a TypeError before any request is sent, and the bare `catch {}` turned it into "network". The change uses `redirect:'manual'` and reports a 3xx as an error. This matches the coder's workerd reproduction, so the fix targets the reported symptom for all credentials.

Requirements checked against the diff:
- Normalization, client and server: `normToken`, `normChat`, `normHook` strip zero-width chars, quotes, brackets, whitespace and newlines, the `bot` prefix, API URLs and t.me links. `index.html` mirrors them on change and on send. Env values are cleaned too, and the token is URL-encoded in `tgUrl`.
- Validation: the Thai errors name the field and do not echo the value (a test asserts this). Invalid values return 400 before fetch.
- Diagnostics: a thrown fetch returns `{error:'network', detail:<error name or 'timeout'>, hint}` and never the message or URL. An API error returns `HTTP <status>`, Telegram's `description` or Discord's `message`, and a Thai hint. `scrub()` masks the token, webhook, webhook id, token-shaped strings and URLs. There are no console calls in send.js. `index.html` prints the reason and hint per room.
- Tests: mocked cases cover thrown vs API error, redirect option, non-JSON body, 302, secret scrubbing, normalization (pure and end to end), env cleaning and validation messages. Recorded evidence: `npm test` all tests passed, plus a workerd run returning 401 Unauthorized and 404 Unknown Webhook. I did not re-run them.
- README: Thai troubleshooting tables for Telegram and Discord. They cover bot membership, channel admin with post rights, negative and -100 ids, and Start.
- Secrets: the only token and webhook strings in the diff are synthetic test fixtures. No real token, chat id or webhook was found.
- Unrequested behavior: the 10 s timeout, the `t.me` conversion and the 3xx hint all follow from the brief. Nothing extra was found.

Not a blocker: env `TELEGRAM_CHAT_ID` and `DISCORD_WEBHOOK_URL` are cleaned but not format-validated. This behavior is unchanged from before, and the owner sets those values. A bad value there now produces a distinct `network: TypeError` or an API error, not a silent failure.
