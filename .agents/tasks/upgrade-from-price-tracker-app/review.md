# Review: integration/upgrade-from-price-tracker-app

Verdict: APPROVED. No blockers.

Checked from the diff and recorded evidence (suites not re-run):
- Merge commit 531eb24 has two parents (f3d6a11, c678cea). `git diff f3d6a11 531eb24` is empty, so every conflict took the framework side. No tracked root `*.js` remains. The only remaining mentions of `setup.js`/`about.js` are code comments and CSS header comments, not references.
- The diff against origin/feat/framework-migration touches none of the forbidden paths and not build.yml. site/ and index.html are unchanged from the framework side, which covers terms.html and privacy.html.
- The version is 2.17.0 in package.json and in package-lock.json (top level and packages[""]). merge-notes.md lists every place the version appears and marks it provisional.
- The settings-migrate.ts extraction moves the loadSettings logic unchanged. The log line stays in main.ts, and the saveSettings condition is the same.
- The about-text "no data collected" check is documented. The line exists in Settings.svelte and Setup.svelte, so nothing needed restoring.
- Tests (a) to (f) are present. None is vacuous. The oracle custom.js is byte-identical to origin/feat/price-tracker-app (checked with diff). Test (e) compares old and new results with deepEqual and asserts that plots and markers are non-empty. Test (b) asserts concrete values and idempotence. Test (c) asserts that the file is not rewritten and that no second file appears. Test (f) asserts the connection state, the messages sent and the rejections. The UI scenario asserts counts, the notice and the restored keys.
- The backup-on-migrate idea is not implemented. Both limits are stated: the Backup button is not exercised, and the renderer-side EA gating is not exercised.
- Verification is recorded in test-notes.md: typecheck is clean, npm test is 197/197, test:ui runs were 199/203 and 202/203 (only known failures; the 3 extra failures in run 1 did not repeat), and build:core plus build:renderer succeeded with no installers.

Non-blocking: the fixtures were written by the coder to match the v2.16.3 code, not captured from a real install. This is disclosed in test-notes.md.
