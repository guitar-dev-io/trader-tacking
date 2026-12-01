# Review: integration branch port/v3-fixes-integration (tip 6dfb195)

## Evidence
- **History:** `git log 774bc43..HEAD` lists 16 commits. `git rev-list --merges 774bc43..HEAD` is empty and 774bc43 is an ancestor of HEAD, so the history is linear. `origin/feat/v3-fixes` (after fetch) is still at 774bc43, so no rebase is needed and the later push will be a fast-forward.
- **Cherry-picks match the job commits:** `git patch-id --stable` is identical for 9 of the 15 source/integration pairs. For the other 6, I compared the +/- lines. Four differ only in context. The two real differences are the recorded conflict resolutions:
  - `ChartBody.svelte` `update()` keeps A's `feedNow` (countdown) and `shownTimes` (link sync) and adds B's `refOn = feed.src === 'ref'`. B's `head()` change is also present (file lines 37–49).
  - `scripts/build-core.mjs` `NODE_ONLY` is the union of A's `bar-close`, `data-trust`, `backtest-stats`, `mtf-link` and C's `layout`.
- **No leftover conflict markers:** `git grep` finds none.
- **Files touched by more than one job:**
  - `src/app.ts` imports all three jobs' modules.
  - `tests/ui/run.js` runs every job's scenarios. B's scenarios run before `desktop: no console errors`, and C's mobile scenario runs after `A.w.destroy()`.
  - `Widget.svelte` has A's link chip and `bodyKeyL`, plus C's `wd-fit` button.
  - The A/B interaction works. A's `src/app/data-trust.ts:38` reads `S.refShown`, and B's `ref-feed.ts` sets it, so the trust chip reports the reference source. Alerts and signals stay suppressed while reference prices are shown (`app-analysis.ts`, `app-bounce.ts`).
- **Constraints:**
  - No change to LICENSE or build.yml.
  - The Forex Factory opt-in is unchanged: `calendarFeatures` stays off by default, and the `__calFetches` counting is kept in `run.js`.
  - No v3* tag exists locally or on origin.
  - `main` equals `origin/main`. `feat/price-tracker-app` exists only on origin (ac79d884) and is untouched.
  - Nothing was pushed.
- **Recorded verification** (from `integration-results.md`, the commit message of 6dfb195 and the logs; not re-run):
  - `int-typecheck-2.log`: svelte-check reports 0 errors and 0 warnings.
  - `int-unit-2.log`: tests 234, pass 234, fail 0.
  - `int-ui-2.log`: 286 ok and 1 FAIL, `pine: … Copy puts it on the clipboard`.
  - `int-baseline-774bc43-ui.log`: the same check fails at 774bc43 (207 ok, 1 FAIL, copied=24). So it is pre-existing and environment-dependent (clipboard/focus), and the logs show it.
- **Job reviews:** A, B and C were each APPROVED with no findings. The job notes list no open items.

## Blockers
None.
