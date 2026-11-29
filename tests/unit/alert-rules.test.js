// src/core/alert-rules.ts — smart alert rules (pure). Synthetic candles + engine-shaped results.
const { test } = require('node:test');
const assert = require('node:assert');
const R = require('../../gen/alert-rules.js');
const AN = require('../../gen/analysis.js');
const BOUNCE = require('../../gen/bounce.js');

const T0 = 1_790_000_000;                                   // seconds
const bar = (i, o, h, l, c) => ({ time: T0 + i * 3600, open: o, high: h, low: l, close: c });
const flat = (n, p = 100) => Array.from({ length: n }, (_, i) => bar(i, p, p + 0.5, p - 0.5, p));
const rule = (kind, extra = {}) => ({ id: 'r1', kind, symbol: 'XAUUSD', enabled: true, once: false, cooldownMin: 0, ...extra });
const zone = (lo, hi, extra = {}) => ({ lo, hi, born: 0, types: ['ob'], main: 'ob', score: 3, stars: 3, why: [], entry: hi, sl: lo - 1, risk: 1, tp1: hi + 2, tp2: hi + 4, rr1: 2, rr2: 4, dist: 0, distAtr: 0, status: 'wait', pattern: null, stat: null, ...extra });
const B = (buy = [], sell = [], sweeps = []) => ({ buy, sell, stats: { buy: {}, sell: {} }, price: 100, atr: 1, liq: { lows: [], highs: [], sweeps } });
const A = (n, extra = {}) => ({ n, atr: [], pivots: [], swings: [], events: [], trendAt: [], lastEvent: null, lastTrend: 0, patterns: Array.from({ length: n }, () => []), td: { up: [], dn: [] }, zones: [], signals: [], stats: {}, opt: {}, ...extra });
const NOW = 1_790_100_000_000;

test('zone: fires when the closed bar enters a buy zone, once per zone; minScore/type filters', () => {
  const c = flat(30, 100); c[29] = bar(29, 100, 100.2, 98.6, 99);
  const ctx = { symbol: 'XAUUSD', tf: '1H', candles: c, A: A(30), B: B([zone(98, 98.8)]) };
  const st = {};
  const f = R.evalBar(rule('zone', { side: 'buy' }), ctx, st, NOW);
  assert.ok(f && /Buy/.test(f.title) && f.barTime === c[29].time && /SL/.test(f.reason));
  assert.equal(R.evalBar(rule('zone', { side: 'buy' }), ctx, st, NOW + 1), null, 'same zone does not fire twice');
  assert.equal(R.evalBar(rule('zone', { side: 'buy', minScore: 4 }), ctx, {}, NOW), null, 'stars below minScore');
  assert.equal(R.evalBar(rule('zone', { side: 'buy', types: ['fvg'] }), ctx, {}, NOW), null, 'type filter');
  assert.equal(R.evalBar(rule('zone', { side: 'sell' }), ctx, {}, NOW), null, 'wrong side');
  assert.equal(R.evalBar(rule('zone', { side: 'buy', tf: '15m' }), ctx, {}, NOW), null, 'other timeframe');
  assert.equal(R.evalBar(rule('zone', { side: 'buy', symbol: 'EURUSD' }), ctx, {}, NOW), null, 'other symbol');
  assert.ok(R.evalBar(rule('zone', { side: 'buy', symbol: '*' }), ctx, {}, NOW), "'*' = any symbol");
});

test('zone on ticks: mid price inside the zone fires', () => {
  const st = {}, r = rule('zone', { side: 'sell' });
  assert.equal(R.evalTick(r, { symbol: 'XAUUSD', bid: 99, ask: 99.2, B: B([], [zone(101, 102)]) }, st, NOW), null);
  const f = R.evalTick(r, { symbol: 'XAUUSD', bid: 101.4, ask: 101.6, B: B([], [zone(101, 102)]) }, st, NOW);
  assert.ok(f && /Sell/.test(f.title));
});

test('structure: BOS/CHoCH on the last closed bar, filtered by type and direction', () => {
  const c = flat(40);
  const ev = { type: 'CHoCH', dir: -1, from: 30, idx: 39, price: 99.5 };
  const ctx = { symbol: 'XAUUSD', tf: '1H', candles: c, A: A(40, { events: [ev], lastEvent: ev }), B: null };
  const f = R.evalBar(rule('structure', { event: 'CHoCH' }), ctx, {}, NOW);
  assert.ok(f && /CHoCH/.test(f.title) && /ขาลง/.test(f.title) && f.price === 99.5);
  assert.equal(R.evalBar(rule('structure', { event: 'BOS' }), ctx, {}, NOW), null);
  assert.equal(R.evalBar(rule('structure', { event: 'any', dir: 'up' }), ctx, {}, NOW), null);
  const old = { ...ctx, A: A(40, { events: [{ ...ev, idx: 35 }] }) };
  assert.equal(R.evalBar(rule('structure', { event: 'any' }), old, {}, NOW), null, 'an older event does not fire');
});

