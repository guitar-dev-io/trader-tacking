# Integration results

The integration branch is `port/v3-fixes-integration`, in worktree `.worktrees/v3-fixes-port`. It is based on 774bc43 and its tip is **6dfb195**. It is not pushed.

## How the branch was built
The job commits were cherry-picked onto 774bc43 in the order A, B, C. The history is linear, with no merge commits. All three job verdicts were APPROVED: `review-job-a.json`, `review-job-b.json` and `review-job-c.json` each have no findings.

| Job | Source commits | Integration commits |
|---|---|---|
| A (features 1–4) | 010b5f4, c8fba3a, b4d159b, 53004c5, 69c79e7, 5ba6dcb | 7df6168, 2cef890, 8564271, e88b250, 3148431, 6d06b4f |
| B (features 5–7) | 9def682, 3287c3e, 8da0f50, fa02cbe | a73c5f3, baeedec, 77a2028, e01e23a |
| C (feature 8) | 0949d96, 6a95394, 8ae7592, 5ceb049, 430c841 | e79fada, e7d231f, c70818f, 26adb01, 581b707 |
| Integration | n/a | 6dfb195: adds the `layout-drag` and `layout-mobile` screenshots to `tests/ui/layout-scenario.js` |

## Conflict resolutions
- **`src/pages/dashboard/ChartBody.svelte`**, in B's 3287c3e (reference prices) on top of A:
  - Kept A's version of `update()`: it sets `feedNow` (for the countdown), tracks `shownTimes` (for MTF linking) and calls `setData`/`update`.
  - Added B's `refOn = feed.src === 'ref'` to it.
  - B's `head()` change (`feed.src === 'ref' ? null : quote(...)`) applied cleanly.
  - Result: dashboard widgets keep A's countdown and link-group sync and still show B's `wd-ref` badge.
- **`scripts/build-core.mjs`** `NODE_ONLY`, in C's 0949d96:
  - A added `bar-close`, `data-trust`, `backtest-stats` and `mtf-link`. C added `layout`.
  - The resolved list is the union of both.
- No other conflicts. `git grep` finds no leftover conflict markers.

## Commands and results (at 6dfb195)
| Command | Result | Log |
|---|---|---|
| `npm run typecheck` | clean, 0 errors and 0 warnings | `logs/int-typecheck-2.log` (also clean at 581b707: `int-typecheck-1.log`) |
| `npm test` | 234/234 pass | `logs/int-unit-2.log` (234/234 at 581b707 too: `int-unit-1.log`) |
| `npm run test:ui` | 286/287 pass | `logs/int-ui-2.log` (286/287 at 581b707 too: `int-ui-1.log`) |

The 234 unit tests are the 201 at 774bc43, plus 27 from job A, 2 from job B and 4 from job C. The UI count went from 208 at 774bc43 to 287.

No leftover test processes or locks blocked the UI suite. The suite ran alone, with no other worktree's suite running at the same time.

## Pre-existing failure, with evidence
The failing UI check is `pine: modal shows a v6 script … Copy puts it on the clipboard`.
- **Integration:** it fails in both runs, with `copied` = 28 and 10. The clipboard read back holds something other than the generated script.
- **Baseline:** it fails the same way at 774bc43. I ran it in a temporary detached worktree, `.worktrees/v3-fixes-port-baseline`, at 774bc43 (node_modules cloned from the integration worktree, `npm run build:core` first). The result was 207/208, with only this check failing (`copied` = 24). Log: `logs/int-baseline-774bc43-ui.log`.
- **Other jobs:** each job also saw it fail at the base: `logs/job-a-base-ui-1.log`, `logs/job-b-base-774bc43-ui.log` and `logs/job-c-baseline-774bc43.log`.
- **Cause:** `navigator.clipboard` needs the test window to have focus. On this machine the macOS clipboard keeps the user's own content, so the check depends on the environment. It is not caused by the ported code. The test was left unchanged.

## Screenshots
The UI harness captures screenshots with `webContents.capturePage()` into `tests/ui/out/`. The ones from run `int-ui-2` were copied to `screenshots/`:

| Layout mode | File |
|---|---|
| default (after reset) | `layout-default.png` |
| focus chart | `layout-focus.png` |
| auto-hidden panel | `layout-auto.png`, plus `layout-auto-peek.png` with the panel slid out |
| wide panel | `layout-wide.png` |
| dragged custom width | `layout-drag.png` (new in 6dfb195) |
| mobile | `layout-mobile.png` (new in 6dfb195, default) and `layout-mobile-focus.png` |
| menu open | `layout-menu.png` |

Job A's screenshots are in `screenshots/job-a/`. Job B's side-panel shot is written to `tests/ui/out/side-panel.png` in the worktree.

## Notes
- The baseline worktree `.worktrees/v3-fixes-port-baseline` is still in place. It can be removed with `git worktree remove --force .worktrees/v3-fixes-port-baseline`.
- Nothing was pushed, and no branch other than `port/v3-fixes-integration` was changed.
