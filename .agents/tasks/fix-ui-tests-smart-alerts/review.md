# Review: fix/ui-tests-smart-alerts (c7ded46 vs 63e07c2)

Verdict: APPROVED. No blockers.

Evidence
- Items 2-4: report says runBounce uses the live quote (stale 3504 vs bars ~3472) and drops all zones. Confirmed in src/app/app-bounce.ts:21-22 (`price: q ? mid : live.close`). ui-before.txt shows nb:0, ns:0, zone:null, then null `.click` crash. The cause is a test fixture leak, so the test re-quote is justified and no product code changed for it.
- Item 1: 9d0161f removed VCG from the desktop build (HAS_VCG=false), so #show-trader is correctly absent. The test change is justified in the report.
- Newly exposed failures: the two product edits are small and in scope. RuleEditor `novalidate` makes the in-app RSI message reachable. Positions `sign:false` is consistent with the existing usdEquivalent(v, cur, opts) signature (src/core/money.ts:32). Other edits are test-only with reasons stated (escape loss in template literals, async Svelte reads, non-bubbling change, undefined `k`, scenario placement).
- Forbidden files: the diff touches only RuleEditor.svelte, Positions.svelte, tests/ui/run.js and tests/ui/accounts-scenario.js. None is on the protected list.
- Results: ui-before.txt has 3 FAIL lines plus the crash. ui-after.txt ends "189/190 passed" with one FAIL (pine clipboard, environment-dependent, reported as not fixed). typecheck and unit results (146/146) are recorded in the commit message and report. The perf flake is reported only.
- The report matches the diff.

Notes (non-blocking)
- Several newly exposed test fixes beyond the 4 are test-only and were reported. The display-asleep dependency is disclosed.
