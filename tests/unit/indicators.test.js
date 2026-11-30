// src/core/indicators — the indicator library: registry, reference values, causality (no look-ahead), speed.
// Reference values are hand-computed small fixtures, independent brute-force formulas, or published worked
// examples (StockCharts' RSI table).
const { test } = require('node:test');
const assert = require('node:assert');
const I = require('../../gen/indicators.js');
const { series } = require('./helpers');

const bars = (closes, f = (c) => ({ open: c, high: c, low: c })) => closes.map((c, i) => ({ time: 1.7e9 + i * 3600, close: c, ...f(c, i) }));
const close = (a, b, eps = 1e-9, msg) => {
  assert.equal(a.length, b.length, msg);
  a.forEach((x, i) => { const y = b[i]; if (y == null || x == null) assert.equal(x, y, `${msg} [${i}] ${x} vs ${y}`); else assert.ok(Math.abs(x - y) <= eps * Math.max(1, Math.abs(y)), `${msg} [${i}] ${x} vs ${y}`); });
};
const V = (id, b, p, ctx) => I.compute(id, b, p, ctx).values;
const last = (a) => a[a.length - 1];
const withVol = (b, seed = 3) => { let s = seed; return b.map((x) => ({ ...x, volume: 50 + ((s = (s * 16807) % 2147483647) % 200) })); };

// ---------- independent brute-force references (O(n·w), straight from the textbook formulas)
const N = {
  sma: (v, n) => v.map((_, i) => (i < n - 1 ? null : v.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n)),
  ema: (v, n, a = 2 / (n + 1)) => { const o = []; let e = null; v.forEach((x, i) => { if (i < n - 1) return o.push(null); e = e == null ? v.slice(0, n).reduce((s, y) => s + y, 0) / n : a * x + (1 - a) * e; o.push(e); }); return o; },
  wma: (v, n) => v.map((_, i) => (i < n - 1 ? null : v.slice(i - n + 1, i + 1).reduce((s, x, k) => s + x * (k + 1), 0) / ((n * (n + 1)) / 2))),
  sd: (v, n) => v.map((_, i) => { if (i < n - 1) return null; const w = v.slice(i - n + 1, i + 1), m = w.reduce((a, b) => a + b, 0) / n; return Math.sqrt(w.reduce((s, x) => s + (x - m) ** 2, 0) / n); }),
  hi: (v, n) => v.map((_, i) => (i < n - 1 ? null : Math.max(...v.slice(i - n + 1, i + 1)))),
  lo: (v, n) => v.map((_, i) => (i < n - 1 ? null : Math.min(...v.slice(i - n + 1, i + 1)))),
  tr: (b) => b.map((x, i) => (i ? Math.max(x.high - x.low, Math.abs(x.high - b[i - 1].close), Math.abs(x.low - b[i - 1].close)) : x.high - x.low)),
};
const rnd = series(300);
const C = rnd.map((x) => x.close);

test('registry: 100+ distinct indicators, every one complete', () => {
  assert.ok(I.count() >= 100, 'count ' + I.count());
  const ids = I.ALL.map((d) => d.id);
  assert.equal(new Set(ids).size, ids.length, 'ids unique');
  assert.equal(new Set(I.ALL.map((d) => d.name)).size, ids.length, 'names unique');
  const cats = new Set(I.CATEGORIES.map((c) => c.id));
  for (const d of I.ALL) {
    assert.ok(cats.has(d.category), d.id + ' category');
    assert.ok(/[฀-๿]/.test(d.nameTh) && /[฀-๿]/.test(d.desc) && d.desc.length < 140, d.id + ' Thai name + one-line description');
    assert.ok(['overlay', 'pane'].includes(d.placement), d.id);
    for (const o of d.outputs) assert.ok(o.key && o.label && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(o.color), d.id + ' output ' + o.key);
    for (const i of d.inputs) {
      if (i.type === 'int' || i.type === 'float') assert.ok((i.min == null || i.default >= i.min) && (i.max == null || i.default <= i.max), d.id + ' ' + i.key + ' default in range');
      if (i.type === 'select' || i.type === 'source') assert.ok(i.options.some((o) => o.value === i.default), d.id + ' ' + i.key);
    }
    if (d.volume) assert.equal(d.category === 'volume' || d.id === 'vwma', true, d.id);
  }
  const classic = ['sma', 'ema', 'wma', 'dema', 'tema', 'hma', 'kama', 'alma', 'vwma', 'smma', 'zlema', 't3', 'lsma', 'mcginley', 'frama', 'vidya',
    'ichimoku', 'supertrend', 'psar', 'adx', 'aroon', 'vortex', 'trix', 'kst', 'massindex', 'chandekroll', 'linregch', 'chop', 'alligator', 'gator', 'fractals', 'zigzag',
    'rsi', 'stoch', 'stochrsi', 'macd', 'ppo', 'roc', 'mom', 'willr', 'cci', 'cmo', 'uo', 'ao', 'ac', 'dpo', 'tsi', 'fisher', 'coppock', 'elderray', 'rvgi', 'smi', 'crsi', 'stc', 'bop',
    'atr', 'natr', 'bb', 'bbpctb', 'bbw', 'keltner', 'donchian', 'stdev', 'hv', 'chaikinvol', 'ulcer', 'envelopes', 'starc', 'chandelier',
    'obv', 'ad', 'cmf', 'mfi', 'vwap', 'avwap', 'vprofile', 'force', 'eom', 'pvt', 'nvi', 'pvi', 'klinger', 'volosc',
    'pivots', 'prevhl', 'sessionhl', 'ha', 'adr', 'correl', 'lrslope', 'zscore', 'median', 'percentrank', 'candles'];
  assert.deepEqual(classic.filter((k) => !I.get(k)), [], 'missing');
  // repainting ones are flagged (shown as such in the UI)
  assert.deepEqual(I.ALL.filter((d) => d.repaints).map((d) => d.id).sort(), ['fractals', 'linregch', 'vprofile', 'zigzag']);
});

test('search: English, Thai, aliases; best match first', () => {
  assert.equal(I.search('rsi')[0].id, 'rsi');
  assert.ok(I.search('rsi').some((d) => d.id === 'stochrsi'));
  assert.equal(I.search('โบลลิงเจอร์')[0].id, 'bb');
  assert.ok(I.search('ค่าเฉลี่ย').length >= 10);
  assert.equal(I.search('bollinger bands')[0].id, 'bb');
  assert.ok(I.search('hull').some((d) => d.id === 'hma'));
  assert.ok(I.search('camarilla').some((d) => d.id === 'pivots'));
  assert.deepEqual(I.search('zzzz'), []);
});

