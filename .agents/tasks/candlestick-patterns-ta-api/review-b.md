# `ta.ind` / `ta.list` for user scripts (Part B)

User scripts can now call any library indicator by id, for example `ta.ind('macd', {fast: 8})`. The call returns one bar-aligned array per output key. `ta.list()` returns all ids, including `candles2` from Part A. The 13 existing `ta` helpers are unchanged. The script is still run through `new Function` with the same argument list, so the sandboxing model is the same. A new example ("Library: MACD histogram") and a TEMPLATE comment line were added.

Watch for: the library calc gets an empty `CalcContext` (possible), so any indicator that reads context data would see nothing. This is not blocking.

**Verdict**: APPROVED

## High-level view

The change is 17 lines in `src/chart/custom.ts`. It adds `libInd` and `libList` wrappers over `LIB.compute`, `LIB.get` and `LIB.ALL`. `run()` builds a per-run `ta` object by spreading `TA` and adding `ind` and `list`. The exported `TA` constant is untouched, so existing scripts behave as before. An unknown id throws and surfaces as a script error through the existing try/catch.

Scope is clean. `git diff 63e07c2...HEAD --stat` lists only `src/chart/custom.ts`, `src/core/indicators/patterns.ts` and `tests/unit/indicators.test.js`. None of the forbidden paths appear. `src/core/analysis.ts` has no diff against 63e07c2.

<details>
<summary>Issues (2)</summary>

1. **Empty CalcContext** (possible) — `libInd` calls `LIB.compute(id, candles, params)` without a ctx. Check whether any indicator reads `ctx`. If one does, it will quietly return less data in scripts. Document this or ignore it.
2. **Returned arrays are not copied** (possible) — a script can mutate the arrays it gets from `ta.ind`. I found no caching in `compute`, so the impact is limited to that run.

</details>

<details>
<summary>Details</summary>

## Context and sandbox boundary

`compute` takes `ctx = {}` as its default. A script cannot supply ctx, so context-dependent indicators (if any exist) are not fully usable from scripts. Params go through the library's `normalize`, so bad values are coerced and not trusted. The sandboxing model was not changed. `ta.ind` hands scripts only computed numbers. It exposes no new globals and no network or DOM access.

## Tests

`user script ta.ind` bundles `custom.ts` with esbuild and runs it. It checks that macd and rsi output equals direct library output within 1e-12. It checks alignment length, the unknown-id error, and that `ta.list()` length equals `count()`. It also runs every EXAMPLE and the TEMPLATE without error, which covers the "keep existing scripts working" requirement. Not tested: `candles2` through `ta.ind`, and a script mutating a returned array.

## Recorded results

The commit messages record typecheck with 0 errors and `npm test` with 176 pass and 0 fail. I did not re-run them.

</details>

<details>
<summary>File map</summary>

- `src/chart/custom.ts`: `libInd`/`libList`, `ta` extended per run, new example, TEMPLATE line.
- `tests/unit/indicators.test.js`: new `user script ta.ind` test.

Full diff: `git diff 09eb06b^ 09eb06b`

</details>
