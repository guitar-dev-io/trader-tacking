# MT5 keeps running after app quit (closeOnQuit defaults to false)

The default for `settings.mt5.closeOnQuit` is now false, through a new `DEFAULT_CLOSE_ON_QUIT` constant in `mt5-auto.ts`. The settings form checkbox starts unchecked, and a Thai note under it states the current behavior. A unit test covers the default. No launch agent, service or daemon was added, and none of the forbidden paths are touched. Existing saved values win, so users with `closeOnQuit=true` keep the old behavior. The report covers the open-order and saved-true decisions. The updated UI check did not run: the suite crashes at the pre-existing smart-alerts failure before reaching it.

Watch for: the UI check for this change is unverified (possible, no run), and a doc comment was displaced (confirmed, cosmetic).

**Verdict**: APPROVED

## High-level view

Quit behavior changes only through the default. `mt5AutoQuit` is untouched, and it already skips closing when `closeOnQuit === false`. Saved settings are merged over defaults, so only users with no stored value get the new behavior, and users who saved true keep closing MT5 until they untick the box.

The notice is always shown in Settings and is not tied to open orders. The quit path has no cheap open-order state, and the note's wording mentions that open orders remain in MT5. The report states this choice.

Test results are recorded in the commit message: typecheck passes, unit tests 147/147, UI 70/74 with the same 4 base failures. The edited UI check sits after the crash point and was not exercised.

<details>
<summary>Issues (2)</summary>

1. **Unexercised UI check** (possible) — the edited settings check in `tests/ui/run.js` never ran because the suite crashes earlier at the base smart-alerts failure. Re-verify once the base crash is fixed.
2. **Displaced doc comment** (confirmed) — in `src/main/mt5-auto.ts` the new constant was inserted between the `/** What to do on each check. */` comment and `decide()`. Move the constant above that comment.

</details>

<details>
<summary>Details</summary>

## Default resolution and saved-true users

The form loads with `closeOnQuit === true` rather than `!== false`, so an unset value shows unchecked, matching the main-process default. Saving writes an explicit boolean, which main.ts accepts, so a user who saved true keeps it. The Settings load path and quit path are consistent.

## Settings note

The note under the checkbox switches text with the checkbox state. It follows the existing Thai wording style, says MT5 stays running after Quit, warns that open orders remain in MT5, and says how to change it. README and docs contain no mention of the old behavior, so none were edited.

</details>

<details>
<summary>File map</summary>

- src/main/main.ts: default uses the constant
- src/main/mt5-auto.ts: new `DEFAULT_CLOSE_ON_QUIT`
- src/ui/settings/Settings.svelte: unchecked default, `=== true` load, note
- tests/unit/mt5-auto.test.js: default test
- tests/ui/run.js: updated settings check

Full diff: `git diff 63e07c2...HEAD`

</details>
