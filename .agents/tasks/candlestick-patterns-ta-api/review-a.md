# Extended candlestick pattern markers ('candles2')

Adds a separate marker-only indicator `candles2` in `src/core/indicators/patterns.ts`. It detects 19 pattern families (25 pattern names) from the priority-1 list, with one bool toggle per family, bull/bear/neutral toggles, a trend lookback and a tweezer tolerance. `analysis.ts` and the existing `candles` indicator are untouched, so D2 is respected. The coder recorded typecheck 0 errors and npm test pass 175 / fail 0 in the commit message. The suites were not re-run. Skipped patterns (P2/P3) are listed in the commit message.

Watch for: (1) the trend filter compares a single close against the close N bars earlier, so it is a weak context check (confirmed, minor); (2) gap rules accept "opens at or beyond the prior close" instead of a true gap, which is documented in the code (confirmed, by design); (3) the file header comment still says the chart markers and analysis "always agree", which is no longer true for the new indicator (confirmed, cosmetic).

**Verdict**: APPROVED

## High-level view

The new detector is a table of per-family rule functions that share one ATR(14) pass. Each rule reads only bar i and earlier bars and places its marker on the last bar of the pattern, so there is no look-ahead. The indicator is therefore not flagged as repainting, and the repaint-list test stays correct.

Rules match the public textbook definitions. Thresholds are documented in comments: doji body <= 10% of range, long body >= 0.8 ATR, marubozu shadows <= 5% of range, soldiers/crows opposite-shadow <= 30% of body, hammer-type shadows >= 2x body, tweezer tolerance 0.1 ATR. Reversal patterns require a preceding trend. Continuation-neutral shapes (marubozu, spinning top, doji types) do not.

Registry coverage is one combined indicator. This keeps the picker uncluttered, adds no new UI, and moves count() from 104 to 105. Thai name and description are present. Tests cover each family with positive, negative and mirrored cases, plus a prefix-stability check for look-ahead.

<details>
<summary>Issues (3)</summary>

1. **Weak trend filter** (confirmed, minor) — `trendBefore` compares only two closes. A choppy series can pass or fail it spuriously. Acceptable for marker-only use. Consider a slope or SMA check later if false markers prove noisy.
2. **Stale header comment** (confirmed, cosmetic) — the file header says the markers and the analysis "always agree". Reword it to say that this applies to `candles` and `tdseq` only.
3. **Context-free doji direction** (confirmed, minor) — Dragonfly is always tagged bullish and Gravestone always bearish, with no trend requirement. Textbook usage is trend-dependent, so these markers will fire in the middle of trends. The bull/bear toggles can hide them.

</details>

<details>
<summary>Details</summary>

### Rule correctness against public definitions

Harami, Harami Cross, Piercing, Dark Cloud, Three Inside, Three Outside, Morning/Evening Doji Star and Abandoned Baby match their standard definitions. Baby requires the doji's whole range to clear both neighbours. Doji Star requires the star body to sit at or below bar 1's close. Soldiers and crows require each open inside the prior body and each close beyond the prior close. Tweezer compares highs or lows within 0.1 ATR after a trend. Hanging Man and Inverted Hammer use shadow ratios and a trend precondition. The "open at or beyond the prior close" relaxation for gaps is documented as a forex/CFD accommodation.

### Look-ahead

Every test function indexes only i, i-1, i-2 and the trend lookback behind them. ATR is causal. The look-ahead test appends three extra bars and asserts the markers up to the pattern bar are unchanged, which is a valid prefix-stability check.

### Neutrality of the existing analysis

The final registry test asserts that `candles` still matches `_patterns` output, and the diff touches no file outside `patterns.ts` and the test file. None of the prohibited paths are modified.

### Test coverage

One parameterized test per family covers positive, negative and mirrored cases, plus a registry test. Not tested: toggle isolation per family beyond the all-off case, the `trend` and `tol` parameters being honoured, and the pattern-overlap case where several families mark the same bar.

</details>

<details>
<summary>File map</summary>

- `src/core/indicators/patterns.ts`: new family table, `extraMarkers`, `candles2` registry entry.
- `tests/unit/indicators.test.js`: per-family tests and a registry test.

Full diff: `git diff 63e07c2...HEAD` in the worktree.

</details>
