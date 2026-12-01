# Review: Job C (feature 8, Layout button), `port/v3-fixes-job-c` 774bc43...430c841

Verdict: APPROVED. No blockers.

## Requirements checked against the diff
- **Layout button next to fullscreen**: `index.html:76` adds `#layout-btn`/`#layout-menu` immediately before `#full` in `#tb-end`. The menu is built in `src/app/layout.ts:53-66` with fit, focus, the three panel modes, the width note and reset.
- **พอดีหน้าจอ, Alt/Option+R**: `src/chart/fit.ts` sets `autoScale: true` (log/% mode untouched), applies `fitRange` (8 px/bar, at least 20 bars, 5 bars right margin, `to = n-1+5`, so the last bar is always in view) and marks `[data-scale=auto]` active. The shortcut is a capture-phase listener (`layout.ts:109-114`) using `isFitKey` (`e.code === 'KeyR'`, no ⌘/Ctrl, so AltGr is excluded), and it is skipped in inputs. No other keydown handler reacts to Alt+R; `draw.ts:458` returns on `altKey`.
- **โฟกัสกราฟ**: `body.lay-focus` hides `#side`, `#side-rail`, `#tools`, `#bottombar` and `#side-edge` on desktop, and `#mtfrow`, `#mnav2` and `#m-draw` on the phone, where `#app` spans `var(--mh)` to the bottom. Esc exits only when no `.menu`/`.modal` is open. The capture listener runs before ui.ts's bubble-phase Esc handler, so an open menu closes first. `#focus-exit` and `onBack` also exit. `S.ui` is never written, so Settings choices and the pages' hide/restore of the side panel are unaffected.
- **Panel modes**: `lay-side-auto` takes `#side` out of the flex row (fixed, translated off-screen). A 6 px `#side-edge` peeks it in, and it hides 400 ms after the pointer leaves, unless the panel has focus or a resize is in progress. Toasts and the risk banner move to `right: 70px`. Wide mode sets `--side-w` to 520 without overwriting `sideW`. Hiding the panel (⌘\ or a page) wins in every mode through `:not(.hide-side)`.
- **Drag width remembered**: this is the existing ui.ts drag (`sideW`). It now dispatches `pt-side-resized`. A drag in wide mode keeps the dragged width and switches the mode to default.
- **Reset**: sets `sideW` to 330, panel default and focus off, then refits.
- **Persistence**: `store 'layout'` on desktop and `'layout.m'` on the phone, normalised by `normLayout`.
- **Refit after every layout change**: `apply()` schedules `fit()` 220 ms after each change made after boot, including edge drags. Peeking does not refit. At boot, a restored non-default layout fits once on the first `loaded` event.
- **Mobile**: the ⋯ sheet has fit and focus (`mobile.ts:132-133,145-146`). The panel-mode items are hidden by `body.mobile .lay-desk`.
- **Dashboard widget**: `.wd-fit` appears only on chart widgets (`Widget.svelte:78`). It dispatches `pt-fit` to `.wd-cv`, which is ChartBody's `host` (`ChartBody.svelte:52`). ChartBody then calls `fitChart(ch, ser.data().length)`. The button sits outside `.wd-drag`/`.wd-rs`, so clicking it does not start a drag.
- **Builds**: the CSS is bundled through the `index.html` link. `www/_v` and `dist-renderer/_v` contain `focus-exit`.

## Constraints
- The diff touches 17 files. None of them is LICENSE, `.github`/build.yml, or any Forex Factory code.
- The branch has no upstream and is not on the remote. No tags contain HEAD.
- `src/app/icons.ts` gains only the 5 generated entries. `target`, used by the focus item, was already present.
- The shared-file edits match the plan's one-line rules (`build-core.mjs`, `app.ts`, `run.js` with exactly 2 lines, `ChartBody.svelte` with 2 lines, `Widget.svelte`, dashboard `icons.ts`).

## Verification evidence (recorded, not re-run)
- Commit messages: typecheck clean, and `npm test` 205/205 (201 existing + 4 new in `tests/unit/layout.test.js`). The new unit tests cover normLayout, clampSideW, fitRange (narrow, wide, few bars, n=0, last bar in range) and isFitKey (®/code, Ctrl/Meta+Alt false, plain R false).
- `logs/job-c-ui-10.log`: 229/230. All 26 `layout` lines are ok, including the 17 desktop and 7 phone scenario checks, the existing `layout: toolbar does not overlap side panel`, `desktop: no console errors`, the icons checks and `mobile: no console errors`. The one FAIL is `pine: … Copy puts it on the clipboard`.
- `logs/job-c-baseline-774bc43.log`: the same pine FAIL appears at the base (205/208), so it is pre-existing and not caused by this change. `logs/job-c-ui-5.log` on this branch passed 230/230.
- The 7 `layout-*.png` screenshots are present in `screenshots/`.

## Deviations accepted
- The dashboard fit check runs in the phone window, through `data-fit-to`.
- The test disables the 150 ms transition while it measures.
- The phone window feeds its own candles.

These choices change only the tests, not the shipped behavior, and stay within the plan's "simplest form" allowance.