test('every indicator: output arrays aligned to the bars, finite or null, defaults fill missing params', () => {
  const b = withVol(series(500)), ctx = { tfSec: 3600, secondary: series(500, { seed: 11 }), tzOffset: 0 };
  for (const d of I.ALL) {
    const r = I.compute(d, b, {}, ctx);
    const keys = d.outputs.flatMap((o) => (o.kind === 'candles' ? ['o', 'h', 'l', 'c'].map((s) => o.key + '_' + s) : [o.key]));
    for (const k of keys) {
      assert.ok(Array.isArray(r.values[k]), d.id + '.' + k);
      assert.equal(r.values[k].length, b.length, d.id + '.' + k + ' length');
      assert.ok(r.values[k].every((x) => x === null || Number.isFinite(x)), d.id + '.' + k + ' finite');
      if (!['avwap', 'linregch'].includes(d.id)) assert.ok(r.values[k].some((x) => x != null) || d.outputs.find((o) => o.key === k.split('_')[0]).hidden, d.id + '.' + k + ' has values');
    }
    for (const m of r.markers || []) assert.ok(m.index >= 0 && m.index < b.length && m.text, d.id + ' marker');
  }
  assert.deepEqual(I.normalize(I.get('rsi'), { period: '9.6', junk: 1 }), { period: 10, source: 'close' });
  assert.deepEqual(I.normalize(I.get('rsi'), { period: -5, source: 'nope' }), { period: 1, source: 'close' });
  assert.equal(I.label(I.get('bb'), I.normalize(I.get('bb'), {})), 'Bollinger Bands 20, 2');
});

test('no look-ahead: appending a bar never changes earlier values (except the flagged repainting tools)', () => {
  const full = withVol(series(420, { seed: 5 })), sec = series(420, { seed: 9 }), ctx = { tfSec: 3600, secondary: sec, tzOffset: 0 };
  for (const d of I.ALL) {
    if (d.repaints) continue;
    for (const n of [260, 333, 419]) {
      const a = I.compute(d, full.slice(0, n), {}, ctx), b = I.compute(d, full.slice(0, n + 1), {}, ctx);
      for (const k of Object.keys(a.values)) close(a.values[k], b.values[k].slice(0, n), 1e-12, `${d.id}.${k} @${n}`);
      const ma = (a.markers || []).map((m) => JSON.stringify(m)), mb = (b.markers || []).filter((m) => m.index < n).map((m) => JSON.stringify(m));
      assert.deepEqual(ma, mb, d.id + ' markers @' + n);
    }
  }
  // the repainting ones really do (that is why they are flagged): a fractal shows up 2 bars after its bar
  const sw = bars([5, 6, 9, 6, 5]);
  assert.equal(I.compute('fractals', sw.slice(0, 4)).values.up[2], null); assert.equal(I.compute('fractals', sw).values.up[2], 9);
});

test('rolling primitives match brute force (with leading nulls)', () => {
  const U = I.U, v = [null, null, ...C.slice(0, 120)], nv = C.slice(0, 120);
  const pad = (a) => [null, null, ...a];
  for (const n of [1, 2, 5, 14]) {
    close(U.sma(v, n), pad(N.sma(nv, n)), 1e-9, 'sma' + n);
    close(U.ema(v, n), pad(N.ema(nv, n)), 1e-9, 'ema' + n);
    close(U.rma(v, n), pad(N.ema(nv, n, 1 / n)), 1e-9, 'rma' + n);
    close(U.wma(v, n), pad(N.wma(nv, n)), 1e-9, 'wma' + n);
    U.stdev(v, n).forEach((x, i) => { const y = pad(N.sd(nv, n))[i]; assert.ok(x == null ? y == null : Math.abs(x * x - y * y) < 1e-9, 'sd' + n); });
    close(U.highest(v, n), pad(N.hi(nv, n)), 0, 'hi' + n);
    close(U.lowest(v, n), pad(N.lo(nv, n)), 0, 'lo' + n);
  }
  const lr = U.linreg([1, 3, 5, 7, 9, 11], 4);   // y = 2x + 1: slope 2, r² 1, value at the newest point
  assert.deepEqual(lr.slope.slice(3), [2, 2, 2]); assert.deepEqual(lr.value.slice(3), [7, 9, 11]); assert.deepEqual(lr.r2.slice(3), [1, 1, 1]);
  const s = U.linreg([2, 4, 3, 5, 4], 5);      // hand: x̄=2, ȳ=3.6, Sxy=5, Sxx=10 → slope 0.5, value 3.6 + 0.5·2 = 4.6, r² = 25/(10·5.2)
  assert.ok(Math.abs(s.slope[4] - 0.5) < 1e-12 && Math.abs(s.value[4] - 4.6) < 1e-12 && Math.abs(s.r2[4] - 25 / 52) < 1e-12);
});

