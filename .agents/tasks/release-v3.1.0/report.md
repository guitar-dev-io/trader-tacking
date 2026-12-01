# Final report, release v3.1.0

## 1. Outcome
- Release commit: `be26f0acfc4e5e92375542f0ba55f37cf4a316e1` ("chore: bump version to 3.1.0").
- `origin/feat/v3-fixes` -> be26f0a (was ad18a90, fast-forward).
- `origin/feat/price-tracker-app` -> be26f0a (was 6dfb195, fast-forward).
- Tag `v3.1.0` (annotated, tag object 6a55b62) -> be26f0a (`v3.1.0^{}`).
- Local `main`: `git rev-parse main` = 82be1f92cab9635d026046630db37e2429a0ca61, unchanged.
- Remote `main`: the publish log shows pushes only to the two feature branches and the tag. `origin/main` is currently dce4573. The setup step recorded only local main, so I have no earlier record of remote main to compare against. No step of this release pushed to it.
- Other worktrees (checked with `git worktree list`): `.worktrees/multi-symbol` 82be1f9, `.worktrees/release-v3.0.1` ad18a90, `.worktrees/trading-actions` 82be1f9. These are at their recorded commits, with no sign of change.
- The tags `build-132` and `build-133` also point at be26f0a (created by CI).

## 2. Old tips and rollback (NOT executed)
- `origin/feat/v3-fixes`: ad18a90c87d14d6cb781fc126999d6840657eb21
- `origin/feat/price-tracker-app`: 6dfb195d032cb0a46c40f54893dda7ef28fd0b76
- `main` and `feat/multi-symbol`: 82be1f92cab9635d026046630db37e2429a0ca61
- Rollback (saved in rollback.md; both branch tips are now be26f0acfc4e5e92375542f0ba55f37cf4a316e1):
```
git push --force-with-lease=feat/v3-fixes:be26f0acfc4e5e92375542f0ba55f37cf4a316e1 origin ad18a90c87d14d6cb781fc126999d6840657eb21:refs/heads/feat/v3-fixes
git push --force-with-lease=feat/price-tracker-app:be26f0acfc4e5e92375542f0ba55f37cf4a316e1 origin 6dfb195d032cb0a46c40f54893dda7ef28fd0b76:refs/heads/feat/price-tracker-app
git push origin :refs/tags/v3.1.0
```
This does not remove the GitHub releases v3.1.0, build-132 and build-133, or the gh-pages deploy.