test('structure with the real analysis engine: a breakdown produces a CHoCH/BOS alert', () => {
  // up-swings then a sharp drop below the last higher low
  const c = []; let p = 100;
  for (let i = 0; i < 120; i++) { const s = Math.sin(i / 4) * 2 + i * 0.05; p = 100 + s; c.push(bar(i, p - 0.2, p + 0.6, p - 0.6, p + 0.2)); }
  for (let k = 0; k < 6; k++) { p -= 3; c.push(bar(120 + k, p + 2.5, p + 2.8, p - 0.3, p)); }
  const an = AN.analyze(c, { swingLen: 3 });
  const evAt = an.events.findIndex((e) => e.idx > 0);
  assert.ok(evAt >= 0, 'engine found structure events');
  const lastIdx = an.events[an.events.length - 1].idx;
  const ctx = { symbol: 'XAUUSD', tf: '1H', candles: c.slice(0, lastIdx + 1), A: AN.analyze(c.slice(0, lastIdx + 1), { swingLen: 3 }), B: null };
  const f = R.evalBar(rule('structure', { event: 'any' }), ctx, {}, NOW);
  assert.ok(f && /(BOS|CHoCH)/.test(f.title), 'fires on the bar of the newest event');
  assert.ok(BOUNCE.find, 'bounce engine is available for the runtime');
});

test('sweep: PDH/PDL only, side filter', () => {
  const c = flat(20);
  const sw = { j: 19, side: 'low', price: 99.1, kind: 'pd', depth: 0.3 };
  const ctx = { symbol: 'XAUUSD', tf: '15m', candles: c, A: A(20), B: B([], [], [sw]) };
  const f = R.evalBar(rule('sweep', { pd: true }), ctx, {}, NOW);
  assert.ok(f && /PDL/.test(f.reason));
  assert.equal(R.evalBar(rule('sweep', { side: 'sell' }), ctx, {}, NOW), null);
  const swing = { ...ctx, B: B([], [], [{ ...sw, kind: 'swing' }]) };
  assert.equal(R.evalBar(rule('sweep', { pd: true }), swing, {}, NOW), null);
  assert.ok(R.evalBar(rule('sweep', { pd: false }), swing, {}, NOW));
});

test('pattern at zone: bullish pin bar inside a buy zone fires, outside does not', () => {
  const c = flat(30); c[29] = bar(29, 99.2, 99.4, 97.9, 99.3);
  const pats = Array.from({ length: 30 }, () => []); pats[29] = ['hammer'];
  const inZone = { symbol: 'XAUUSD', tf: '1H', candles: c, A: A(30, { patterns: pats }), B: B([zone(97.5, 98.5)]) };
  const f = R.evalBar(rule('pattern', { atZone: true }), inZone, {}, NOW);
  assert.ok(f && /Hammer/.test(f.title) && /Buy/.test(f.title));
  const away = { ...inZone, B: B([zone(90, 91)]) };
  assert.equal(R.evalBar(rule('pattern', { atZone: true }), away, {}, NOW), null);
  assert.ok(R.evalBar(rule('pattern', { atZone: false, patterns: ['hammer'] }), away, {}, NOW));
});

test('rsi: crosses above 70 / below 30 only on the crossing bar', () => {
  const c = Array.from({ length: 30 }, (_, i) => { const q = 100 + (i % 2 ? 0.4 : -0.4); return bar(i, 100, q + 0.2, q - 0.2, q); }); let p = 100;
  for (let i = 30; i < 45; i++) { p += 1; c.push(bar(i, p - 1, p + 0.2, p - 1.1, p)); }
  const rs = R.rsiLast(c.map((x) => x.close), 14);
  const cross = rs.findIndex((v, i) => i > 0 && rs[i - 1] != null && rs[i - 1] < 70 && v >= 70);
  assert.ok(cross > 0);
  const ctx = (n) => ({ symbol: 'XAUUSD', tf: '1H', candles: c.slice(0, n + 1), A: null, B: null });
  assert.ok(R.evalBar(rule('rsi', { level: 70, dir: 'up' }), ctx(cross), {}, NOW));
  assert.equal(R.evalBar(rule('rsi', { level: 70, dir: 'up' }), ctx(cross + 1), {}, NOW), null);
  assert.equal(R.evalBar(rule('rsi', { level: 30, dir: 'down' }), ctx(cross), {}, NOW), null);
});

test('price + spread spike on ticks', () => {
  assert.ok(R.evalTick(rule('price', { price: 2000, dir: 'up' }), { symbol: 'XAUUSD', bid: 2000.5, ask: 2000.8 }, {}, NOW));
  assert.equal(R.evalTick(rule('price', { price: 2000, dir: 'down' }), { symbol: 'XAUUSD', bid: 2000.5, ask: 2000.8 }, {}, NOW), null);
  const st = {}, r = rule('spread', { mult: 3 });
  for (let i = 0; i < 40; i++) assert.equal(R.evalTick(r, { symbol: 'XAUUSD', bid: 100, ask: 100.3 }, st, NOW + i), null);
  const f = R.evalTick(r, { symbol: 'XAUUSD', bid: 100, ask: 101.2 }, st, NOW + 50);
  assert.ok(f && /Spread/.test(f.title));
});

