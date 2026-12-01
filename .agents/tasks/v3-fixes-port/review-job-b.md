# Review: Job B (features 5–7), `port/v3-fixes-job-b` 774bc43...fa02cbe

Verdict: APPROVED. No blockers found.

## Evidence checked
- **Feature 5, indicator picker.**
  - The old 11-item `IND.DEFS` path is gone. `src/chart/indicators.ts` keeps only `heikinAshi`, and the only remaining `IND.` use is `chart.ts:56` (Heikin Ashi).
  - The menu is now `IndicatorPicker.svelte`, mounted by `ind-chart.ts:430-447`. The UI log shows `count: 105` with Thai and English search.
  - One list for all symbols is kept. `loadFor` / `saveFor` use only the `'inds'` key (`ind-model.ts:84-89`). There is no `inds@`, `inds.default` or `ensureSymbol`.
  - Old lists are migrated in memory and rewritten only on the first save. This differs from the plan, and the reason is recorded (otherwise the backup-restore check fails).
    - Backup restore calls `localStorage.clear()` (`Settings.svelte:236`), so a stale `inds.v` cannot survive a restore.
    - All write paths go through `persist()`, including script delete (`chart.ts:125`).
  - Donchian `mid` starts off for migrated lists (`OLD_OUTPUTS`, `ind-model.ts:40-50`). upgrade-scenario is unchanged and passes: 6 panes, 22 series, 12 indicators.
  - EA 1.08 / build 108 keeps `"draw"` and the existing description, and adds the 6th `tick_volume` field. It is passed through `candlesOf` and `toCandle`, and unit tests are updated.
- **Feature 6, reference prices.**
  - The feature is opt-in: `store.get('refWhenClosed', false)` (`ref-feed.ts:41`). It requires the source to be MT5 and the chart link to be down for 5 s.
  - It covers crypto only. Quotes are never written.
  - While reference candles are shown, there is no cache save or API push (`app-data.ts` `pushChartData` guard), no bar, signal or bounce alerts (`app-analysis.ts`, `app-bounce.ts`), and Claude's candles carry a note.
  - The privacy text is updated in both `content.ts` and `site/privacy.html`.
  - The Binance hosts were already in use by the Demo source.
  - `Positions.svelte` keeps v3's credit `@const` lines and `pos-acct` markup.
- **Feature 7, side panel.**
  - `side-panel.css` has none of the rules dropped as covered by d4fc7d0 (`.pos-h` shared header, `.pos-h b`, `.pos-acct*`, `.pos-risk`).
  - `positions.css` is untouched.
  - The UI check asserts the account row stays `flex`.
- **Constraints.**
  - The diff does not touch `LICENSE`, `.github`/build.yml, Forex Factory code, object-tree code or `upgrade-scenario.js`. The FF opt-in checks pass.
  - The branch is not on any remote, no tag points at HEAD, and the worktree is clean.
- **Tests.**
  - `indicators-scenario`, `ref-scenario` and `side-panel-scenario` are wired before `desktop: no console errors`, while window A is still open.
  - Unit tests were added or updated: `pine-indicators`, `mcp`, `ea-update`, `mt5-drawings`.

## Recorded verification (not re-run)
- `npm run typecheck`: clean.
- `npm test`: 203/203.
- `npm run test:ui`: job-b-ui-9 passed 243/244 and job-b-ui-10 passed 242/244.
  - Every indicators, reference, watchlist, alerts, orders, upgrade, restore, icons, layout, android indicator-sheet and "desktop: no console errors" check is ok.
  - The remaining failures are environmental, for two reasons:
    - The `pine … Copy puts it on the clipboard` check also fails at 774bc43 with the same `copied=39` (`job-b-base-774bc43-ui.log`, 206/208).
    - The journal capture check, which runs before any Job B code, failed in an overlapped run.

## Untested (needs real hardware, recorded by the coder)
- EA 1.08 self-update on real MT5 terminals.
- Real broker tick volume.
- Live Binance REST and stream; the suite used only fixtures and a stub.
