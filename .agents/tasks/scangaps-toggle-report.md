# scanGaps / "ข้อมูลขาด … แท่ง" yellow lines: findings

## Summary
1. **Yes.** `src/app/data-trust.ts` produces them. `scanGaps()` (line 79) only *computes* gaps; `draw()` (line 87) paints them.
2. **No existing toggle.** No setting, UI control or config turns them off. `ui.trust.draw` is called unconditionally from `src/chart/draw.ts:299`.
3. **Smallest change:** one early-return in `draw()` driven by a persisted store key (diff below). It is not applied.

## Evidence
- `src/app/data-trust.ts:79-84` `scanGaps()`: calls `DT.findGaps(times, tf().sec, S.symbol, { offset: TZ, holidays: opts.holidays })` (from `src/core/data-trust.ts`) and fills the module-level `gaps`. It runs on the chart `'loaded'` event (line 85) and every 5 s (line 86).
- `src/app/data-trust.ts:87-94` `draw(_W, H)`: for the last 30 gaps it adds an SVG `rect` of full chart height. The rect has fill `#f6c34314`, stroke `#f6c34388`, `stroke-dasharray: '3 3'` and class `gap-mark`. That is the yellow dashed vertical "line" (a band whose two edges are dashed). It also writes `txt(..., 'ข้อมูลขาด ${g.missing} แท่ง', '#f6c343', ...)` at y=14.
- `src/app/data-trust.ts:96` exports it as `ui.trust = { get, note, medianSpread, draw, gaps, opts }`.
- `src/chart/draw.ts:299`: `if (ui.trust) ui.trust.draw(W, H);` runs on every chart redraw. There is no flag check, and `S.showSessions` (line 296) guards only the sessions overlay.
- Existing options: `opts` (line 18) = `DEFAULT_TRUST` (`src/core/data-trust.ts:26`: staleSec, closedAfterSec, spreadMult, minSamples, holidays) merged with `store.get('trust.opts', {})`. None of these keys disable gap drawing. Nothing in `src` calls `store.set('trust.opts')`, so there is no UI for it either.
- Other consumers of gaps: the chip tooltip (line 65) and `ui.trust.gaps()`. Both are unaffected by hiding the drawing.
- Why the gaps appear: `findGaps` reports missing candles outside market-closed times. A real data hole (broker or history missing) triggers it, so hiding it hides a data-quality warning.

## Proposed change (not applied)
`src/app/data-trust.ts`, around lines 77-94. Use a new store key, `trust.showGaps`, default true, so behaviour is unchanged unless the user sets it.

```diff
 let gaps: Gap[] = [], gapKey = '';
+let showGaps: boolean = store.get('trust.showGaps', true);
@@
 function draw(_W: number, H: number): void {
+  if (!showGaps) return;
   for (const g of gaps.slice(-30)) {
@@
-ui.trust = { get, note, medianSpread, draw, gaps: () => gaps.slice(), opts };
+ui.trust = { get, note, medianSpread, draw, gaps: () => gaps.slice(), opts,
+  setShowGaps: (v: boolean) => { showGaps = v; store.set('trust.showGaps', v); view.dirty = true; } };
```
If `ui.trust` is typed, add `setShowGaps` to that type (`src/ui/registry`). The user can then switch it off from the devtools console, or, for a real control, from a checkbox in the settings UI that calls `ui.trust.setShowGaps`. The existing settings UI was not inspected, so the checkbox location is open.

Zero-code alternative: hardcode `return;` at the top of `draw()`. This is not persisted and is not recommended.

## Conclusions and recommendations
- The source is confirmed and there is no current way to turn it off.
- Apply the diff above, plus a small settings checkbox. Keep the chip tooltip's gap count so the data-hole information is not lost completely.
- If the gaps are false positives (for example, a holiday or session not recognised), a better fix is to add the date to `opts.holidays` through `store` key `trust.opts`, which is the only existing config.
