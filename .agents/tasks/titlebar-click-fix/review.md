# Clickable title-bar buttons and a "ผลการเทรด" label on the wallet button

The full-width `#titlebar .drag` overlay (`position:absolute; inset:0`) painted above every non-positioned title-bar child, so mouse clicks on the wallet (#journal-btn), grid (#dash-btn), theme and « buttons landed on the overlay. The fix is one CSS rule, `#titlebar > *:not(.drag) { position: relative; }`, which lifts every other direct child above the overlay. The wallet button now renders the icon plus a "ผลการเทรด" `.tb-lbl` span, styled like #learn-btn and hidden at ≤1180 px. A new UI scenario hit-tests every visible title-bar button at three widths and drives real mouse events at the wallet and grid buttons. The round-1 review asked to remove an unrequested "แดชบอร์ด" label from the grid button, and that label is gone.

Watch for: nothing blocking. Two minor points: the `#journal-btn` styling sits in `learn.css` rather than `journal.css` (**confirmed**), and the button gets no `.on` active-state styling while the ผลการเทรด page is open (**confirmed**). Neither was requested.

**Verdict**: APPROVED

## High-level view

The overlay fix is a blanket rule over the title bar's direct children instead of a per-button patch, so buttons injected later by `news`, `learn`, `journal`, `dashboard`, `positions` (#pnl-pill) and `accounts` (#acc-bar) are all covered. I checked every direct child for an existing `position:absolute/fixed` that the new `(1,1,0)`-specificity rule could override. The only one is `#netbanner { position: fixed }` at style.css:227, and that rule is already overridden by `position: relative !important` at style.css:348, so nothing changes there. `-webkit-app-region` is untouched. `#titlebar` and `.drag` still carry `drag`, and `#titlebar button` keeps `no-drag`, so the empty parts of the bar still drag the window.

The wallet label reuses the #learn-btn layout and copies the 1180 px media query, as the brief asked. The grid button is icon-only again, as it was at 6dfb195.

The test meets decision 2. It runs `elementFromPoint(centre)` over every visible `#titlebar button` at 1400, 1200 and 1100 px. On the pre-fix CSS this would return the `.drag` div, so the check fails without the fix. It sends real `sendInputEvent` mouse clicks to the wallet and grid buttons and asserts the active page becomes `journal` and `dashboard`. It also checks that the label is shown when the window is wide and hidden when it is narrow. The commit message for b9ab142 records typecheck clean, `npm test` 234/234 and `npm run test:ui` 293/294, with the known pine clipboard failure as the only FAIL.

<details>
<summary>Issues (2)</summary>

1. **Journal button CSS lives in learn.css** — `#titlebar #journal-btn` rules and its media query were added to `src/pages/learn/learn.css` although `src/pages/journal/journal.css` exists (confirmed). Optional: move them to journal.css so the journal page owns its own button styling.
2. **No active-state styling for the labelled wallet button** — #learn-btn and #news-btn get `.on` accent styling while their page is open, but #journal-btn now looks like them and has no equivalent (confirmed). This is outside the brief, so it is an optional follow-up, not a blocker.

</details>

<details><summary>Details</summary>

### Scope of the `#titlebar > *:not(.drag)` rule

The rule's specificity `(1,1,0)` beats bare-id rules such as `#net`, `#conn` and `#netbanner`. If a future direct child needs `position:absolute`, it must use a selector of at least equal specificity that is declared later, or the title-bar rule will silently force it back to `relative`. Today no child is affected: #netbanner's `fixed` was already dead because of the later `!important` override, and #news-badge is absolutely positioned but sits inside #news-btn, not directly under #titlebar.

### Test fidelity

`sendInputEvent` goes through Chromium's hit-testing, so it reproduces the overlay bug. It does not exercise the OS-level drag-region interception that a frameless macOS window applies, and that interception is the reason `no-drag` matters. The diff does not change that behavior: style.css:353 still marks the buttons `no-drag`. Not tested: dragging the window from the empty parts of the bar. The brief asks for that behavior to stay the same, and it is covered only by the fact that no `app-region` declaration changed.

</details>

<details><summary>File map</summary>

- `style.css` — new `#titlebar > *:not(.drag) { position: relative; }` rule.
- `src/pages/journal/index.ts` — wallet button gets a `<span class="tb-lbl">ผลการเทรด</span>` label.
- `src/pages/learn/learn.css` — #journal-btn label layout, and the label hides at ≤1180 px.
- `tests/ui/titlebar-scenario.js` — new scenario: hit-tests at 1400/1200/1100 px, mouse clicks on wallet/grid, label visibility.
- `tests/ui/run.js` — runs the titlebar scenario in the desktop pass.

Full diff: `git -C .worktrees/titlebar-click-fix diff 6dfb195...HEAD`

</details>
