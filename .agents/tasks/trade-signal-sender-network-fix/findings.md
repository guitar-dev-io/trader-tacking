# trade-signal-sender: "Telegram: ล้มเหลว (network)" findings

- Base sha: ae12dea0092a86a67d2274ac2b3679babf947f77
- Fix commit: 16046fc1a2f46ae913566e9832fc6bac1dd2c8ea

## Root cause (pinned down, not a guess)
`post()` in `functions/api/send.js` called `fetch(url, { redirect: 'error', ... })`. The Cloudflare Workers runtime does not implement `redirect: 'error'`. It throws, before any request leaves the Worker:

`TypeError: Invalid redirect value, must be one of "follow" or "manual" ("error" won't be implemented since it does not make sense at the edge; use "manual" and check the response status code).`

The old `catch {}` swallowed that and returned the fixed string `network`. So every Telegram and Discord send from the deployed Pages Function failed with "network", whatever the token, chat id or webhook was. Node's fetch accepts `redirect:'error'`, so the old mocked tests never saw it.

Evidence:
- Reproduced on the deployed URL with placeholder credentials (token `123456789:AAAA...`, chat id `1`): HTTP 502 `{"telegram":{"ok":false,"error":"network"}}`. This matches the orchestrator's result with valid credentials, so credentials are not the cause.
- Reproduced in workerd (Miniflare) with the same fetch: `redirect:'error'` throws the TypeError above. `redirect:'manual'` and the default reach Telegram and return 401 `Unauthorized`.
- `wrangler pages deployment tail` could not be used (it needs a deployment ID in non-interactive mode), so workerd was used instead.

## Other inputs that make the path throw or misbehave (checked, secondary)
None of these were the cause here, since the throw happens for any input.
- Token or chat id with whitespace, newlines or zero-width characters: the old code only called `.trim()`, so invisible characters failed the regex with a 400 (no throw). Env values were never cleaned or validated, so a bad `TELEGRAM_BOT_TOKEN` with a newline would go into the URL and could throw `TypeError: Invalid URL`.
- `bot` prefix, full `https://api.telegram.org/bot.../` URL, or an appended chat id: the old regex rejected these with a generic 400 (no throw).
- No timeout/AbortSignal existed. A hung connection would have waited indefinitely.
- Discord used the same `post()`, so it failed with "network" for the same reason.

## What changed
- `post()`: `redirect:'manual'` (3xx is reported as an error, never followed), 10 s `AbortSignal.timeout`. A thrown error returns `{error:'network', detail:<error name or 'timeout'>, hint}` (error name only). An API error returns `{error:'HTTP <status>', description:<Telegram description / Discord message, scrubbed>, hint:<Thai>}`.
- Secrets are scrubbed from replies (token, webhook URL, webhook token, URL patterns). Responses, logs and errors never contain them.
- Normalization on server (`normToken`, `normChat`, `normHook`, also applied leniently to env values) and client: quotes, brackets, whitespace/newlines, zero-width characters, `bot` prefix, API URL, `t.me/name` to `@name`, `t.me/c/<id>` to `-100<id>`, spaces inside the chat id, unicode minus, bare username to `@username`, webhook trailing slash/query/missing scheme.
- Validation errors name the field in Thai and never echo the value. Multi-value token fields (token plus chat id) are rejected with a clear message.
- The Telegram URL is built with `encodeURIComponent` (keeping `:`).
- `public/index.html` result lines show the reason and hint per room.
- README: troubleshooting tables (Telegram and Discord) and notes on the root cause.

## Most likely cause for the user, and what remains
The user's "network" was almost certainly this `redirect:'error'` TypeError (about 100%, confirmed by reproduction with placeholder credentials on the deployed site and in workerd). Cloudflare Workers being unable to reach api.telegram.org was checked and ruled out: workerd reaches it and gets a Telegram reply. If "network: <name>" still appears after the redeploy, the remaining possibilities in order: a transient outage or timeout (`network: timeout`), an invalid env value, Cloudflare/Telegram egress blocking (unlikely).
After the redeploy the user should read the new text under Telegram, for example `ล้มเหลว (HTTP 401: Unauthorized)` plus a Thai hint. With correct credentials the send should now succeed. If the chat id is wrong or the bot is not in the room they will see `chat not found` with a hint.

## Verification
- `npm test`: all tests passed (new cases: thrown vs API error, normalization, no secret in responses, redirect option).
- send.js run in workerd (Miniflare) with placeholder credentials: Telegram `HTTP 401 Unauthorized` with hint, Discord `HTTP 404 Unknown Webhook` with hint (a pasted `"bot<token>"\n` value was normalized).
- Not deployed in this step.

## Changed files (all under trade-signal-sender)
- functions/api/send.js
- public/index.html
- README.md
- test/send.test.mjs
