# Final report: bump to 3.0.0 and fast-forward feat/price-tracker-app

Outcome: DONE. Gate passed (bump-status and verify-status both OK at ac79d88, worktree clean).

## Commits (new on top of the old feat/price-tracker-app tip c678cea)
- ac79d88 chore: bump version to 3.0.0
- b7cbecb ci: publish the site (gh-pages) only for v* tags
- 0c5b5da feat: copy settings.json to settings.json.v2.16.bak once before a migration rewrites it
- dede702 test: upgrade tests for data written by price-tracker-app v2.16.3 (report 5.2 a-f)
- 937b01b refactor: extract applySavedSettings from loadSettings (src/main/settings-migrate.ts), no behavior change
- 88716da chore: provisional version 2.17.0 (superseded by ac79d88)
- 531eb24 merge: origin/feat/price-tracker-app (v2.16.3) into framework-migration
- plus the earlier framework-migration history

## Tests (verify-status.json, commit ac79d88)
typecheck pass; test 201/201; test:ui 202/203 (only the known pine Copy failure); build:core pass; build:renderer pass.

## Version places changed
package.json, package-lock.json.

## Pushed
- origin/integration/upgrade-from-price-tracker-app: b7cbecb -> ac79d88
- origin/feat/price-tracker-app: c678cea1ff03be4c7c49ff6867920daf7d28f9fb -> ac79d884b7c103f2eb6afaa89e094db96ec0732e (fast-forward, no force)
- No tags pushed. build.yml untouched. Backup tags and bundles untouched.
- Note: the first attempt at the feat push failed locally (a zsh variable-expansion mistake in the refspec) and sent nothing. The retry succeeded after re-checking that the remote tip was still c678cea and an ancestor of ac79d88.

## CI observed (read-only)
Run 46405319066 "Build apps", push, sha ac79d88, in_progress when last checked. The job visible at that time: `test` (in_progress). Later jobs (build, release) were not listed yet. The release job is expected to create a pre-release build-N (3.0.0 code, no desktop VCG), which may show as newest on the public download page (risk accepted by the user).

## Next steps for the user
1. Check run 46405319066 and the public download page.
2. Release by pushing tag v3.0.0 only when ready.
3. Rollback: restore feat/price-tracker-app to tag backup/price-tracker-app-20261130-1708 with a user-approved force push (not done by this step).
