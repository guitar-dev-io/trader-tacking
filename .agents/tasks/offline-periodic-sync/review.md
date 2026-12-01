# Review: offline mode + periodic sync (63e07c2, 6b77de7 vs 19e2bbd)
Verdict: APPROVED, no blockers.

## Requirements
- Offline mode and periodic sync are both implemented: scheduler (60 s tick, default 15 min, Off/5/15/30/60 in Settings > conn), online-return trigger, prefetch of up to 5 watchlist symbols (500 bars, MT5 only) into the IndexedDB candle cache, 60-entry LRU prune, titlebar `#sync-pill`, "sync now" button.
- The defaults (what is stored, interval and configurability, UX) match plan.md and are sensible. Existing behaviour is unchanged for a user who does nothing, except for background cache refreshes.
- No path on the protected list is in the diff (checked with `git diff --name-only`). `src/app/news.ts` is untouched.

## Correctness checks
- The cache key for prefetched entries (`source|symbol|tf.type`) matches `CACHE.key()` (`S.tf` is the type), so a restore finds them.
- Slot `sync` is routed to `ui.sync.onMsg` before the main-chart fallback, so prefetch data never reaches the main chart. The request uses `inclusive:false`, so no live SUB remains. Main and mt5 code is slot-generic. `chartError` for the slot is ignored and the 8 s timeout moves on.
- Nothing is fetched while offline (`runNow` returns early). Prefetch runs only when the state is `online`.
- `S.cachedAt` is set in `restore()` and cleared when live history arrives, so the pill shows only while cache data is displayed and the state is not online.

## Verification evidence
- Commit messages and report: typecheck 0 errors, 0 warnings; unit tests 146/146 (7 new offline-sync tests); UI 70/74.
- ui-baseline.txt (base 19e2bbd) contains the same 4 failures: tools section, 2 smart-alerts, suite crash on null `.click`. `claude: perf measurement` timed out at base once (flaky) and passed after the change. The new UI check passes. The report states this clearly.

## Non-blocking notes
- `src/app/learn.ts` (monotonic sim order ids) is outside the plan. It is a small, flagged fix for a same-millisecond id collision that made a UI check fail on this branch. The cause on this branch is not established, but the change is harmless and correct.
- `lastSyncAt` is set even when the prefetch step was skipped (state `limited`), and the scheduled calendar refresh is non-forced, so it happens at most hourly. Both are minor and match the reported defaults.
