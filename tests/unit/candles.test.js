// src/core/candles.ts: zero / missing prices never become a bar
const test = require('node:test');
const assert = require('node:assert');
const { isValidBar, cleanBars, validPrice, mergeQuote } = require('../../gen/candles.js');

const bar = (time, p) => ({ time, open: p, high: p + 10, low: p - 10, close: p });

test('validPrice: only finite numbers above 0', () => {
  for (const v of [0, -1, NaN, Infinity, null, undefined, '', '96800']) assert.strictEqual(validPrice(v), false, String(v));
  assert.strictEqual(validPrice(96800), true);
});

test('cleanBars drops zero, negative, NaN and empty-string rows', () => {
  const rows = [bar(0, 96800), { ...bar(3600, 96800), open: 0 }, { ...bar(7200, 96800), low: -5 }, { ...bar(10800, 96800), close: NaN },
    { ...bar(14400, 96800), high: '' }, { ...bar(NaN, 96800) }, bar(18000, 96900)];
  assert.deepStrictEqual(cleanBars(rows).map((c) => c.time), [0, 18000]);
  assert.strictEqual(isValidBar(null), false);
});

test('mergeQuote ignores bid 0 / null / NaN: bars unchanged, low not pulled to 0', () => {
  for (const bid of [0, null, NaN, undefined, -1]) {
    const bars = [bar(0, 96800), bar(3600, 96800)], before = JSON.stringify(bars);
    assert.strictEqual(mergeQuote(bars, bid, 3700, 3600, 0), false);
    assert.strictEqual(JSON.stringify(bars), before);
  }
  assert.strictEqual(mergeQuote([], 96800, 3700, 3600, 0), false);
});

test('mergeQuote updates the forming bar for the same period', () => {
  const bars = [bar(0, 96800), bar(3600, 96800)];
  assert.strictEqual(mergeQuote(bars, 96700, 3700, 3600, 0), true);
  assert.deepStrictEqual(bars[1], { time: 3600, open: 96800, high: 96810, low: 96700, close: 96700 });
  assert.strictEqual(mergeQuote(bars, 96900, 3800, 3600, 0), true);
  assert.deepStrictEqual(bars[1], { time: 3600, open: 96800, high: 96900, low: 96700, close: 96900 });
});

test('mergeQuote appends a new bar for a later period (with a timezone offset)', () => {
  const tz = 7 * 3600, bars = [bar(3600 + tz, 96800)];
  assert.strictEqual(mergeQuote(bars, 97000, 7300 + tz, 3600, tz), true);
  assert.deepStrictEqual(bars[1], { time: 7200 + tz, open: 97000, high: 97000, low: 97000, close: 97000 });
  assert.strictEqual(mergeQuote(bars, 97100, 100 + tz, 3600, tz), false);   // older period: ignored
  assert.strictEqual(bars.length, 2);
});
