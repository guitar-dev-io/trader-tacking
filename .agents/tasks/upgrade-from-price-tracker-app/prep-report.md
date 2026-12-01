# Prep changes on integration/upgrade-from-price-tracker-app (not pushed)

Base: origin tip dede702. Worktree `.worktrees/upgrade-from-price-tracker-app`. No live branch (feat/price-tracker-app, feat/framework-migration, main) was touched. Version stays 2.17.0 (provisional), closeOnQuit default unchanged.

## Commits
1. `0c5b5da` feat: settings.json backup before migration
   - New `src/main/settings-backup.ts`: `backupBeforeMigrate(file)` copies `settings.json` to `settings.json.v2.16.bak` with COPYFILE_EXCL. It returns false and does nothing if the file or the `.bak` already exists, so the original v2.16.3 copy survives later migrations.
   - `src/main/main.ts` `loadSettings`: when `r.changed && s`, calls it in try/catch (failure is logged, startup continues), then `saveSettings()`. `applySavedSettings` is unchanged and pure.
   - New `tests/unit/settings-backup.test.js` (temp dir): backup created once with identical content, not overwritten by a second migration, no file on first run (nothing to copy), and main.ts calls it only inside the `r.changed && s` branch. "No backup when nothing changes" is covered by that last structural check plus the existing idempotence test (second load gives `changed:false`), not by a run of the full `loadSettings` (it needs electron).
2. `b7cbecb` ci: `site` job `if: startsWith(github.ref, 'refs/tags/v')`, comment updated. Nothing else in the workflow changed (`release` job, triggers, other jobs untouched).

## Tests (run once on the tree with both changes)
| Check | Result | Last run on this branch |
|---|---|---|
| `npm run typecheck` | pass (0 errors, 0 warnings) | pass |
| `npm test` | 201/201 pass (first run showed 1 failure: my new test required a `gen/` build that does not exist; fixed to bundle with esbuild like upgrade-v2.16.3.test.js) | 197 tests before my 4 new |
| `caffeinate -d -i npm run test:ui run` | 202/203, only `pine: ... Copy puts it on the clipboard` fails | 202/203, same single failure; no flaky ones failed, no rerun needed |

## Jobs by ref (workflow triggers: push to `feat/**`, tags `v*`, workflow_dispatch)
Jobs: test, android, mac, windows (all need test), site (needs test), release (needs android, mac, windows).

| Event | Before | After |
|---|---|---|
| push feat/price-tracker-app | test, android, mac, windows, site (gh-pages force push), release (pre-release `build-N`) | test, android, mac, windows, release (pre-release `build-N`). **site skipped** |
| push feat/framework-migration | test, android, mac, windows. site and release skipped ('framework' in ref name) | same |
| push tag v2.17.0 | all 6; release creates the full release `v2.17.0` | same (site publishes) |
| push integration/upgrade-from-price-tracker-app | none (does not match `feat/**` or `v*`) | none |

I kept the `release` job's 'framework' exclusion: removing it would let feat/framework-migration pushes create public pre-releases, which is a change beyond site publishing. Side effect: a manual workflow_dispatch from any branch no longer publishes the site either. A `v*` tag always publishes the site, even one pointing at a framework commit (same as before).

The workflow cannot be run locally. It was checked by parsing with js-yaml (jobs, needs and `if` values read back as above) and by reading; actionlint is not installed. The table is from reading the conditions, not from a run.

## Where the .bak is documented
Only here and in the commit message plus a comment in `settings-backup.ts`; there is no existing release-notes file or notice text to extend (the in-app log line, "สำรอง settings.json เดิมไว้ที่ settings.json.v2.16.bak ก่อนย้ายข้อมูล", is written when the copy is made). An old build reads it only if the user restores the copy by hand.

## Remains for the user
- Final version number (2.17.0 vs 3.0.0) and tag name.
- Other open decisions in report.md section 8: VCG removal confirmation, order of publishing the site vs the app (the site now publishes only on the tag), hands-on testing scope; also closeOnQuit default and notifying old users.
- Check `build-site.js` against the framework build before the first tag (untested).
- Updating the live branches (feat/price-tracker-app, feat/framework-migration, main) and pushing this branch: not done.
