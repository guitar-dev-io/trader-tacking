# Review: passcode-optional (commit ae12dea, trade-signal-sender)

Verdict: APPROVED. No blockers.

## Evidence
- Scope: the commit touches only README.md, functions/api/send.js, public/index.html and test/send.test.mjs under trade-signal-sender.
- Server rule (send.js ~L380-395): destinations are validated, then each field is resolved as `own || env` with an `env` flag set only when `!own && !!envValue`. The passcode check (500 if ACCESS_PASSCODE is unset, 401 on mismatch via the same `safeEqual`) runs when any of the three fields comes from env. It runs before any text parsing or sending, so no env value is used without it. `grep env\.` shows env is read only in the three `pick` calls and the passcode check, so there is no other env-derived value.
- The decision comes only from `body.destinations` content and `env`. No client flag is read. A client cannot skip the check except by supplying every sent field itself (the accepted trade-off).
- The browser webhook still passes `validateDestinations` (discord host allow-list). A bad webhook returns 400 with no passcode needed. Messages are unchanged. The only ordering change is that the destination 400 now comes before text-validation 400s, which has no security effect.
- Resolution happens after rooms are known: a room with no config at all is skipped and does not force the passcode (tested). A room resolved from env forces it. A half-filled Telegram setup that mixes browser and env values forces it (tested, per field).
- Edge case checked: a stray env-only Telegram token with a browser-only Discord room gives 401 when the passcode is missing, instead of the 400 for half-filled Telegram. This is fail-closed and conservative, so it is not a blocker.
- Client: `required` and the client-side block are removed. On 401 the page opens settings, focuses Passcode and shows a Thai message that offers both options. The passcode is still stored in sessionStorage. A short hint was added next to the field, which the task allows.
- README: has the "เมื่อไหร่ต้องใช้ Passcode" section and the abuse trade-off (free Worker quota used by anyone, owner env secrets protected). The old statements "always need a passcode" were updated.
- Tests: every required case is present (browser-only without a passcode on all four paths; env 401 with missing, empty and wrong passcodes; mixed; env-only OK; unset plus env 500; unset plus browser-only OK; skipped room). It also covers the per-field mix and a 400 for a bad browser webhook. The commit message records `npm test` as "all tests passed". I did not re-run it, as instructed.
