# Review: trade-signal-sender quick mode

Verdict: APPROVED. No blockers.

Evidence (diff 635657a...HEAD; only trade-signal-sender/ changed: README, send.js, index.html, send.test.mjs).
- Verification: commit b7026d2 records `npm test` passing with mocked fetch. I did not re-run it.
- Quick mode: index.html has a toggle, a BUY/SELL submit pair, and it drops TP/Note. The server still checks SL side.
- UI destinations: three localStorage fields sent as `body.destinations`. Empty fields fall back to env per field. The passcode gate runs before destination handling.
- Abuse protection (send.js `validateDestinations`): Discord webhook must be https on discord.com, discordapp.com, ptb or canary, with no port or userinfo, and the path must match `/api/webhooks/<id>/<token>`. The URL is rebuilt from origin and path, which drops the query string. Telegram token and chat id are regex-checked, and `redirect: 'error'` is set. Nothing is logged, and error strings are generic.
- Null body: `null`, `[]` and non-objects return 400 (`send.js` line 90).
- Tests cover SELL validation, TP validation, unconfigured channel, malformed/null body, destination overrides and rejections.
- README (Thai) documents quick mode, the settings and their security limits.

Non-blocking note: pressing Enter in quick mode submits via the hidden default button, so the side comes from the hidden select. The server's SL-vs-side check limits the impact.