## 3. Merge conflict resolutions (from merge-notes.md)
Method: cherry-pick of 6dfb195..feat/multi-symbol onto origin/feat/v3-fixes (ad18a90), linear history. 03d9a69 ("integration check", message only) became empty and was skipped.
| Commit | File | Resolution |
|---|---|---|
| 02d7f9f | scripts/build-core.mjs (NODE_ONLY) | union: 'candles', 'drawing-ops' (v3-fixes) and 'symbol-catalog' (multi-symbol) |
| 11c9f0a | src/pages/dashboard/index.ts (DASH API return) | kept `addChart` and the v3-fixes feeds() that reports `min` |
| 11c9f0a | tests/ui/run.js | kept both scenario calls, titlebar first, then multi-symbol |
| a54c23f | scripts/build-core.mjs (NODE_ONLY) | union, ends `..., 'symbol-catalog', 'mt5-trade'` |
93d0640 and 82be1f9 applied cleanly. Preserved v3-fixes items (journal and dashboard buttons, #sym-title shrink, title-bar click fix, drawings on dashboard widgets, hide/show drawings, BTCUSD zero-bar fix, layout button, Forex Factory off by default, LICENSE) were verified by file inspection. Typecheck after the merge: 0 errors.

## 4. Trading safety review (safety-review.md, safety-gate.json)
Verdict: APPROVED. Pass 1 was CHANGES_REQUESTED, pass 2 approved. The evidence was recorded test runs plus one spot-check. The reviewer did not re-run the tests.
| Check | Result |
|---|---|
| 1. Trading off by default, switched on in settings | PASS |
| 2. Every order or close needs explicit confirmation in the renderer | PASS (renderer only, by design, see N1) |
| 3. Main-process bridge refuses TRADE unless the gate is on | PASS after fix 922d1ba (FAIL in pass 1) |
| 4. No TRADE reachable from MCP/Claude, remote API, deep links or alerts | PASS after fix 922d1ba (FAIL in pass 1) |
| 5. EA backstop 20 per 10 s and limits as documented | PASS |
| 6. EA 1.10 .mq5 handling of control characters and parameters | PASS |
| 7. Tests and recorded verification | PASS |

Findings:
- F1 (blocking, resolved in 922d1ba). A line break in a symbol name (for example via `POST /api/symbols`, MCP `add_symbol` or `open_chart`) put a second line on the EA socket. The spot-check showed the EA socket received `TRADE|9|CLOSE|123|0`. That bypassed the trading switch, the terms and the confirmation. Fix: `send(line, allowTrade=false)` in `src/main/mt5.ts` refuses control characters and any `TRADE|` line unless it comes from `tradeOne`. Unsafe symbols are rejected in `addSymbol`, `resolve` and `watch`. Two new tests in `mt5-trade-bridge.test.js` failed before and pass after. 922d1ba is an ancestor of be26f0a.
- N1: the confirmation is enforced only in the renderer (documented design).
- N2: `Bridge.trade()` has no gate of its own. `runTrade` is its only caller, and `send()` now also refuses stray TRADE lines.
- N3: the EA rate limit uses `TimeLocal()`, so clock steps affect the backstop window.
- N4: "close all" is refused as a whole for a position over 10 lot or more than 20 positions (documented limits).
- The EA 1.10 .mq5 was not compiled in MetaEditor (stated in commit b774b49).

## 5. Test results
Head be26f0a (test-results.md):
- `npm ci`: exit 0.
- `npm run typecheck`: exit 0.
- `npm test`: 282/282 pass.
- `npm run test:ui`: 373/374. The one failure is the known "pine: modal shows a v6 script ... Copy puts it on the clipboard".

Publish log: `git fetch origin --tags` showed origin/feat/v3-fixes still at ad18a90 and origin/feat/price-tracker-app at 6dfb195. No rebase was needed, so there was no re-test after a rebase. Both remote tips were ancestors of HEAD. Tag v3.1.0 did not exist before. Pushes: `ad18a90..be26f0a` and `6dfb195..be26f0a`, then the annotated tag v3.1.0, then `ls-remote` confirmed the tips.

## 6. CI results (ci-results.md)
Repo https://github.com/guitar-dev-io/trader-tacking. Workflow "Build apps", commit be26f0a, all three runs `success`, no failed jobs:
| Trigger | Run id | Jobs |
|---|---|---|
| feat/v3-fixes | [46674783451](https://github.com/guitar-dev-io/trader-tacking/actions/runs/46674783451) | test, android, windows, mac, release success; site skipped |
| feat/price-tracker-app | [46674791089](https://github.com/guitar-dev-io/trader-tacking/actions/runs/46674791089) | test, windows, android, mac, release success; site skipped |
| tag v3.1.0 | [46674796249](https://github.com/guitar-dev-io/trader-tacking/actions/runs/46674796249) | test, mac, site, windows, android, release success |

Releases:
- Release v3.1.0 (Latest, not pre-release): https://github.com/guitar-dev-io/trader-tacking/releases/tag/v3.1.0
- Pre-release build-132: https://github.com/guitar-dev-io/trader-tacking/releases/tag/build-132
- Pre-release build-133: https://github.com/guitar-dev-io/trader-tacking/releases/tag/build-133
- Assets, same in all three: Price-Tracker-3.1.0-win-x64.zip, Price-Tracker-android-3.1.0.apk, Price-Tracker-mac-arm64.zip, Price-Tracker-mac-x64.zip, Price-Tracker-portable-3.1.0.exe, Price-Tracker-Setup-3.1.0.exe.
- The CI step did not map build-132 and build-133 to specific branches. Both target be26f0a.

gh-pages: the tag run's `site` job (step "Publish to gh-pages branch") succeeded. gh-pages now points to f5cde9f4831e93f5484f69b9fb53dc028e790306 ("site: be26f0a").

## 7. APK signing state
The APK was NOT signed with the release key. All three android jobs fell back to the debug key, the same failure as v3.0.0. The "Signing key (optional, from secrets)" step logged:
```
##[warning]Can't add secret mask for empty string in ##[add-mask] command.
##[warning]Cannot open the keystore with ANDROID_KEYSTORE_PASSWORD (keytool error: java.io.IOException: keystore password was incorrect). Building with the debug key instead — fix the secret to sign with your key.
```
"Using release key" was never printed. `KS_PW` was blank in the step env, so the secret is probably empty or unset. That is likely, not proven, because secret values cannot be read. The APK's signature itself was not inspected, because the log has no apksigner output.

## 8. Needs the user's action
- Fix the `ANDROID_KEYSTORE_PASSWORD` repo secret (empty or wrong), then rebuild to get a release-key APK. Until then the v3.1.0 APK is debug-signed and will not upgrade over a release-key install.
- Compile EA 1.10 (`mt5/PriceTrackerBridge.mq5`) in MetaEditor before use. It was never compiled in this workflow.
- The pine clipboard check is the known UI test failure. It still needs a manual look (373/374).
- Non-blocking safety notes N1 to N4 are open for your decision. N1: trade confirmation is enforced only in the renderer.
- `main` (local 82be1f9, remote dce4573) does not contain this release. Merging it was not part of these steps. The remote main tip differs from local main, and this workflow did not change either.
- Not merged and not removed, left as they were: local branch and worktree `feat/multi-symbol` (.worktrees/multi-symbol), `trading-actions` (.worktrees/trading-actions), and `release-v3.0.1` (.worktrees/release-v3.0.1). The branch `release-v3.1.0` was also kept.
- A leftover Electron process tree is still running and was not touched. `ps` shows only unrelated Electron apps (KiroCrew, Claude, VS Code crashpad handlers), so check which one you meant.
- `.agents/`, `.playwright-mcp/` and `.worktrees/` are untracked in the main checkout. Nothing was committed there.
- Rollback commands are in rollback.md and were not run.
