// src/core/pine-export.ts — chart indicators in the TradingView export: price-chart ones (SMA, EMA, BB…) are
// plotted by the drawings script with ta.* calls; pane ones (RSI, MACD…) get a script each (overlay=false).
const { test } = require('node:test');
const assert = require('node:assert');
const PINE = require('../../gen/pine-export.js');

test('overlay indicators go into the drawings script as ta.* plots with the same inputs and colours', () => {
  const r = PINE.toPine([], { symbol: 'XAUUSD', fibLevels: [], fibExtLevels: [], indicators: [
    { type: 'sma', params: { period: 200, source: 'close' }, name: 'SMA 200' },
    { type: 'ema', params: { period: 21, source: 'hl2' }, colors: { v: '#ff0000' } },
    { type: 'bb', params: { period: 20, mult: 2.5, source: 'close' } },
    { type: 'rsi', params: { period: 14 } },            // pane: not in the overlay script
    { type: 'kama', params: {} },                         // no Pine equivalent: left out
  ] });
  assert.match(r.code, /indicator\(".*", overlay=true/);
  assert.match(r.code, /i1 = ta\.sma\(close, 200\)\nplot\(i1, "SMA 200"/);
  assert.match(r.code, /i2 = ta\.ema\(hl2, 21\)\nplot\(i2, "EMA 21", color=color\.new\(#ff0000, 0\)/);
  assert.match(r.code, /\[i3m, i3u, i3l\] = ta\.bb\(close, 20, 2\.5\)/);
  assert.doesNotMatch(r.code, /ta\.rsi|kama/i);
  // plots are global (outside the "if barstate" block)
  assert.ok(r.code.split('\n').filter((l) => /^plot\(/.test(l)).length === 5);
});

test('pane indicators: one script each; RSI / MACD / Stochastic / ADX map to ta.*', () => {
  const s = PINE.pinePaneScripts([{ type: 'rsi', params: { period: 9, source: 'close' } }, { type: 'macd', params: { fast: 8, slow: 21, signal: 5, source: 'close' } },
    { type: 'stoch', params: { k: 14, smooth: 3, d: 3 } }, { type: 'adx', params: { period: 14, adx: 14 } }, { type: 'sma', params: { period: 5 } }], 'EURUSD');
  assert.equal(s.length, 4);
  for (const x of s) assert.match(x.code, /^\/\/@version=6\n[\s\S]*indicator\(".*EURUSD", overlay=false\)/);
  assert.match(s[0].code, /ta\.rsi\(close, 9\)/); assert.match(s[0].code, /hline\(70/);
  assert.match(s[1].code, /ta\.macd\(close, 8, 21, 5\)/); assert.match(s[1].code, /style=plot\.style_columns/);
  assert.match(s[2].code, /ta\.sma\(ta\.stoch\(close, high, low, 14\), 3\)/);
  assert.match(s[3].code, /ta\.dmi\(14, 14\)/);
  assert.deepEqual(PINE.pineIndicators([{ type: 'zigzag', params: {}, name: 'ZigZag 1' }]).skipped, ['ZigZag 1']);
  for (const id of ['sma', 'ema', 'rsi', 'bb', 'macd']) assert.ok(PINE.PINE_SUPPORTED.includes(id), id);
});
