// Volatility indicators: bands / channels on the price chart and volatility measures in a pane.
import type { IndicatorDef, Series } from './types';
import { line } from './ma';
import { I, atr, ema, highest, int, linreg, lowest, map, num, ok, sma, src, stdev, stdevS, str, sum, tr, zip } from './util';

const UP = '#26a69a', DOWN = '#ef5350';
export function bollinger(v: Series, n: number, k: number) {
  const m = sma(v, n), sd = stdev(v, n);
  return { mid: m, up: zip(m, sd, (a, s) => a + k * s), lo: zip(m, sd, (a, s) => a - k * s) };
}
/** bars per year for annualising (auto from the timeframe: 252 trading days) */
export function barsPerYear(tfSec: number | undefined, given: number): number {
  if (given > 0) return given;
  const t = tfSec || 86400;
  return t >= 604800 ? 52 * (604800 / t) : t >= 86400 ? 252 * (86400 / t) : 252 * (86400 / t);
}

export const VOLATILITY: IndicatorDef[] = [
  {
    id: 'atr', name: 'ATR', nameTh: 'ช่วงราคาจริงเฉลี่ย', tags: ['average true range', 'wilder'], category: 'volatility', placement: 'pane', format: 'price',
    desc: 'ค่าเฉลี่ยของช่วงราคาจริงต่อแท่ง (รวมช่องว่างราคา) ใช้วัดว่าราคาขยับเฉลี่ยแท่งละเท่าไร',
    inputs: [I.len(14)], outputs: [line('v', 'ATR', '#ef5350')],
    calc: (b, p) => ({ values: { v: atr(b, int(p, 'period', 14)) } }),
  },
  {
    id: 'natr', name: 'NATR', nameTh: 'ATR เป็นเปอร์เซ็นต์', tags: ['normalized average true range'], category: 'volatility', placement: 'pane', format: 3,
    desc: 'ATR หารด้วยราคาปิด × 100 เทียบความผันผวนข้ามสินค้าหรือข้ามช่วงราคาได้',
    inputs: [I.len(14)], outputs: [line('v', 'NATR %', '#ff7043')],
    calc: (b, p) => ({ values: { v: zip(atr(b, int(p, 'period', 14)), src(b), (a, c) => (c ? (100 * a) / c : null)) } }),
  },
  {
    id: 'bb', name: 'Bollinger Bands', nameTh: 'โบลลิงเจอร์แบนด์', tags: ['bollinger', 'bbands'], category: 'volatility', placement: 'overlay', format: 'price',
    desc: 'SMA กับเส้นบน-ล่างห่างออกไป K เท่าของส่วนเบี่ยงเบนมาตรฐาน กว้างเมื่อผันผวน แคบเมื่อนิ่ง',
    inputs: [I.len(20), I.float('mult', 'StdDev', 2, 0.1, 10, 0.1), I.source()],
    outputs: [line('up', 'Upper', '#7e57c2'), line('mid', 'Basis', '#ff9800', { width: 1 }), line('lo', 'Lower', '#7e57c2')],
    calc: (b, p) => ({ values: bollinger(src(b, str(p, 'source', 'close')), int(p, 'period', 20), num(p, 'mult', 2)) }),
  },
  {
    id: 'bbpctb', name: 'Bollinger %B', nameTh: 'ตำแหน่งในโบลลิงเจอร์ (%B)', tags: ['percent b'], category: 'volatility', placement: 'pane', format: 3, levels: [1, 0.5, 0],
    desc: 'ราคาอยู่ตรงไหนในแบนด์: 0 = เส้นล่าง, 1 = เส้นบน, เกิน 1 = เหนือแบนด์',
    inputs: [I.len(20), I.float('mult', 'StdDev', 2, 0.1, 10, 0.1)], outputs: [line('v', '%B', '#7e57c2')],
    calc: (b, p) => { const c = src(b), r = bollinger(c, int(p, 'period', 20), num(p, 'mult', 2)); return { values: { v: c.map((x, i) => (ok(r.up[i]) && (r.up[i] as number) > (r.lo[i] as number) ? (x - (r.lo[i] as number)) / ((r.up[i] as number) - (r.lo[i] as number)) : null)) } }; },
  },
  {
    id: 'bbw', name: 'Bollinger Bandwidth', nameTh: 'ความกว้างโบลลิงเจอร์', tags: ['bandwidth', 'squeeze'], category: 'volatility', placement: 'pane', format: 3,
    desc: '(เส้นบน − เส้นล่าง) ÷ เส้นกลาง × 100 ค่าต่ำมาก = แบนด์บีบตัว',
    inputs: [I.len(20), I.float('mult', 'StdDev', 2, 0.1, 10, 0.1)], outputs: [line('v', 'Bandwidth %', '#42a5f5')],
    calc: (b, p) => { const r = bollinger(src(b), int(p, 'period', 20), num(p, 'mult', 2)); return { values: { v: r.mid.map((m, i) => (ok(m) && m !== 0 ? (100 * ((r.up[i] as number) - (r.lo[i] as number))) / m : null)) } }; },
  },
  {
    id: 'keltner', name: 'Keltner Channel', nameTh: 'ช่องเคลท์เนอร์', tags: ['kc'], category: 'volatility', placement: 'overlay', format: 'price',
    desc: 'EMA กับเส้นบน-ล่างห่างออกไป K เท่าของ ATR',
    inputs: [I.len(20, 'period', 'EMA length'), I.float('mult', 'Multiplier', 2, 0.1, 10, 0.1), I.len(10, 'atr', 'ATR length')],
    outputs: [line('up', 'Upper', '#00bcd4'), line('mid', 'Basis', '#00bcd4', { width: 1 }), line('lo', 'Lower', '#00bcd4')],
    calc: (b, p) => { const m = ema(src(b), int(p, 'period', 20)), a = atr(b, int(p, 'atr', 10)), k = num(p, 'mult', 2); return { values: { up: zip(m, a, (x, y) => x + k * y), mid: m, lo: zip(m, a, (x, y) => x - k * y) } }; },
  },
  {
    id: 'donchian', name: 'Donchian Channel', nameTh: 'ช่องดอนเชียน', tags: ['price channel'], category: 'volatility', placement: 'overlay', format: 'price',
    desc: 'จุดสูงสุดและต่ำสุดของ N แท่งล่าสุด พร้อมเส้นกึ่งกลาง',
    inputs: [I.len(20)], outputs: [line('up', 'Upper', '#26a69a'), line('mid', 'Basis', '#9e9e9e', { width: 1 }), line('lo', 'Lower', '#ef5350')],
    calc: (b, p) => { const n = int(p, 'period', 20), up = highest(b.map((x) => x.high), n), lo = lowest(b.map((x) => x.low), n); return { values: { up, lo, mid: zip(up, lo, (a, c) => (a + c) / 2) } }; },
  },
  {
    id: 'stdev', name: 'Standard Deviation', nameTh: 'ส่วนเบี่ยงเบนมาตรฐาน', tags: ['stddev', 'sd'], category: 'volatility', placement: 'pane', format: 'price',
    desc: 'ราคาปิดกระจายตัวรอบค่าเฉลี่ยของ N แท่งมากแค่ไหน (หน่วยราคา)',
    inputs: [I.len(20), I.source()], outputs: [line('v', 'StdDev', '#ab47bc')],
    calc: (b, p) => ({ values: { v: stdev(src(b, str(p, 'source', 'close')), int(p, 'period', 20)) } }),
  },
  {
    id: 'hv', name: 'Historical Volatility', nameTh: 'ความผันผวนในอดีต', tags: ['hv', 'realized volatility'], category: 'volatility', placement: 'pane', format: 2,
    desc: 'ส่วนเบี่ยงเบนของผลตอบแทนแบบ log ปรับเป็นรายปี (%)',
    inputs: [I.len(20), { key: 'ppy', label: 'Bars per year (0 = auto, 252 days)', type: 'int', default: 0, min: 0, max: 1000000 }], outputs: [line('v', 'HV %', '#ef6c00')],
    calc: (b, p, ctx) => { const c = src(b), r = c.map((x, i) => (i && (c[i - 1] as number) > 0 && x > 0 ? Math.log(x / (c[i - 1] as number)) : null)), k = Math.sqrt(barsPerYear(ctx.tfSec, int(p, 'ppy', 0, 0)));
      return { values: { v: map(stdevS(r, int(p, 'period', 20, 2)), (x) => 100 * x * k) } }; },
  },
  {
    id: 'chaikinvol', name: 'Chaikin Volatility', nameTh: 'ความผันผวนของไชคิน', category: 'volatility', placement: 'pane', format: 2, levels: [0],
    desc: 'ช่วงสูง-ต่ำที่ผ่าน EMA เปลี่ยนไปกี่ % เทียบ N แท่งก่อน',
    inputs: [I.len(10, 'ema', 'EMA length'), I.len(10, 'period', 'ROC length')], outputs: [line('v', 'CV %', '#26c6da')],
    calc: (b, p) => { const e = ema(b.map((x) => x.high - x.low), int(p, 'ema', 10)), n = int(p, 'period', 10); return { values: { v: e.map((x, i) => (ok(x) && i >= n && ok(e[i - n]) && e[i - n] !== 0 ? (100 * (x - (e[i - n] as number))) / (e[i - n] as number) : null)) } }; },
  },
  {
    id: 'ulcer', name: 'Ulcer Index', nameTh: 'ดัชนีอัลเซอร์', category: 'volatility', placement: 'pane', format: 3,
    desc: 'วัดความลึกและความยาวของการย่อตัวจากจุดสูงสุดล่าสุด (ความเสี่ยงขาลง)',
    inputs: [I.len(14)], outputs: [line('v', 'Ulcer', '#e53935')],
    calc: (b, p) => { const n = int(p, 'period', 14), c = src(b), h = highest(c, n), d = c.map((x, i) => (ok(h[i]) ? ((100 * (x - (h[i] as number))) / (h[i] as number)) ** 2 : null)); return { values: { v: map(sum(d, n), (s) => Math.sqrt(s / n)) } }; },
  },
  {
    id: 'envelopes', name: 'Envelopes', nameTh: 'เอนเวลโลป', tags: ['ma envelope'], category: 'volatility', placement: 'overlay', format: 'price',
    desc: 'เส้นบน-ล่างห่างจาก SMA คงที่เป็น % ของราคา',
    inputs: [I.len(20), I.float('pct', 'Percent', 2.5, 0.01, 50, 0.1)], outputs: [line('up', 'Upper', '#ff9800', { width: 1 }), line('mid', 'Basis', '#9e9e9e', { width: 1 }), line('lo', 'Lower', '#ff9800', { width: 1 })],
    calc: (b, p) => { const m = sma(src(b), int(p, 'period', 20)), k = num(p, 'pct', 2.5) / 100; return { values: { up: map(m, (x) => x * (1 + k)), mid: m, lo: map(m, (x) => x * (1 - k)) } }; },
  },
  {
    id: 'starc', name: 'STARC Bands', nameTh: 'สตาร์คแบนด์', tags: ['stoller'], category: 'volatility', placement: 'overlay', format: 'price',
    desc: 'SMA สั้นกับเส้นบน-ล่างห่างออกไป K เท่าของ ATR (ของ Manning Stoller)',
    inputs: [I.len(6, 'period', 'SMA length'), I.len(15, 'atr', 'ATR length'), I.float('mult', 'Multiplier', 2, 0.1, 10, 0.1)],
    outputs: [line('up', 'Upper', '#8e24aa', { width: 1 }), line('mid', 'Basis', '#9e9e9e', { width: 1 }), line('lo', 'Lower', '#8e24aa', { width: 1 })],
    calc: (b, p) => { const m = sma(src(b), int(p, 'period', 6)), a = atr(b, int(p, 'atr', 15)), k = num(p, 'mult', 2); return { values: { up: zip(m, a, (x, y) => x + k * y), mid: m, lo: zip(m, a, (x, y) => x - k * y) } }; },
  },
  {
    id: 'chandelier', name: 'Chandelier Exit', nameTh: 'แชนเดอเลียร์เอ็กซิต', category: 'volatility', placement: 'overlay', format: 'price',
    desc: 'จุดสูงสุด N แท่งลบ K×ATR (สำหรับฝั่งซื้อ) และจุดต่ำสุดบวก K×ATR (ฝั่งขาย)',
    inputs: [I.len(22), I.float('mult', 'Multiplier', 3, 0.1, 10, 0.1)], outputs: [line('long', 'Long exit', UP, { width: 1 }), line('short', 'Short exit', DOWN, { width: 1 })],
    calc: (b, p) => { const n = int(p, 'period', 22), k = num(p, 'mult', 3), a = atr(b, n); return { values: { long: zip(highest(b.map((x) => x.high), n), a, (h, y) => h - k * y), short: zip(lowest(b.map((x) => x.low), n), a, (l, y) => l + k * y) } }; },
  },
  {
    id: 'rvi', name: 'Relative Volatility Index', nameTh: 'ดัชนีความผันผวนสัมพัทธ์', tags: ['rvi', 'dorsey'], category: 'volatility', placement: 'pane', format: 2, levels: [50],
    desc: 'คล้าย RSI แต่ใช้ส่วนเบี่ยงเบนมาตรฐานของวันขึ้นเทียบวันลง (0–100)',
    inputs: [I.len(10, 'period', 'StdDev length'), I.len(14, 'smooth', 'Smoothing')], outputs: [line('v', 'RVI', '#7e57c2')],
    calc: (b, p) => {
      const c = src(b), sd = stdev(c, int(p, 'period', 10)), m = int(p, 'smooth', 14);
      const u = sd.map((s, i) => (ok(s) && i ? ((c[i] as number) > (c[i - 1] as number) ? s : 0) : null)), d = sd.map((s, i) => (ok(s) && i ? ((c[i] as number) < (c[i - 1] as number) ? s : 0) : null));
      return { values: { v: zip(ema(u, m), ema(d, m), (a, e) => (a + e > 0 ? (100 * a) / (a + e) : 50)) } };
    },
  },
  {
    id: 'squeeze', name: 'TTM Squeeze', nameTh: 'สควีซ (BB ใน Keltner)', tags: ['squeeze momentum', 'ttm', 'lazybear'], category: 'volatility', placement: 'pane', format: 'price', levels: [0],
    desc: 'จุดแดงเมื่อ Bollinger อยู่ใน Keltner (ราคาบีบตัว) จุดเขียวเมื่อหลุดออก พร้อมฮิสโตแกรมโมเมนตัม',
    inputs: [I.len(20, 'period', 'Length'), I.float('bb', 'BB StdDev', 2, 0.1, 10, 0.1), I.float('kc', 'KC multiplier', 1.5, 0.1, 10, 0.1)],
    outputs: [{ key: 'mom', label: 'Momentum', kind: 'histogram', color: UP, color2: DOWN }, { key: 'sqz', label: 'Squeeze', kind: 'dots', color: '#9e9e9e', width: 2 }],
    calc: (b, p) => {
      const n = int(p, 'period', 20), c = src(b), bb = bollinger(c, n, num(p, 'bb', 2)), m = sma(c, n), rng = sma(tr(b), n), k = num(p, 'kc', 1.5);
      const hh = highest(b.map((x) => x.high), n), ll = lowest(b.map((x) => x.low), n);
      const base = c.map((x, i) => (ok(hh[i]) && ok(m[i]) ? x - (((hh[i] as number) + (ll[i] as number)) / 2 + (m[i] as number)) / 2 : null));
      const mom = linreg(base, n).value, sqz = m.map((x) => (ok(x) ? 0 : null));
      const sc = m.map((x, i) => { if (!ok(x) || !ok(rng[i]) || !ok(bb.up[i])) return null; const on = (bb.lo[i] as number) > x - k * (rng[i] as number) && (bb.up[i] as number) < x + k * (rng[i] as number); return on ? DOWN : UP; });
      const mc = mom.map((x, i) => (!ok(x) ? null : i && ok(mom[i - 1]) ? (x >= 0 ? (x > (mom[i - 1] as number) ? '#00e676' : '#1b5e20') : (x < (mom[i - 1] as number) ? '#ff1744' : '#b71c1c')) : x >= 0 ? UP : DOWN));
      return { values: { mom, sqz }, colors: { mom: mc, sqz: sc } };
    },
  },
];
