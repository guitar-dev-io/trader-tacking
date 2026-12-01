# Drawings app → MT5, phase 1 (EA 1.06, one commit 6591491)

The change sends the open symbol's app drawings to MT5 charts as `PTD_<id>` chart objects through new `OBJ`, `OBJSYNC` and `OBJCLR` lines. The mapping is a pure module (`src/core/mt5-drawings.ts`). The main process sends per account and waits for an `objs` ack. A renderer timer checks every 1.5 s and sends only on change. Settings has the toggle (default OFF), an account select, "send now" and "remove everything". The EA has no order calls, only creates, updates or deletes `PTD_*` objects, and is gated by the `draw` hello capability and build 106. The report opens with the mobile verdict: drawings do not reach MT5 mobile. It cites a broker help page and the MetaQuotes mobile help, and it says the claim is untested on a phone. That is an honest verdict.

Watch for: (1) the main-process "unchanged" cache can skip a resend when the MT5 chart is opened or changed later, which contradicts the report's "app resends on symbol switch" and manual step 6 (confirmed, non-blocking). (2) The MQL5 is uncompiled; reading found no syntax or logic errors (confirmed by reading). (3) `site/index.html` and `site/privacy.html` still say the EA is read-only (confirmed, outside the brief, flagged by the coder).

**Verdict**: APPROVED

## High-level view

Direction and compatibility are handled correctly. Only app → MT5 exists. The key is the app drawing id, and the `PTD_` prefix leaves room for another prefix for MT5-originated objects later. Old EAs ignore the lines, and the app refuses to send unless the hello caps contain `draw`, so old/new pairs in both directions behave as before.

Trading safety holds. The EA diff adds no order or trade calls, and every delete path checks the `PTD_` prefix. Objects show on all timeframes and are not selectable. Time goes out as UTC and the EA adds its server−GMT offset, the same one used for bars. The broker symbol is resolved per account bridge.

The deduplication has a gap. Both the renderer and the bridge skip an unchanged resend, so objects are not re-created on a chart opened or re-symbolled afterwards until the user presses "send now".

Requirements check: the constraint paths are untouched (the diff lists 15 files, none forbidden). README is updated and truthful. The commit message records typecheck clean, `npm test` 157/157 (base 146, +11) and UI 70/74 with the same 4 failures as the baseline. I did not re-run them. The report covers mapped and skipped tools, timezone, multi-account behaviour, permissions and manual steps.

<details>
<summary>Issues (4)</summary>

1. **Unchanged-cache skips late charts** (confirmed, non-blocking) — `drawSync` returns `unchanged` when the per-symbol signature matches, so switching the app symbol away and back, or opening the MT5 chart later, does not redraw. Either drop the cache on symbol switch or clear the cache entry when the EA reports `charts: 0`. Otherwise correct the report and manual step 6, which promise a resend.
2. **MQL5 uncompiled** (confirmed) — compile with F7 on a real MT5 before release. Reading found no syntax or logic errors in the added code. Array parameters and `ObjectName(cid,i,-1,-1)` are the report's own watch points.
3. **Site pages still claim "read-only"** (confirmed, outside brief) — reword `site/index.html` and `site/privacy.html` before release, since the privacy page makes the claim.
4. **Empty list on startup could prune** (possible) — if drawings for a symbol load late, an empty `OBJSYNC` would delete that symbol's `PTD_` objects until the next change. Check that drawings are loaded before the first push.

</details>

<details>
<summary>Details</summary>

### Cache versus late chart open

The renderer's `lastSig` only guards consecutive identical sends. The bridge's `st.drawn` map is keyed by broker symbol and holds the last sent signature. After A → B → A, the renderer sends A and the bridge answers `unchanged` without contacting the EA. The EA's stale-object cleanup (tooltip symbol differs from chart symbol) also only runs when an `OBJSYNC` is actually sent. "Send now" passes `force` and works as the escape hatch.

### EA reading notes

`DrawObj` reads fields up to `f[13]` after requiring 14 fields, and text is optional. Empty trailing key lists and empty text are handled with the `n` checks. Object type changes are handled by delete and recreate. `%` is decoded last, which matches the app's encoder. Names are `PTD_` plus a key limited to `[A-Za-z0-9_-]`, 40 chars. A user object that happens to be named `PTD_*` would be touched, which is acceptable given the documented prefix.

### Timeframe and mobile

All timeframes (`OBJ_ALL_PERIODS`), matching the app where drawings are not tied to a timeframe. Mobile: not shown, as documented at the top of the report.

</details>

<details>
<summary>File map</summary>

Full diff: `git diff 63e07c2...HEAD` in the worktree.

- mt5/PriceTrackerBridge.mq5: EA 1.06, OBJ/OBJSYNC/OBJCLR handlers
- src/core/mt5-drawings.ts: pure mapping and line format
- src/core/mt5-protocol.ts: new commands and `objs` message
- src/main/mt5.ts, main.ts, ipc.ts, preload.ts: per-account drawSync/drawClear and IPC
- src/app/mt5-drawings.ts, app.ts, ui/registry.ts, ui/settings/Settings.svelte: debounce loop and Settings UI
- scripts/build-core.mjs: registers the new core module
- tests/unit/mt5-drawings.test.js, ea-update.test.js: new tests, build 106
- README.md: EA claim reworded

</details>
