# MT5 keep running on quit — report

## Changes
- Default `closeOnQuit` is now `false`: MT5 keeps running after the app quits (src/main/main.ts, via new const `DEFAULT_CLOSE_ON_QUIT` in src/main/mt5-auto.ts).
- Settings → MT5: checkbox "ปิด MT5 ตอนปิดแอป" is unchecked by default. A note under it (`#st-mt5-closequit-note`) says: when unchecked, MT5 keeps running in the background after Quit, open orders stay in MT5 and must be managed by the user, and ticking the box makes MT5 close with the app. When checked, it says MT5 launched by the app is closed on Quit.
- No launch agent, Scheduled Task, service or daemon.

## Decisions
- **Open orders:** the notice is not conditional. It always shows in Settings. No open-order state is read on quit, because the quit path (`mt5AutoQuit`) has no cheap open-order check. The note mentions open orders in its wording.
- **Saved `closeOnQuit=true`:** kept. Only an unset value gets the new default (settings are merged over defaults, and the form uses `=== true`). Users who saved true keep the old behavior until they untick it. A saved false stays false.
- README/docs: no mention of the old behavior, so unchanged.

## Files changed
src/main/main.ts, src/main/mt5-auto.ts, src/ui/settings/Settings.svelte, tests/ui/run.js (updated the existing "MT5 auto-launch toggles" check to expect default off, the note, and saved false), tests/unit/mt5-auto.test.js (new default test).

## Results (worktree, after `npm ci`)
- `npm run typecheck`: pass (svelte-check 0 errors, 0 warnings).
- `npm test`: 147/147 pass, including the new default test.
- `npm run test:ui`: 70/74. Failures are the same 4 as base: tools section render, two smart-alerts checks, and the suite crash. No new failures.
- Caveat: the suite crashes at line ~435 (smart alerts), before the settings check at line ~899. The updated UI check for this change was therefore not executed; it is unverified until the base crash is fixed.