test('cooldown, one-shot and disabled rules', () => {
  const r = rule('price', { price: 1, dir: 'up', cooldownMin: 10 }), st = {}, q = { symbol: 'XAUUSD', bid: 2, ask: 2.1 };
  assert.ok(R.evalTick(r, q, st, NOW));
  assert.equal(R.evalTick(r, q, st, NOW + 5 * 60e3), null, 'inside cooldown');
  assert.ok(R.evalTick(r, q, st, NOW + 11 * 60e3), 'after cooldown');
  const once = rule('price', { price: 1, dir: 'up', once: true }), s2 = {};
  assert.ok(R.evalTick(once, q, s2, NOW));
  assert.equal(s2.done, true);
  assert.equal(R.evalTick(once, q, s2, NOW + 3600e3), null, 'one-shot stays off');
  assert.equal(R.evalTick({ ...r, enabled: false }, q, {}, NOW), null);
});

test('session opens: London 08:00 local (BST/GMT aware), once per day, not on weekends', () => {
  // 2026-07-15 07:03 UTC = 08:03 BST; 2026-12-15 08:03 UTC = 08:03 GMT
  const summer = Date.UTC(2026, 6, 15, 7, 3), winter = Date.UTC(2026, 11, 15, 8, 3), st = {};
  assert.ok(R.evalClock(rule('session', { session: 'london' }), 'XAUUSD', st, summer));
  assert.equal(R.evalClock(rule('session', { session: 'london' }), 'XAUUSD', st, summer + 4 * 60e3), null, 'once per day');
  assert.ok(R.evalClock(rule('session', { session: 'london' }), 'XAUUSD', {}, winter));
  assert.equal(R.evalClock(rule('session', { session: 'london' }), 'XAUUSD', {}, Date.UTC(2026, 11, 15, 7, 3)), null, '07:03 GMT is before the open');
  assert.equal(R.evalClock(rule('session', { session: 'london' }), 'XAUUSD', {}, Date.UTC(2026, 11, 19, 8, 3)), null, 'Saturday');
});

test('news: 15 and 5 minutes before a high-impact event, each once; late start says the smaller bucket only', () => {
  const t = Math.floor(NOW / 1000) + 14 * 60;              // event in 14 min
  const ev = [{ title: 'CPI y/y', ccy: 'USD', t, impact: 'High', forecast: '3.1%', previous: '3.0%' }, { title: 'Minor', ccy: 'USD', t, impact: 'Low' }];
  const r = rule('news', { minutes: [15, 5], impact: 'High' }), st = {};
  const f = R.evalClock(r, 'XAUUSD', st, NOW, ev);
  assert.ok(f && /14 นาที/.test(f.title) && /CPI/.test(f.title) && /คาด 3.1%/.test(f.reason));
  assert.equal(R.evalClock(r, 'XAUUSD', st, NOW + 60e3, ev), null, 'the 15-min bucket fires once');
  const f5 = R.evalClock(r, 'XAUUSD', st, NOW + 10 * 60e3, ev);   // 4 min left
  assert.ok(f5 && /4 นาที/.test(f5.title));
  const late = {};
  assert.ok(R.evalClock(r, 'XAUUSD', late, (t - 3 * 60) * 1000, ev), 'first sight 3 min before');
  assert.equal(R.evalClock(r, 'XAUUSD', late, (t - 2 * 60) * 1000, ev), null, 'no second alert for the same event');
  assert.equal(R.evalClock(r, 'XAUUSD', {}, (t + 60) * 1000, ev), null, 'after the event');
});

test('quiet hours window (wraps midnight) and message text', () => {
  const q = { on: true, from: '22:00', to: '07:00' };
  assert.equal(R.inQuiet(q, new Date(2026, 0, 1, 23, 30)), true);
  assert.equal(R.inQuiet(q, new Date(2026, 0, 1, 6, 59)), true);
  assert.equal(R.inQuiet(q, new Date(2026, 0, 1, 7, 0)), false);
  assert.equal(R.inQuiet({ ...q, on: false }, new Date(2026, 0, 1, 23, 30)), false);
  assert.equal(R.inQuiet({ on: true, from: '12:00', to: '13:00' }, new Date(2026, 0, 1, 12, 30)), true);
  const m = R.fireText({ ruleId: 'r', kind: 'zone', symbol: 'XAUUSD', tf: '1H', price: 2001.5, time: NOW, title: 'T', reason: 'เหตุผล' }, () => '10:00', (v) => v.toFixed(2));
  assert.ok(/XAUUSD 1H/.test(m.body) && /ราคา 2001.50/.test(m.body) && /10:00/.test(m.body) && /เหตุผล/.test(m.body));
});

test('presets build valid rules with descriptions', () => {
  for (const p of R.PRESETS) {
    const r = p.make('XAUUSD', '1H');
    assert.ok(r.id && r.enabled && R.KIND_NAME[r.kind], p.key);
    assert.ok(R.describe(r).length > 3, p.key);
  }
});
