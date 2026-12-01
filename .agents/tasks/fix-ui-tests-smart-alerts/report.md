# Report: fix 4 failing UI tests (branch fix/ui-tests-smart-alerts, base 63e07c2)

Outputs: `ui-before.txt` (70/74 passed, suite crashed) and `ui-after.txt` (189/190 passed, suite ran to the end).
Checks: `npm run typecheck` pass (0 errors, 0 warnings); `npm test` 146/146 pass; `npm run test:ui` runs to completion.

## The 4 reported failures

| # | Test | Result | Root cause | Fix |
|---|------|--------|-----------|-----|
| 1 | tools section: buttons, CSV toggle and API line | fixed | **Test outdated.** 9d0161f removed VCG from the desktop build (`HAS_VCG=false`), so `Tools.svelte` no longer renders `#show-trader` there. The test still required it. | Test now asserts `#show-trader` is absent (desktop); other assertions unchanged. |
| 2 | smart alerts: preset button adds a Demand/Supply rule | fixed | **Test state leak, not a smart-alerts bug.** The earlier "practice orders" check leaves a stale XAUUSD quote (bid 3504) while the fixture bars sit near 3472. `runBounce` uses the live quote as price, so it dropped every zone (buy 0 / sell 0; with the quote removed it gives 3/4). Without a zone the preset check has nothing to target. | Test re-sends a quote at the last close before waiting for the bounce finder. Product code untouched. |
| 3 | smart alerts: simulated candle into the zone → toast + history | fixed | Same as #2 (no zone, so no candle was simulated, no alert). | Same fix. |
| 4 | suite crash (null `.click`) | fixed | Consequence of #3: history was empty, so `#smart-alerts .sa-jump` was null. | Same fix. |

The hint that items 2-4 share a root cause was right, but the cause is in the test fixture, not in fe3a82e's product code.

## Newly exposed failures after the crash was gone (tests that never ran before)
Fixed:
- `smart alerts: custom rule editor validates…` **Product bug.** `RuleEditor.svelte` validates RSI level itself (message "ระดับ RSI ต้องอยู่ระหว่าง 1–99") but `<input type=number max=99>` makes the browser block submit first, so the message was unreachable. Added `novalidate` to the form. Visible effect: an out-of-range value now shows the in-app red message instead of the browser tooltip.
- `money: cent account shows USC and USD equivalent` **Product bug.** Balance/Equity/Free margin print without sign but their USD equivalent printed `≈ +$1,000.00`. `Positions.svelte` now passes `sign:false` for those three (floating P/L keeps its sign).
- `money: "no MT5 data"` **Test bug.** `/\$|USC/` inside a template literal becomes `/$|USC/` (matches everything). Escaped (`\\$`).
- 6 `risk rule …` checks **Test bug.** Read the Svelte panel synchronously after `PT.RISK.set`, so each saw the previous rule's DOM. Loop now awaits 80 ms per rule.
- `accounts:` status bar / positions / all-accounts / settings / journal filter: **test bugs.** (a) `PT.S.source='mt5'` was set after the status push; chip visibility is derived when `conn` changes, and an earlier check leaves source `vcg` (moved before the push). (b) `new Event('change')` does not bubble and Svelte 5 delegates `change`, so selects never reacted (`{bubbles:true}`).
- Second suite crash: the accounts scenario was placed in the middle of the dashboard block and closes the dashboard page, so later dashboard checks hit undefined. Moved to after that block.
- Third suite crash: `env2.symbols[k].push` used undefined `k` instead of `k2` (drawings io drag-drop).
- `journal v2: insights show win rate…`: test regex `/[^\d.]/` lost its backslash in the template literal (`\\d`).
- `journal v2: CSV has the annotation columns`: expected row count ignored the trailing newline and open trades; now `trimEnd()` and closed trades only.
- `journal v2: paste and drop…`: read the drawer's `over` class before Svelte applied it; added a 50 ms wait.

Not fixed:
- `pine: … Copy puts it on the clipboard` still fails (`copied` = 33 chars, i.e. the user's clipboard content). `navigator.clipboard.writeText` is rejected while the Electron window is not the focused app, then the `execCommand` fallback does not reach the system clipboard. Environment-dependent; the test also reads the real system clipboard.

## Environment-dependent (display asleep)
Before the final run these also failed, deterministically over three runs: `dashboard: separate chart slots…`, `dashboard: chart widgets get their own candles`, `journal: calendar days… charts`, `journal v2: "จับภาพกราฟตอนนี้"…`. With `caffeinate -d -i npm run test:ui` they pass. They need an awake, visible window (IntersectionObserver / capturePage). `news markers: tooltip…` (hover) failed in some runs for the same reason. Run the UI suite on an awake display.

## Flaky, report only
`claude: perf measurement` timed out once in the 4th run (`"timeout perf"`), consistent with the earlier note (1 in 5 at base). Not touched.

## Per-test before → after
Before: 70 of 74 checks passed; FAIL: tools section, 2 smart-alerts checks, suite crashed. Checks after the smart-alerts block never ran (about 116 more).
After (`ui-after.txt`): 189 of 190 pass. Only FAIL: the pine clipboard check above. Every check that failed before now passes.

## Files changed
src/ui/alerts/RuleEditor.svelte, src/ui/tabs/Positions.svelte, tests/ui/run.js, tests/ui/accounts-scenario.js. No protected paths touched; the offline-periodic-sync worktree untouched.
