# Prepare v3.2.1
- Target: release/3.2.0 (== origin/main == tag v3.2.0, the latest v* release users get). Local main has 3 unpushed commits, so it was not used.
- Version: 3.2.0 -> 3.2.1 (package.json, package-lock.json); tag v3.2.1 not yet pushed.
- Worktree: /Users/anuwat.t/_private/trader-tacking/.worktrees/release-3-2 (clean before merge)
- Merged: 6be0cdf fix: remove yellow data-gap bands and 'ข้อมูลขาด N แท่ง' labels (only commit in release/3.2.0..feat/price-tracker-app; 4 files)
- Tests: typecheck 0 errors; npm test 282/282; test:ui 421-422/423 over several runs; failures vary per run (pine clipboard, dashboard delete phone), flaky and unrelated to gap code.
- Head: 309e4d9c7ec89d4739cd1f6eb13bf3cfea678509
