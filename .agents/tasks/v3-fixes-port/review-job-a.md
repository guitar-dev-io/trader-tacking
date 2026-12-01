# Review: Job A (features 1–4), `port/v3-fixes-job-a` 774bc43...5ba6dcb

Verdict: APPROVED. No blockers found.

## What was checked
- **Port fidelity.** Compared every new or whole-file port against c868931 with `git diff c868931 HEAD`. These files are byte-identical to the WIP: bar-close, data-trust, mtf-link, backtest-stats (core plus tests), countdown.ts, link.ts, app/data-trust.ts, ui/backtest/*, analysis.ts, bounce.ts, mtf.ts, Pop.svelte, dashboard/index.ts and dashboard.css. In split files, only A's hunks are present:
  - ChartBody.svelte has no `refOn`, `wd-ref` or `feed.src === 'ref'`, and imports `tfOf` once.
  - app-analysis and app-bounce do not have B's `!S.refShown` guards.
  - In mt5.ts, `offset` was added and `drawSync`/`drawClear` were kept.
- **v3 behavior kept.**
  - Widget.svelte still has v3's `openCalendarSite` calendar body. The diff from 774bc43 touches only the imports, `bodyKeyL`, `cycleLink` and the header chips.
  - smart-alerts.ts gains only the `deliver()` note, so the Forex Factory opt-in is untouched.
  - The `cs-news`/`calendarFeatures` lines in draw.ts are unchanged.
  - LICENSE, `.github` and the object-tree CSS are not in the diff. style.css is appended after the object-tree block.
- **Feature 1, countdown.**
  - In `buildMain`, the countdown is detached before `removeSeries` and attached after `setData`.
  - `S.pendingHistory` and `S.chartAcc` exist in v3.
  - The dashboard widget detaches its countdown on cleanup (69c79e7).
  - The widget follows the `countdownOn` setting by default.
  - Theme colors in the UI check match `THEME.dark.border` (#232734) and `THEME.light.border` (#d9dce3) in src/state.ts.
- **Feature 2, data trust.** The chip, the notes in the analysis and bounce panels, and the alert texts are wired. `findGaps` does not read the clock. The gap fixture's hole window (bars 500–760, about 10.8 days) always contains a Tue–Thu 06:00 UTC bar that is not a holiday. The stale check pins `session.open`, so the result does not depend on the run day.
- **Feature 3, MTF linking.**
  - Symbol changes do not echo back: `setSymbol` sets `lastSym` before `switchSymbol`.
  - The dashboard's `hub.listen` skips the widget that sent the change.
  - The HTF overlay borrows feed slots and logs the warning when they are full.
  - The overlay keeps getting new bars while the dashboard is closed, because the MT5 bridge pushes per-slot `updates` (mt5.ts:161).
  - The new `mobile` rule in model.svelte.ts is the same as the one in app/ui.ts:11.
- **Feature 4, honest back-test.**
  - `wilson`, the 70/30 split by `entryIdx`, and `netR`/`costPrice` (costs deducted) are in place.
  - `signalTrades` matches `SimResult.res` (`win`/`loss`/`expired`/`open`).
  - The bounce trades do not look ahead: expired trades are only recorded when `j + maxBars < n`.
  - Sell trades are mirrored back correctly.
  - The touch-bar rule change is disclosed in the commit message and in the bounce panel note.
- **Verification evidence.**
  - Commit messages and job-a-notes record `npm run typecheck` clean and `npm test` 228/228.
  - `logs/job-a-ui-8.log` shows 229/229, with no FAIL lines. All 21 new checks are present, and `desktop: no console errors` and `mobile: no console errors` are both `[]`.
  - The pine clipboard flake is shown to happen at the base too (`job-a-base-ui-1.log`).
  - The working tree is clean, and the branch is not pushed.

## Non-blocking note
- At src/app/data-trust.ts:56, the trust chip puts `t.source` (account nickname or EA broker name) into `innerHTML` without `esc()`. The index.html CSP (`script-src 'self'`) blocks inline handlers, so the only effect is that a name containing `<` or `&` displays wrong. Consider using `esc(t.source)` when integrating.
