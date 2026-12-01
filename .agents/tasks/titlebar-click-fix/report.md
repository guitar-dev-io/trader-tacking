# Title-bar click fix: landed on feat/v3-fixes

Pushed `origin/feat/v3-fixes` = `b9ab142f903556e44ecb05435eb1863e3fc9d715` (fast-forward from `6dfb195`, no force).

## Commits pushed

| sha | subject |
| --- | --- |
| `6f850b4` | fix: make every title-bar button clickable; label ผลการเทรด and แดชบอร์ด |
| `b9ab142` | fix: drop the unrequested แดชบอร์ด label; hit-test the title bar at 1200 px |

Net effect: the wallet (`#journal-btn`), grid (`#dash-btn`), theme and side buttons in the title bar receive mouse clicks again (the `.drag` overlay no longer covers them). The wallet button shows the label "ผลการเทรด" (hidden at ≤1180 px); the grid/dashboard button stays icon-only.

## Test results (on `b9ab142`)

- `npm run typecheck`: pass (svelte-check 0 errors, 0 warnings)
- `npm test`: 234/234 pass
- `npm run test:ui`: 293/294 pass. The one failure is the known pine clipboard check, which also fails at `6dfb195` on this machine. All 7 title-bar checks pass.

`origin/feat/v3-fixes` was still `6dfb195` at fetch time, so the rebase was a no-op and the results above (recorded in the commit message) apply unchanged.

## Cleanup

Worktree `.worktrees/titlebar-click-fix` removed without `--force`.

## Screenshot

![Title bar with the ผลการเทรด label](titlebar.png)