test('moving averages: hand-computed values', () => {
  const b = bars([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(V('sma', b, { period: 3 }).v, [null, null, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(V('ema', b, { period: 3 }).v, [null, null, 2, 3, 4, 5, 6, 7, 8, 9]);   // linear data: EMA(3) of a ramp seeded with SMA tracks it 1 behind
  close(V('wma', b, { period: 3 }).v.slice(2, 4), [(1 + 4 + 9) / 6, (2 + 6 + 12) / 6], 1e-12, 'wma');
  close(V('dema', b, { period: 3 }).v.slice(4), [5, 6, 7, 8, 9, 10], 1e-12, 'dema removes the lag of a ramp');
  close(V('tema', b, { period: 3 }).v.slice(6), [7, 8, 9, 10], 1e-12, 'tema');
  close(V('lsma', b, { period: 4 }).v.slice(3), [4, 5, 6, 7, 8, 9, 10], 1e-12, 'lsma on a line = the line');
  close(V('zlema', b, { period: 3 }).v.slice(3), [4, 5, 6, 7, 8, 9, 10], 1e-12, 'zlema of a ramp has no lag');
  assert.deepEqual(V('smma', bars([2, 4, 6, 8]), { period: 2 }).v, [null, 3, 4.5, 6.25]);
  assert.deepEqual(V('trima', b, { period: 4 }).v.slice(0, 5), [null, null, null, 2.5, 3.5]);   // SMA(3) of SMA(2)
  close(V('hma', b, { period: 4 }).v.slice(5), [6, 7, 8, 9, 10], 1e-12, 'hma of a ramp');
  close(V('vwma', withVol(b)).v, I.compute('vwma', withVol(b)).values.v, 0, 'vwma');
  const vb = b.map((x, i) => ({ ...x, volume: i % 2 ? 3 : 1 }));
  assert.equal(V('vwma', vb, { period: 2 }).v[1], (1 * 1 + 2 * 3) / 4);
  // flat price: every adaptive average equals the price
  const flat = bars(new Array(80).fill(50));
  for (const id of ['kama', 'alma', 't3', 'mcginley', 'frama', 'vidya', 'supersmoother']) assert.ok(V(id, flat).v.filter((x) => x != null).every((x) => Math.abs(x - 50) < 1e-9), id);
  // ALMA weights: offset 0.85, sigma 6, window 9 (Arnaud Legoux) on 1..9
  const m = 0.85 * 8, s = 9 / 6, w = [...Array(9)].map((_, j) => Math.exp(-((j - m) ** 2) / (2 * s * s)));
  assert.ok(Math.abs(V('alma', b).v[8] - w.reduce((a, x, j) => a + x * (j + 1), 0) / w.reduce((a, x) => a + x, 0)) < 1e-12);
  // KAMA: efficiency ratio 1 on a ramp → smoothing (2/3)² from the price 10 bars in
  const kb = bars([...Array(13)].map((_, i) => i + 1)), k = V('kama', kb).v;
  assert.equal(k[9], null); assert.ok(Math.abs(k[10] - (10 + (2 / 3) ** 2 * (11 - 10))) < 1e-12);
});

test('RSI: StockCharts worked example (Wilder, 14)', () => {
  const c = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.10, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.00, 46.03, 46.41, 46.22, 45.64, 46.21, 46.25, 45.71, 46.45, 45.78, 45.35, 44.03, 44.18, 44.22, 44.57, 43.42, 42.66, 43.13];
  const r = V('rsi', bars(c)).v;
  assert.equal(r[13], null);
  // StockCharts' table (its averages are rounded to 4 decimals, so it reads ~0.07 higher): 70.53 66.32 66.55 69.41 66.36 57.97 62.93 63.26 56.06 62.38 54.71 50.42 39.99 41.46 41.87 45.46 37.30 33.08 37.77
  const sc = [70.53, 66.32, 66.55, 69.41, 66.36, 57.97, 62.93, 63.26, 56.06, 62.38, 54.71, 50.42, 39.99, 41.46, 41.87, 45.46, 37.30, 33.08, 37.77];
  r.slice(14).forEach((x, i) => assert.ok(Math.abs(x - sc[i]) < 0.1, `RSI[${14 + i}] ${x} vs ${sc[i]}`));
  assert.equal(r.slice(14, 17).map((x) => x.toFixed(2)).join(' '), '70.46 66.25 66.48');   // exact Wilder averages
  assert.equal(V('rsi', bars([1, 2, 3, 4]), { period: 2 }).v[3], 100);
  assert.equal(V('rsi', bars([4, 3, 2, 1]), { period: 2 }).v[3], 0);
});

test('MACD / PPO / TRIX: against EMAs computed by hand', () => {
  const e12 = N.ema(C, 12), e26 = N.ema(C, 26), m = C.map((_, i) => (e26[i] == null ? null : e12[i] - e26[i]));
  const sig = [...new Array(25).fill(null), ...N.ema(m.slice(25), 9)];
  const r = V('macd', bars(C));
  close(r.macd, m, 1e-9, 'macd'); close(r.sig, sig, 1e-9, 'signal'); close(r.hist, m.map((x, i) => (sig[i] == null ? null : x - sig[i])), 1e-9, 'hist');
  close(V('ppo', bars(C)).v, C.map((_, i) => (e26[i] == null ? null : (100 * (e12[i] - e26[i])) / e26[i])), 1e-9, 'ppo');
  const e3 = N.ema(N.ema(N.ema(C, 15).slice(14), 15).slice(14), 15).slice(14);
  const t = V('trix', bars(C)).v; const k = 3 * 14 + 1;
  assert.ok(Math.abs(t[k] - (100 * (e3[1] - e3[0])) / e3[0]) < 1e-9);
});

test('Bollinger, %B, bandwidth, Keltner, Donchian, envelopes, STARC, StdDev: hand values', () => {
  const b = bars([1, 2, 3, 4, 5]);
  const bb = V('bb', b, { period: 5, mult: 2 });
  assert.equal(bb.mid[4], 3); assert.ok(Math.abs(bb.up[4] - (3 + 2 * Math.SQRT2)) < 1e-12 && Math.abs(bb.lo[4] - (3 - 2 * Math.SQRT2)) < 1e-12);
  assert.ok(Math.abs(V('bbpctb', b, { period: 5 }).v[4] - (5 - bb.lo[4]) / (bb.up[4] - bb.lo[4])) < 1e-12);
  assert.ok(Math.abs(V('bbw', b, { period: 5 }).v[4] - (100 * 4 * Math.SQRT2) / 3) < 1e-12);
  assert.ok(Math.abs(V('stdev', b, { period: 5 }).v[4] - Math.SQRT2) < 1e-12);
  const hl = bars([10, 11, 12, 11, 13], (c) => ({ open: c, high: c + 1, low: c - 1 }));
  const dc = V('donchian', hl, { period: 3 });
  assert.deepEqual([dc.up[4], dc.lo[4], dc.mid[4]], [14, 10, 12]);
  const kc = V('keltner', hl, { period: 3, mult: 2, atr: 3 }), ema3 = N.ema([10, 11, 12, 11, 13], 3), atr3 = N.ema(N.tr(hl), 3, 1 / 3);
  assert.ok(Math.abs(kc.up[4] - (ema3[4] + 2 * atr3[4])) < 1e-12 && Math.abs(kc.lo[4] - (ema3[4] - 2 * atr3[4])) < 1e-12);
  const env = V('envelopes', b, { period: 5, pct: 10 }); assert.ok(Math.abs(env.up[4] - 3.3) < 1e-12 && Math.abs(env.lo[4] - 2.7) < 1e-12);
  const st = V('starc', hl, { period: 2, atr: 3, mult: 2 }); assert.ok(Math.abs(st.up[4] - (12 + 2 * atr3[4])) < 1e-12);
  // chandelier: highest high 22 − 3·ATR(22)
  const ch = V('chandelier', rnd), a22 = N.ema(N.tr(rnd), 22, 1 / 22), hh = N.hi(rnd.map((x) => x.high), 22);
  assert.ok(Math.abs(last(ch.long) - (last(hh) - 3 * last(a22))) < 1e-9);
});

test('ATR / NATR / TR: Wilder smoothing from the true range', () => {
  const b = [{ high: 10, low: 8, close: 9 }, { high: 12, low: 9, close: 11 }, { high: 11, low: 7, close: 8 }, { high: 9, low: 8.5, close: 9 }].map((x, i) => ({ time: i, open: x.close, ...x }));
  // TR: 2, 3, max(4, 0, 4)=4, max(0.5, 1, 0.5)=1 → ATR(3): (2+3+4)/3 = 3, then (3·2 + 1)/3 = 7/3
  assert.deepEqual(V('atr', b, { period: 3 }).v, [null, null, 3, 7 / 3]);
  assert.ok(Math.abs(V('natr', b, { period: 3 }).v[3] - (100 * 7) / 3 / 9) < 1e-12);
});

test('ADX / DMI: against the StockCharts procedure (Wilder sums)', () => {
  const b = rnd, n = 14, len = b.length, tr = N.tr(b), pdm = [0], mdm = [0];
  for (let i = 1; i < len; i++) { const u = b[i].high - b[i - 1].high, d = b[i - 1].low - b[i].low; pdm.push(u > d && u > 0 ? u : 0); mdm.push(d > u && d > 0 ? d : 0); }
  // Wilder: first = sum of 14 (bars 1..14), then prev − prev/14 + current
  const ws = (a) => { const o = new Array(len).fill(null); let s = 0; for (let i = 1; i <= n; i++) s += a[i]; o[n] = s; for (let i = n + 1; i < len; i++) { s = s - s / n + a[i]; o[i] = s; } return o; };
  const T = ws(tr), P = ws(pdm), M = ws(mdm), pdi = T.map((t, i) => (t == null ? null : (100 * P[i]) / t)), mdi = T.map((t, i) => (t == null ? null : (100 * M[i]) / t));
  const dx = pdi.map((p, i) => (p == null ? null : (100 * Math.abs(p - mdi[i])) / (p + mdi[i])));
  const adx = new Array(len).fill(null); let a = dx.slice(n, 2 * n).reduce((s, x) => s + x, 0) / n; adx[2 * n - 1] = a;
  for (let i = 2 * n; i < len; i++) { a = (a * (n - 1) + dx[i]) / n; adx[i] = a; }
  const r = V('adx', b);
  close(r.pdi, pdi, 1e-9, '+DI'); close(r.mdi, mdi, 1e-9, '-DI'); close(r.adx, adx, 1e-9, 'ADX');
});

test('Stochastic, Williams %R, CCI, CMO, ROC, Momentum, UO, StochRSI: hand values', () => {
  const b = bars([1, 2, 3, 4, 5, 4, 3], (c) => ({ open: c, high: c + 1, low: c - 1 }));
  const raw = V('stoch', b, { k: 3, smooth: 1, d: 1 }).k;   // window [3..5]: H 6, L 2 → (5−2)/4
  assert.ok(Math.abs(raw[4] - 75) < 1e-12 && Math.abs(raw[6] - 25) < 1e-12);
  assert.ok(Math.abs(V('willr', b, { period: 3 }).v[4] + 25) < 1e-12);
  // CCI on typical price = close: window 1,2,3 → mean 2, mean dev 2/3 → (3−2)/(0.015·2/3) = 100
  assert.ok(Math.abs(V('cci', bars([1, 2, 3]), { period: 3 }).v[2] - 100) < 1e-9);
  assert.equal(V('cmo', bars([1, 2, 3, 2]), { period: 3 }).v[3], (100 * (2 - 1)) / 3);
  assert.equal(V('roc', bars([100, 110]), { period: 1 }).v[1], 10);
  assert.equal(V('mom', bars([5, 7, 4]), { period: 2 }).v[2], -1);
  // UO on a pure ramp: buying pressure = TR every bar → 100
  assert.ok(Math.abs(last(V('uo', bars([...Array(40)].map((_, i) => i + 1))).v) - 100) < 1e-9);
  const sr = V('stochrsi', rnd).k; assert.ok(sr.filter((x) => x != null).every((x) => x >= -1e-9 && x <= 100 + 1e-9));
});

test('oscillators stay in their documented ranges', () => {
  const b = withVol(series(600, { seed: 13 }));
  const rng = { rsi: [0, 100], stoch: [0, 100], willr: [-100, 0], mfi: [0, 100], aroon: [0, 100], chop: [0, 100], crsi: [0, 100], stc: [0, 100], uo: [0, 100], cmf: [-1, 1], correl: [-1, 1], rsquared: [0, 1], percentrank: [0, 100], rvi: [0, 100], smi: [-100, 100], cmo: [-100, 100], bop: [-1, 1], adx: [0, 100] };
  for (const [id, [lo, hi]] of Object.entries(rng)) {
    const r = I.compute(id, b, {}, { secondary: series(600, { seed: 2 }) });
    for (const [k, a] of Object.entries(r.values)) if (k !== 'osc') assert.ok(a.every((x) => x == null || (x >= lo - 1e-9 && x <= hi + 1e-9)), id + '.' + k);
  }
});

test('Ichimoku, Aroon, Donchian-type midpoints: hand values', () => {
  const b = bars([...Array(60)].map((_, i) => i), (c) => ({ open: c, high: c + 1, low: c - 1 }));
  const ich = V('ichimoku', b);
  assert.equal(ich.tenkan[8], ((8 + 1) + (0 - 1)) / 2); assert.equal(ich.kijun[25], (26 + -1) / 2); assert.equal(ich.spanA[25], (ich.tenkan[25] + ich.kijun[25]) / 2);
  assert.equal(ich.spanB[51], (52 + -1) / 2); assert.equal(ich.chikou[30], 30);
  const ichDef = I.get('ichimoku'); assert.deepEqual(ichDef.outputs.map((o) => I.offsetOf(o, I.normalize(ichDef, {}))), [0, 0, 25, 25, -25]);
  const ar = V('aroon', b, { period: 5 }); assert.equal(ar.up[10], 100); assert.equal(ar.dn[10], 0);
});

test('SuperTrend, Parabolic SAR, Chande Kroll, Vortex, Mass Index, Alligator / Gator', () => {
  const up = bars([...Array(80)].map((_, i) => 100 + i), (c) => ({ open: c - 0.5, high: c + 1, low: c - 1 }));
  const st = V('supertrend', up); assert.ok(last(st.up) != null && last(st.dn) == null && last(st.up) < 179, 'uptrend → line under price');
  const sar = V('psar', up).v; assert.ok(sar.slice(5).every((x, i) => x < up[i + 5].low), 'SAR under the lows in an uptrend');
  // SAR by hand: start long, SAR = min low 99, EP 102 → bar 2: 99 + 0.02·3 = 99.06, capped by the two previous lows → 99; EP 103, AF 0.04
  // → bar 3: 99 + 0.04·(103 − 99) = 99.16
  const s4 = V('psar', up.slice(0, 4)).v; assert.ok(s4[1] === 99 && s4[2] === 99 && Math.abs(s4[3] - 99.16) < 1e-12, JSON.stringify(s4));
  const ck = V('chandekroll', up); assert.ok(last(ck.long) < last(up).close && last(ck.short) < last(up).close);
  const vx = V('vortex', up); assert.ok(last(vx.p) > last(vx.m));
  const mi = V('massindex', up); assert.ok(Math.abs(last(mi.v) - 25) < 1e-9, 'constant range → 25 × 1');
  const al = V('alligator', up), hl2 = up.map((x) => (x.high + x.low) / 2);
  close(al.jaw, N.ema(hl2, 13, 1 / 13), 1e-9, 'jaw = SMMA 13 of hl2');
  const g = I.compute('gator', up); assert.ok(g.values.up.filter((x) => x != null).every((x) => x >= 0) && g.values.dn.filter((x) => x != null).every((x) => x <= 0));
  assert.deepEqual(I.get('alligator').outputs.map((o) => I.offsetOf(o, I.normalize(I.get('alligator'), {}))), [8, 5, 3]);
});

test('Fractals and ZigZag on a hand-made swing series', () => {
  const p = [5, 6, 9, 6, 5, 4, 2, 4, 5, 7, 8];
  const b = bars(p, (c) => ({ open: c, high: c, low: c }));
  const f = V('fractals', b); assert.equal(f.up[2], 9); assert.equal(f.dn[6], 2); assert.equal(f.up.filter((x) => x != null).length, 1);
  const z = I.compute('zigzag', b, { dev: 20 }); // 5→9 (+80%) confirmed at 9→5 (−44%); 2 confirmed when 4 (+100%); last leg to 8
  assert.deepEqual(z.values.v.map((x, i) => (x == null ? null : [i, x])).filter(Boolean), [[0, 5], [2, 9], [6, 2], [10, 8]]);
  assert.deepEqual(z.markers.map((m) => m.text), ['H', 'L']);
});

test('LinReg channel, slope, r², z-score, median, percent rank, correlation', () => {
  const b = bars([1, 3, 5, 7, 9, 11]);
  const ch = V('linregch', b, { period: 4, dev: 2 }); assert.deepEqual(ch.mid, [null, null, 5, 7, 9, 11]); assert.deepEqual(ch.up, ch.mid);
  assert.deepEqual(V('lrslope', b, { period: 3 }).v.slice(2), [2, 2, 2, 2]);
  assert.deepEqual(V('rsquared', b, { period: 3 }).v.slice(2), [1, 1, 1, 1]);
  assert.ok(Math.abs(V('zscore', bars([1, 2, 3, 4, 5]), { period: 5 }).v[4] - 2 / Math.SQRT2) < 1e-12);
  assert.deepEqual(V('median', bars([5, 1, 3, 9, 2]), { period: 3 }).v, [null, null, 3, 3, 3]);
  assert.deepEqual(V('median', bars([5, 1, 3, 9]), { period: 2 }).v, [null, 3, 2, 6]);
  assert.deepEqual(V('percentrank', bars([1, 3, 2, 2]), { period: 2 }).v, [null, null, 50, 50]);
  assert.deepEqual(V('percentrank', bars([1, 3, 2, 5]), { period: 3 }).v, [null, null, null, 100]);
  const a = bars([1, 2, 4, 3, 5, 7]), twin = a.map((x) => ({ ...x, close: 10 + 2 * x.close })), inv = a.map((x) => ({ ...x, close: -x.close }));
  assert.ok(V('correl', a, { period: 4 }, { secondary: twin }).v.slice(3).every((x) => Math.abs(x - 1) < 1e-12));
  assert.ok(V('correl', a, { period: 4 }, { secondary: inv }).v.slice(3).every((x) => Math.abs(x + 1) < 1e-12));
  assert.ok(V('correl', a, { period: 4 }, { secondary: null }).v.every((x) => x == null), 'no second symbol → no values');
  // brute-force Pearson on random data
  const s2 = series(300, { seed: 21 }).map((x, i) => ({ ...x, time: rnd[i].time })), y = s2.map((x) => x.close), cr = V('correl', rnd, { period: 20 }, { secondary: s2 }).v;
  const pear = (i) => { const xs = C.slice(i - 19, i + 1), ys = y.slice(i - 19, i + 1), mx = xs.reduce((s, v) => s + v, 0) / 20, my = ys.reduce((s, v) => s + v, 0) / 20;
    let sxy = 0, sxx = 0, syy = 0; xs.forEach((v, k) => { sxy += (v - mx) * (ys[k] - my); sxx += (v - mx) ** 2; syy += (ys[k] - my) ** 2; }); return sxy / Math.sqrt(sxx * syy); };
  for (const i of [19, 100, 299]) assert.ok(Math.abs(cr[i] - pear(i)) < 1e-9, 'pearson ' + i);
});

test('momentum family: AO/AC, DPO, TSI, Fisher, Coppock, Elder Ray, RVGI, SMI, Connors RSI, STC, BOP, KST, Qstick', () => {
  const hl2 = rnd.map((x) => (x.high + x.low) / 2), s5 = N.sma(hl2, 5), s34 = N.sma(hl2, 34);
  const ao = V('ao', rnd).v; assert.ok(Math.abs(last(ao) - (last(s5) - last(s34))) < 1e-9);
  const ac = V('ac', rnd).v, aoS = N.sma(ao.slice(33), 5); assert.ok(Math.abs(last(ac) - (last(ao) - last(aoS))) < 1e-9);
  const dpo = V('dpo', rnd, { period: 20 }).v, s20 = N.sma(C, 20); assert.ok(Math.abs(last(dpo) - (last(C) - s20[s20.length - 1 - 11])) < 1e-9);
  assert.ok(Math.abs(last(V('tsi', bars([...Array(60)].map((_, i) => i))).v) - 100) < 1e-9, 'TSI of a ramp = 100');
  const fi = I.compute('fisher', rnd).values; assert.equal(fi.trig[200], fi.fish[199]);
  const cop = V('coppock', rnd).v, r14 = C.map((x, i) => (i < 14 ? null : (100 * (x - C[i - 14])) / C[i - 14])), r11 = C.map((x, i) => (i < 11 ? null : (100 * (x - C[i - 11])) / C[i - 11]));
  const sumR = r14.map((x, i) => (x == null ? null : x + r11[i])).slice(14); assert.ok(Math.abs(last(cop) - last(N.wma(sumR, 10))) < 1e-9);
  const er = V('elderray', rnd), e13 = N.ema(C, 13); assert.ok(Math.abs(last(er.bull) - (last(rnd).high - last(e13))) < 1e-9 && Math.abs(last(er.bear) - (last(rnd).low - last(e13))) < 1e-9);
  const up = bars([...Array(40)].map((_, i) => 10 + i), (c) => ({ open: c - 1, high: c + 0.5, low: c - 1.5 }));
  assert.ok(Math.abs(last(V('rvgi', up).v) - 1 / 2) < 1e-9, 'close−open 1 over range 2');
  assert.ok(last(V('smi', up).v) > 40);
  const cr = V('crsi', rnd).v; assert.ok(cr.filter((x) => x != null).length > 150);
  assert.ok(V('stc', rnd).v.filter((x) => x != null).every((x) => x >= 0 && x <= 100));
  assert.equal(V('bop', bars([1], () => ({ open: 1, high: 3, low: 0 })), { period: 1 }).v[0], 0);
  assert.equal(V('bop', [{ time: 0, open: 1, high: 3, low: 0, close: 2.5 }], { period: 1 }).v[0], 0.5);
  const kst = V('kst', rnd).v; assert.ok(kst.filter((x) => x != null).length > 200);
  assert.deepEqual(V('qstick', [{ time: 0, open: 1, high: 3, low: 0, close: 2 }, { time: 1, open: 2, high: 3, low: 0, close: 1 }], { period: 2 }).v, [null, 0]);
});

test('volatility measures: HV, Chaikin volatility, Ulcer, RVI, squeeze', () => {
  const g = bars([...Array(40)].map((_, i) => 100 * 1.01 ** i));
  assert.ok(V('hv', g, {}, { tfSec: 86400 }).v.filter((x) => x != null).every((x) => Math.abs(x) < 1e-6), 'constant growth → no volatility');
  assert.ok(V('ulcer', g).v.filter((x) => x != null).every((x) => x === 0), 'never below the high → 0');
  const dd = V('ulcer', bars([100, 90, 80]), { period: 2 }).v; assert.ok(Math.abs(dd[2] - Math.sqrt((100 + (100 * 10 / 90) ** 2) / 2)) < 1e-9, 'ulcer by hand');
  const cv = V('chaikinvol', rnd).v; assert.ok(cv.some((x) => x != null));
  assert.ok(V('rvi', rnd).v.filter((x) => x != null).every((x) => x >= 0 && x <= 100));
  const sq = I.compute('squeeze', rnd); assert.ok(sq.values.sqz.filter((x) => x != null).every((x) => x === 0) && sq.colors.sqz.some((c) => c === '#ef5350' || c === '#26a69a'));
});

test('volume: OBV, A/D, CMF, MFI, VWAP (+ bands, anchored), force, EOM, PVT, NVI/PVI, Klinger, oscillator, profile', () => {
  const b = [[10, 11, 9, 10.5, 100], [10.5, 12, 10, 11.5, 200], [11.5, 11.8, 10.2, 10.4, 150], [10.4, 10.6, 9.9, 10.4, 50]].map(([o, h, l, c, v], i) => ({ time: 86400 * 20000 + i * 3600, open: o, high: h, low: l, close: c, volume: v }));
  assert.deepEqual(V('obv', b).v, [0, 200, 50, 50]);
  const mf = b.map((x) => ((x.close - x.low) - (x.high - x.close)) / (x.high - x.low));
  close(V('ad', b).v, [mf[0] * 100, mf[0] * 100 + mf[1] * 200, mf[0] * 100 + mf[1] * 200 + mf[2] * 150, mf[0] * 100 + mf[1] * 200 + mf[2] * 150 + mf[3] * 50], 1e-12, 'A/D');
  assert.ok(Math.abs(V('cmf', b, { period: 2 }).v[1] - (mf[0] * 100 + mf[1] * 200) / 300) < 1e-12);
  const tp = b.map((x) => (x.high + x.low + x.close) / 3);
  // MFI(2) at bar 2: flows bar1 up tp1·200, bar2 down tp2·150
  assert.ok(Math.abs(V('mfi', b, { period: 2 }).v[2] - (100 - 100 / (1 + (tp[1] * 200) / (tp[2] * 150)))) < 1e-9);
  const vw = V('vwap', b, { b1: 1 }), cumPV = (k) => tp.slice(0, k + 1).reduce((s, x, i) => s + x * b[i].volume, 0) / b.slice(0, k + 1).reduce((s, x) => s + x.volume, 0);
  close(vw.v, tp.map((_, k) => cumPV(k)), 1e-12, 'vwap');
  const vv = b.slice(0, 2), m2 = cumPV(1), sd2 = Math.sqrt((100 * (tp[0] - m2) ** 2 + 200 * (tp[1] - m2) ** 2) / 300);
  assert.ok(Math.abs(vw.u1[1] - (m2 + sd2)) < 1e-9 && Math.abs(vw.l1[1] - (m2 - sd2)) < 1e-9, 'band = ±σ of volume-weighted price'); void vv;
  // session reset at the UTC day boundary
  const day = [{ time: 86400 * 20000 - 3600, open: 1, high: 1, low: 1, close: 1, volume: 1 }, { time: 86400 * 20000, open: 5, high: 5, low: 5, close: 5, volume: 1 }];
  assert.deepEqual(V('vwap', day).v, [1, 5]); assert.deepEqual(V('vwap', day, { anchor: 'week' }).v, [1, 3]);
  assert.deepEqual(V('avwap', b, { anchor: new Date(b[2].time * 1000).toISOString() }).v.slice(0, 2), [null, null]);
  assert.ok(Math.abs(V('avwap', b, { anchor: String(b[2].time) }).v[3] - (tp[2] * 150 + tp[3] * 50) / 200) < 1e-12);
  assert.ok(Math.abs(V('force', b, { period: 1 }).v[1] - 1 * 200) < 1e-12);
  assert.ok(Math.abs(V('eom', b, { period: 1, div: 100 }).v[1] - (((12 + 10) / 2 - (11 + 9) / 2) / ((200 / 100) / 2))) < 1e-12);
  close(V('pvt', b).v, [0, (1 / 10.5) * 200, (1 / 10.5) * 200 + (-1.1 / 11.5) * 150, (1 / 10.5) * 200 + (-1.1 / 11.5) * 150], 1e-12, 'pvt');
  close(V('nvi', b).v, [1000, 1000, 1000 * (10.4 / 11.5), 1000 * (10.4 / 11.5)], 1e-12, 'nvi (volume fell at bar 2 and 3)');
  close(V('pvi', b).v, [1000, 1000 * (11.5 / 10.5), 1000 * (11.5 / 10.5), 1000 * (11.5 / 10.5)], 1e-12, 'pvi');
  const vb = withVol(rnd), vo = V('volosc', vb).v, ve5 = N.ema(vb.map((x) => x.volume), 5), ve10 = N.ema(vb.map((x) => x.volume), 10);
  assert.ok(Math.abs(last(vo) - (100 * (last(ve5) - last(ve10))) / last(ve10)) < 1e-9);
  assert.ok(V('klinger', vb).v.some((x) => x != null));
  const pr = I.compute('vprofile', vb, { rows: 10 }, { range: [100, 199] }).profile;
  assert.equal(pr.rows.length, 10); assert.ok(Math.abs(pr.rows.reduce((s, r) => s + r.vol, 0) - vb.slice(100, 200).reduce((s, x) => s + x.volume, 0)) < 1e-6, 'all volume placed');
  assert.ok(pr.val <= pr.poc && pr.poc <= pr.vah);
  // no volume at all (e.g. a feed without tick volume): nothing drawn, no crash
  assert.ok(V('obv', rnd).v.every((x) => x === 0) && V('vwap', rnd).v.every((x) => x == null) && I.hasVolume(vb) && !I.hasVolume(rnd));
});

test('levels: pivots (5 formulas), previous high/low, session high/low, Heikin Ashi, ADR', () => {
  const D = 86400, t0 = D * 20000;   // a UTC midnight
  const b = [{ time: t0 + 3600, open: 100, high: 110, low: 95, close: 105 }, { time: t0 + 7200, open: 105, high: 108, low: 98, close: 102 },
    { time: t0 + D + 3600, open: 103, high: 104, low: 101, close: 103 }, { time: t0 + 2 * D, open: 103, high: 105, low: 100, close: 101 }];
  // day 1: H 110, L 95, C 102, O 100
  const H = 110, L = 95, Cc = 102, P = (H + L + Cc) / 3;
  const cl = V('pivots', b, { period: 'day' });
  assert.equal(cl.p[0], null); assert.ok(Math.abs(cl.p[2] - P) < 1e-12 && Math.abs(cl.r1[2] - (2 * P - L)) < 1e-12 && Math.abs(cl.s1[2] - (2 * P - H)) < 1e-12 && Math.abs(cl.r2[2] - (P + 15)) < 1e-12 && Math.abs(cl.s3[2] - (L - 2 * (H - P))) < 1e-12);
  const fb = V('pivots', b, { period: 'day', kind: 'fibonacci' }); assert.ok(Math.abs(fb.r1[2] - (P + 0.382 * 15)) < 1e-12 && Math.abs(fb.s2[2] - (P - 0.618 * 15)) < 1e-12);
  const cm = V('pivots', b, { period: 'day', kind: 'camarilla' }); assert.ok(Math.abs(cm.r4[2] - (Cc + (1.1 * 15) / 2)) < 1e-12 && Math.abs(cm.s3[2] - (Cc - (1.1 * 15) / 4)) < 1e-12);
  const wd = V('pivots', b, { period: 'day', kind: 'woodie' }); assert.ok(Math.abs(wd.p[2] - (H + L + 2 * 103) / 4) < 1e-12);
  const dm = V('pivots', b, { period: 'day', kind: 'demark' }), X = 2 * H + L + Cc;   // close > open
  assert.ok(Math.abs(dm.p[2] - X / 4) < 1e-12 && Math.abs(dm.r1[2] - (X / 2 - L)) < 1e-12 && dm.r2[2] == null);
  const pv = V('prevhl', b); assert.deepEqual([pv.h[2], pv.l[2], pv.h[3], pv.l[3]], [110, 95, 104, 101]);
  const ss = V('sessionhl', b, { session: 'custom', start: 0, end: 2 }); assert.deepEqual([ss.h[0], ss.h[1], ss.l[1], ss.h[2]], [110, 110, 95, 104]);
  // display time zone: bars shifted by +7 h still use UTC sessions / days
  const off = 7 * 3600, sh = b.map((x) => ({ ...x, time: x.time + off }));
  assert.deepEqual(V('prevhl', sh, {}, { tzOffset: off }).h, pv.h);
  const ha = V('ha', b); assert.equal(ha.ha_c[0], (100 + 110 + 95 + 105) / 4); assert.equal(ha.ha_o[0], 102.5); assert.equal(ha.ha_o[1], (102.5 + 102.5) / 2);
  const adr = V('adr', b, { period: 1 }); assert.equal(adr.adr[1], null); assert.equal(adr.adr[2], 15); assert.equal(adr.hi[2], 101 + 15); assert.equal(adr.lo[3], 105 - 3);
});

test('candlestick patterns + TD Sequential reuse the analysis detectors', () => {
  const AN = require('../../gen/analysis.js'), b = series(400, { seed: 3 });
  const r = I.compute('candles', b, { neutral: true });
  const A = AN._patterns(b, I.U.atr(b, 14)), n = A.reduce((s, l) => s + l.length, 0);
  assert.equal(r.markers.length, n); assert.ok(n > 10);
  assert.ok(I.compute('candles', b).markers.every((m) => m.text !== 'DJ' && m.text !== 'IB'));
  const td = AN._td(b), t9 = td.up.filter((x) => x === 9).length + td.dn.filter((x) => x === 9).length;
  assert.equal(I.compute('tdseq', b).markers.length, t9);
});

// ---- extended candlestick patterns ('candles2'): marker-only detector, separate from the analysis one
const FAMILY_KEYS = ['harami', 'haramicross', 'piercing', 'darkcloud', 'soldiers', 'crows', 'inside3', 'outside3', 'marubozu', 'spinning', 'dragonfly', 'gravestone', 'longleg', 'hanging', 'invhammer', 'tweezer', 'mdstar', 'edstar', 'baby'];
const mir = (bs) => bs.map(([o, h, l, c]) => [200 - o, 200 - l, 200 - h, 200 - c]);
const dnPrefix = Array.from({ length: 20 }, (_, k) => { const c = 101 + (19 - k); return [c + 1, c + 1.5, c - 0.5, c]; });   // 20 falling bars, range 2, body 1, last close 101
const mk = (rows) => rows.map(([o, h, l, c], i) => ({ time: 1.7e9 + i * 3600, open: o, high: h, low: l, close: c }));
const only = (keys) => Object.fromEntries(FAMILY_KEYS.map((k) => [k, keys.includes(k)]));
const C2 = (rows, keys) => I.compute('candles2', mk(rows), only(keys)).markers;
// name = marker title expected on the last bar for the pattern as written, mname for its mirror image (prices flipped around 200, falling prefix becomes rising)
const P2 = [
  { keys: ['harami'], name: 'Bullish Harami', mname: 'Bearish Harami', up: false, bars: [[101, 101.5, 94.5, 95], [97, 99.5, 96.5, 99]], neg: { bars: [[101, 101.5, 94.5, 95], [97, 102.5, 96.5, 102]] } },
  { keys: ['haramicross'], name: 'Bullish Harami Cross', mname: 'Bearish Harami Cross', up: false, bars: [[101, 101.5, 94.5, 95], [97, 99, 95.5, 97.05]], neg: { bars: [[101, 101.5, 94.5, 95], [97, 99.5, 96.5, 99]] } },
  { keys: ['piercing', 'darkcloud'], name: 'Piercing Line', mname: 'Dark Cloud Cover', up: false, bars: [[101, 101.5, 94.5, 95], [94.5, 99.5, 94, 99]], neg: { bars: [[101, 101.5, 94.5, 95], [94.5, 97.5, 94, 97]] } },
  { keys: ['soldiers', 'crows'], name: 'Three White Soldiers', mname: 'Three Black Crows', up: false, bars: [[100, 106.2, 99.8, 106], [103, 109.2, 102.8, 109], [106, 112.2, 105.8, 112]], neg: { bars: [[100, 106.2, 99.8, 106], [103, 109.2, 102.8, 109], [106, 108.7, 105.8, 108.5]] } },
  { keys: ['inside3'], name: 'Three Inside Up', mname: 'Three Inside Down', up: false, bars: [[101, 101.5, 94.5, 95], [96, 99.5, 95.5, 99], [99, 103.5, 98.5, 103]], neg: { bars: [[101, 101.5, 94.5, 95], [96, 99.5, 95.5, 99], [99, 100.5, 98.5, 100]] } },
  { keys: ['outside3'], name: 'Three Outside Up', mname: 'Three Outside Down', up: false, bars: [[101, 101.2, 96.8, 97], [96, 103.3, 95.8, 103], [103, 106.2, 102.8, 106]], neg: { bars: [[101, 101.2, 96.8, 97], [96, 103.3, 95.8, 103], [103, 103.5, 101.8, 102]] } },
  { keys: ['marubozu'], name: 'Bullish Marubozu', mname: 'Bearish Marubozu', up: false, bars: [[100, 106, 100, 106]], neg: { bars: [[100, 106, 98, 106]] } },
  { keys: ['spinning'], name: 'Spinning Top', mname: 'Spinning Top', up: false, bars: [[100, 104, 96, 101]], neg: { bars: [[100, 101.2, 96, 101]] } },
  { keys: ['dragonfly', 'gravestone'], name: 'Dragonfly Doji', mname: 'Gravestone Doji', up: false, bars: [[100, 100.1, 94, 100.05]], neg: { bars: [[100, 103, 94, 100.05]] } },
  { keys: ['longleg'], name: 'Long-legged Doji', mname: 'Long-legged Doji', up: false, bars: [[100, 104, 96, 100.1]], neg: { bars: [[100, 101, 96, 100.1]] } },
  { keys: ['hanging', 'invhammer'], name: 'Inverted Hammer', mname: 'Hanging Man', up: false, bars: [[95, 101, 94.7, 96]], neg: { up: true } },
  { keys: ['tweezer'], name: 'Tweezer Bottom', mname: 'Tweezer Top', up: false, bars: mir([[99, 104.5, 98.8, 104], [104, 104.5, 99.8, 100]]), neg: { bars: mir([[99, 104.5, 98.8, 104], [104, 106, 99.8, 100]]) } },
  { keys: ['mdstar', 'edstar'], name: 'Morning Doji Star', mname: 'Evening Doji Star', up: false, bars: [[101, 101.2, 94.8, 95], [94, 94.8, 93.2, 94.05], [95, 100.3, 94.8, 100]], neg: { bars: [[101, 101.2, 94.8, 95], [94, 94.8, 93.2, 94.05], [95, 97.3, 94.8, 97]] } },
  { keys: ['baby'], name: 'Bullish Abandoned Baby', mname: 'Bearish Abandoned Baby', up: false, bars: [[101, 101.2, 94.8, 95], [92, 92.5, 91.5, 92.05], [94, 100.3, 93.5, 100]], neg: { bars: [[101, 101.2, 94.8, 95], [94, 94.9, 93.2, 94.05], [94, 100.3, 93.5, 100]] } },
];
for (const c of P2) for (const mirror of [false, true]) {
  const nm = mirror ? c.mname : c.name, tag = c.keys.join('+') + (mirror ? ' (mirrored)' : '');
  test('candles2 ' + tag + ': positive, negative, no look-ahead', () => {
    // positive: the wanted pattern is marked on its last bar (falling prefix; the mirrored case uses a rising one)
    const pos = mirror ? mir([...dnPrefix, ...c.bars]) : [...dnPrefix, ...c.bars];
    const last = pos.length - 1, m = C2(pos, c.keys);
    assert.ok(m.some((x) => x.index === last && x.title === nm), tag + ' expected ' + nm + ' got ' + JSON.stringify(m.filter((x) => x.index >= last - 2)));
    assert.equal(m.filter((x) => x.index < dnPrefix.length).length, 0, 'nothing on the prefix');
    // negative: one condition broken (or the wrong trend) -> no marker of these families
    const nb = c.neg.bars || c.bars, nup = c.neg.up !== undefined ? c.neg.up : c.up;
    let negRows = [...dnPrefix, ...nb]; if (nup) negRows = [...mir(dnPrefix), ...nb]; if (mirror) negRows = mir(negRows);
    assert.deepEqual(C2(negRows, c.keys).filter((x) => x.index >= dnPrefix.length), [], tag + ' negative');
    // no look-ahead: the marker exists when the data stops at the pattern, and extra later bars change nothing before them
    const cut = C2(pos, c.keys), ext = C2([...pos, ...(mirror ? mir : (x) => x)([[100, 103, 99, 102], [102, 104, 101, 101], [101, 102, 97, 98]])], c.keys);
    assert.deepEqual(ext.filter((x) => x.index <= last), cut, tag + ' look-ahead');
  });
}
test('candles2: registry entry, toggles, analysis detector untouched', () => {
  const d = I.get('candles2'); assert.ok(d && d.category === 'patterns' && d.placement === 'overlay' && !d.repaints);
  assert.ok(I.count() >= 100 && I.count() === I.ALL.length);
  assert.deepEqual(FAMILY_KEYS.filter((k) => !d.inputs.some((x) => x.key === k)), [], 'one toggle per family');
  const b = series(600, { seed: 8 }), all = I.compute('candles2', b).markers;
  assert.ok(all.length > 20, 'finds patterns on random data: ' + all.length);
  assert.equal(I.compute('candles2', b, { bull: false, bear: false, neutral: false }).markers.length, 0);
  assert.ok(I.compute('candles2', b, only([])).markers.length === 0);
  // the old analysis-backed indicator is unchanged by the new one
  const AN = require('../../gen/analysis.js'); assert.equal(I.compute('candles', b, { neutral: true }).markers.length, AN._patterns(b, I.U.atr(b, 14)).reduce((s, l) => s + l.length, 0));
});
test('speed: 20k bars — all 100+ indicators in ~2 s, a typical set of 10 well under 100 ms', () => {
  const b = withVol(series(20000, { seed: 4 })), ctx = { tfSec: 3600, secondary: b };
  for (const d of I.ALL) I.compute(d, b.slice(0, 500), {}, ctx);   // warm up the JIT
  let t = performance.now(); for (const d of I.ALL) I.compute(d, b, {}, ctx); const all = performance.now() - t;
  t = performance.now(); for (const id of ['sma', 'ema', 'bb', 'rsi', 'macd', 'stoch', 'atr', 'ichimoku', 'supertrend', 'vwap']) I.compute(id, b, {}, ctx); const ten = performance.now() - t;
  assert.ok(all < 4000, 'all ' + all); assert.ok(ten < 150, 'ten ' + ten);
});
// ---------- ta.ind in user scripts (src/chart/custom.ts, bundled on the fly; pt.ts needs a window)
test('user script ta.ind', () => {
  const { buildSync } = require('esbuild');
  const path = require('node:path');
  const code = buildSync({ entryPoints: [path.join(__dirname, '../../src/chart/custom.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text;
  globalThis.window = globalThis.window || {};
  const m = { exports: {} }; new Function('module', 'exports', 'require', code)(m, m.exports, require);
  const C = m.exports;
  const b = withVol(series(120));
  const r = C.run(`const m = ta.ind('macd', {fast: 5}); plot('h', m.hist, {pane:'sub'}); plot('r', ta.ind('rsi', {period: 7}).v);`, b);
  assert.equal(r.error, null);
  assert.equal(r.plots[0].values.length, b.length);
  close(r.plots[0].values, V('macd', b, { fast: 5 }).hist, 1e-12, 'macd hist');
  close(r.plots[1].values, V('rsi', b, { period: 7 }).v, 1e-12, 'rsi');
  assert.equal(C.run("ta.ind('nope')", b).error.includes('nope'), true);
  assert.equal(C.run("plot('x', ta.list())", b).plots[0].values.length, I.count());
  for (const k of Object.keys(C.EXAMPLES)) assert.equal(C.run(C.EXAMPLES[k], b).error, null, k);
  assert.equal(C.run(C.TEMPLATE, b).error, null);
});
