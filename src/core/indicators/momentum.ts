// Momentum indicators and oscillators (own pane).
import type { IndicatorDef, OutputDef, Series } from './types';
import { line } from './ma';
import { percentRank } from './stats';
import { I, change, ema, highest, int, lowest, map, meanDev, nulls, num, ok, rma, roc, sma, src, str, sum, wma, zip } from './util';

const UP = '#26a69a', DOWN = '#ef5350';
const hist = (key: string, label: string, o: Partial<OutputDef> = {}): OutputDef => ({ key, label, kind: 'histogram', color: UP, color2: DOWN, ...o });
/** colour each bar green when it rose from the previous value, red when it fell (AO / AC) */
const risingColors = (v: Series) => v.map((x, i) => (ok(x) && i && ok(v[i - 1]) ? (x >= (v[i - 1] as number) ? UP : DOWN) : null));

/** Wilder's RSI of any series */
export function rsi(v: Series, n: number): Series {
  const d = change(v), g = rma(map(d, (x) => Math.max(x, 0)), n), l = rma(map(d, (x) => Math.max(-x, 0)), n);
  return zip(g, l, (a, c) => (c === 0 ? 100 : a === 0 ? 0 : 100 - 100 / (1 + a / c)));
}
/** raw stochastic %K of a series over n (50 when flat) */
export function stochOf(v: Series, hi: Series, lo: Series, n: number): Series {
  const h = highest(hi, n), l = lowest(lo, n);
  return v.map((x, i) => (ok(x) && ok(h[i]) && ok(l[i]) ? ((h[i] as number) === (l[i] as number) ? 50 : (100 * (x - (l[i] as number))) / ((h[i] as number) - (l[i] as number))) : null));
}
export function macd(v: Series, fast: number, slow: number, signal: number) {
  const m = zip(ema(v, fast), ema(v, slow), (a, b) => a - b), s = ema(m, signal);
  return { macd: m, signal: s, hist: zip(m, s, (a, b) => a - b) };
}
function stc(v: Series, fast: number, slow: number, cycle: number, f: number): Series {
  const m = zip(ema(v, fast), ema(v, slow), (a, b) => a - b), o = nulls(v.length);
  const lo1 = lowest(m, cycle), hi1 = highest(m, cycle);
  const pf = nulls(v.length); let f1 = 0, p: number | null = null;
  for (let i = 0; i < v.length; i++) {
    if (!ok(lo1[i])) continue;
    const r = (hi1[i] as number) - (lo1[i] as number); if (r > 0) f1 = (100 * ((m[i] as number) - (lo1[i] as number))) / r;
    p = p == null ? f1 : p + f * (f1 - p); pf[i] = p;
  }
  const lo2 = lowest(pf, cycle), hi2 = highest(pf, cycle); let f2 = 0, q: number | null = null;
  for (let i = 0; i < v.length; i++) {
    if (!ok(lo2[i])) continue;
    const r = (hi2[i] as number) - (lo2[i] as number); if (r > 0) f2 = (100 * ((pf[i] as number) - (lo2[i] as number))) / r;
    q = q == null ? f2 : q + f * (f2 - q); o[i] = q;
  }
  return o;
}
function fisher(b: { high: number; low: number }[], n: number): { fish: Series; trig: Series } {
  const m = b.map((x) => (x.high + x.low) / 2), h = highest(m, n), l = lowest(m, n), fish = nulls(b.length), trig = nulls(b.length);
  let val = 0, f = 0, started = false;
  for (let i = 0; i < b.length; i++) {
    if (!ok(h[i])) continue;
    const r = (h[i] as number) - (l[i] as number);
    val = 0.66 * (r > 0 ? ((m[i] as number) - (l[i] as number)) / r - 0.5 : 0) + 0.67 * val;
    val = Math.max(-0.999, Math.min(0.999, val));
    const prev = f; f = 0.5 * Math.log((1 + val) / (1 - val)) + 0.5 * f;
    fish[i] = f; if (started) trig[i] = prev; started = true;
  }
  return { fish, trig };
}
/** consecutive up (+n) / down (-n) closes, 0 when unchanged (Connors RSI) */
function streak(c: number[]): Series {
  const o: Series = [0]; let s = 0;
  for (let i = 1; i < c.length; i++) { const d = (c[i] as number) - (c[i - 1] as number); s = d > 0 ? (s > 0 ? s + 1 : 1) : d < 0 ? (s < 0 ? s - 1 : -1) : 0; o.push(s); }
  return o;
}

export const MOMENTUM: IndicatorDef[] = [
  {
    id: 'rsi', name: 'RSI', nameTh: 'ดัชนีกำลังสัมพัทธ์', tags: ['relative strength index', 'wilder'], category: 'momentum', placement: 'pane', format: 2, levels: [70, 30],
    desc: 'เทียบขนาดการขึ้นกับการลงเฉลี่ยของ N แท่ง เป็นค่า 0–100',
    inputs: [I.len(14), I.source()], outputs: [line('v', 'RSI', '#ab47bc')],
    calc: (b, p) => ({ values: { v: rsi(src(b, str(p, 'source', 'close')), int(p, 'period', 14)) } }),
  },
  {
    id: 'stoch', name: 'Stochastic', nameTh: 'สโตแคสติก', tags: ['stoch', '%k', '%d'], category: 'momentum', placement: 'pane', format: 2, levels: [80, 20],
    desc: 'ตำแหน่งราคาปิดในช่วงสูงสุด-ต่ำสุดของ N แท่ง (0 = ต่ำสุด, 100 = สูงสุด)',
    inputs: [I.len(14, 'k', '%K length'), I.len(3, 'smooth', '%K smoothing'), I.len(3, 'd', '%D length')], outputs: [line('k', '%K', '#2962ff'), line('d', '%D', '#ff6d00')],
    calc: (b, p) => { const k = sma(stochOf(src(b), b.map((x) => x.high), b.map((x) => x.low), int(p, 'k', 14)), int(p, 'smooth', 3)); return { values: { k, d: sma(k, int(p, 'd', 3)) } }; },
  },
  {
    id: 'stochrsi', name: 'Stochastic RSI', nameTh: 'สโตแคสติก RSI', tags: ['stochrsi'], category: 'momentum', placement: 'pane', format: 2, levels: [80, 20],
    desc: 'สโตแคสติกที่คำนวณจากค่า RSI แทนราคา จึงไวกว่า RSI ปกติ',
    inputs: [I.len(14, 'rsi', 'RSI length'), I.len(14, 'stoch', 'Stochastic length'), I.len(3, 'k', '%K smoothing'), I.len(3, 'd', '%D smoothing')], outputs: [line('k', '%K', '#2962ff'), line('d', '%D', '#ff6d00')],
    calc: (b, p) => { const r = rsi(src(b), int(p, 'rsi', 14)), k = sma(stochOf(r, r, r, int(p, 'stoch', 14)), int(p, 'k', 3)); return { values: { k, d: sma(k, int(p, 'd', 3)) } }; },
  },
  {
    id: 'macd', name: 'MACD', nameTh: 'แมคดี', tags: ['moving average convergence divergence'], category: 'momentum', placement: 'pane', format: 5, levels: [0],
    desc: 'ส่วนต่าง EMA เร็วกับ EMA ช้า เส้นสัญญาณ และฮิสโตแกรมของส่วนต่างทั้งสอง',
    inputs: [I.len(12, 'fast', 'Fast'), I.len(26, 'slow', 'Slow'), I.len(9, 'signal', 'Signal'), I.source()],
    outputs: [line('macd', 'MACD', '#2962ff'), line('sig', 'Signal', '#ff6d00'), hist('hist', 'Histogram')],
    calc: (b, p) => { const r = macd(src(b, str(p, 'source', 'close')), int(p, 'fast', 12), int(p, 'slow', 26), int(p, 'signal', 9)); return { values: { macd: r.macd, sig: r.signal, hist: r.hist } }; },
  },
  {
    id: 'ppo', name: 'PPO', nameTh: 'ออสซิลเลเตอร์ราคาเป็นเปอร์เซ็นต์', tags: ['percentage price oscillator'], category: 'momentum', placement: 'pane', format: 3, levels: [0],
    desc: 'เหมือน MACD แต่เป็น % ของ EMA ช้า จึงเทียบข้ามสินค้าได้',
    inputs: [I.len(12, 'fast', 'Fast'), I.len(26, 'slow', 'Slow'), I.len(9, 'signal', 'Signal')],
    outputs: [line('v', 'PPO', '#2962ff'), line('sig', 'Signal', '#ff6d00'), hist('hist', 'Histogram')],
    calc: (b, p) => { const c = src(b), v = zip(ema(c, int(p, 'fast', 12)), ema(c, int(p, 'slow', 26)), (a, s) => (s ? (100 * (a - s)) / s : null)), sig = ema(v, int(p, 'signal', 9)); return { values: { v, sig, hist: zip(v, sig, (a, s) => a - s) } }; },
  },
  {
    id: 'roc', name: 'Rate of Change', nameTh: 'อัตราการเปลี่ยนแปลง', tags: ['roc'], category: 'momentum', placement: 'pane', format: 3, levels: [0],
    desc: 'ราคาเปลี่ยนไปกี่ % เทียบกับ N แท่งก่อน',
    inputs: [I.len(9), I.source()], outputs: [line('v', 'ROC', '#26a69a')],
    calc: (b, p) => ({ values: { v: roc(src(b, str(p, 'source', 'close')), int(p, 'period', 9)) } }),
  },
  {
    id: 'mom', name: 'Momentum', nameTh: 'โมเมนตัม', category: 'momentum', placement: 'pane', format: 'price', levels: [0],
    desc: 'ราคาปัจจุบันลบราคาเมื่อ N แท่งก่อน (เป็นหน่วยราคา)',
    inputs: [I.len(10), I.source()], outputs: [line('v', 'Momentum', '#42a5f5')],
    calc: (b, p) => ({ values: { v: change(src(b, str(p, 'source', 'close')), int(p, 'period', 10)) } }),
  },
  {
    id: 'willr', name: 'Williams %R', nameTh: 'วิลเลียมส์ %R', tags: ['%r', 'williams r'], category: 'momentum', placement: 'pane', format: 2, levels: [-20, -80],
    desc: 'ราคาปิดห่างจากจุดสูงสุดของ N แท่งแค่ไหน (0 ถึง −100)',
    inputs: [I.len(14)], outputs: [line('v', '%R', '#7e57c2')],
    calc: (b, p) => { const n = int(p, 'period', 14), h = highest(b.map((x) => x.high), n), l = lowest(b.map((x) => x.low), n);
      return { values: { v: b.map((x, i) => (ok(h[i]) ? ((h[i] as number) === (l[i] as number) ? -50 : (-100 * ((h[i] as number) - x.close)) / ((h[i] as number) - (l[i] as number))) : null)) } }; },
  },
  {
    id: 'cci', name: 'CCI', nameTh: 'ดัชนีช่องสินค้าโภคภัณฑ์', tags: ['commodity channel index'], category: 'momentum', placement: 'pane', format: 2, levels: [100, -100],
    desc: 'ราคาเฉลี่ย (H+L+C)/3 ห่างจากค่าเฉลี่ยของมันกี่เท่าของส่วนเบี่ยงเบนเฉลี่ย',
    inputs: [I.len(20), I.source('hlc3')], outputs: [line('v', 'CCI', '#26a69a')],
    calc: (b, p) => { const n = int(p, 'period', 20), tp = src(b, str(p, 'source', 'hlc3')), m = sma(tp, n), md = meanDev(tp, n, m);
      return { values: { v: tp.map((x, i) => (ok(m[i]) ? ((md[i] as number) === 0 ? 0 : (x - (m[i] as number)) / (0.015 * (md[i] as number))) : null)) } }; },
  },
  {
    id: 'cmo', name: 'Chande Momentum Oscillator', nameTh: 'ออสซิลเลเตอร์โมเมนตัมของชานด์', tags: ['cmo'], category: 'momentum', placement: 'pane', format: 2, levels: [50, -50],
    desc: 'ผลรวมการขึ้นลบผลรวมการลง หารด้วยผลรวมทั้งหมด (−100 ถึง 100)',
    inputs: [I.len(9), I.source()], outputs: [line('v', 'CMO', '#ef6c00')],
    calc: (b, p) => { const n = int(p, 'period', 9), d = change(src(b, str(p, 'source', 'close'))), u = sum(map(d, (x) => Math.max(x, 0)), n), w = sum(map(d, (x) => Math.max(-x, 0)), n);
      return { values: { v: zip(u, w, (a, c) => (a + c > 0 ? (100 * (a - c)) / (a + c) : 0)) } }; },
  },
  {
    id: 'uo', name: 'Ultimate Oscillator', nameTh: 'อัลติเมตออสซิลเลเตอร์', tags: ['uo', 'larry williams'], category: 'momentum', placement: 'pane', format: 2, levels: [70, 30],
    desc: 'รวมแรงซื้อเทียบช่วงราคาจริงสามช่วงเวลา (7/14/28) ถ่วงน้ำหนัก 4:2:1',
    inputs: [I.len(7, 'p1', 'Fast'), I.len(14, 'p2', 'Middle'), I.len(28, 'p3', 'Slow')], outputs: [line('v', 'UO', '#ec407a')],
    calc: (b, p) => {
      const len = b.length, bp = nulls(len), t = nulls(len);
      for (let i = 1; i < len; i++) { const x = b[i]!, pc = b[i - 1]!.close; bp[i] = x.close - Math.min(x.low, pc); t[i] = Math.max(x.high, pc) - Math.min(x.low, pc); }
      const avg = (n: number) => zip(sum(bp, n), sum(t, n), (a, c) => (c > 0 ? a / c : 0));
      const a1 = avg(int(p, 'p1', 7)), a2 = avg(int(p, 'p2', 14)), a3 = avg(int(p, 'p3', 28));
      return { values: { v: a3.map((x, i) => (ok(x) && ok(a1[i]) && ok(a2[i]) ? (100 * (4 * (a1[i] as number) + 2 * (a2[i] as number) + x)) / 7 : null)) } };
    },
  },
  {
    id: 'ao', name: 'Awesome Oscillator', nameTh: 'ออซัมออสซิลเลเตอร์', tags: ['ao', 'bill williams'], category: 'momentum', placement: 'pane', format: 'price', levels: [0],
    desc: 'SMA 5 ลบ SMA 34 ของราคากลาง (H+L)/2 แท่งเขียว = สูงกว่าแท่งก่อน แดง = ต่ำกว่า',
    inputs: [I.len(5, 'fast', 'Fast'), I.len(34, 'slow', 'Slow')], outputs: [hist('v', 'AO')],
    calc: (b, p) => { const m = src(b, 'hl2'), v = zip(sma(m, int(p, 'fast', 5)), sma(m, int(p, 'slow', 34)), (a, c) => a - c); return { values: { v }, colors: { v: risingColors(v) } }; },
  },
  {
    id: 'ac', name: 'Accelerator Oscillator', nameTh: 'แอคเซเลอเรเตอร์ออสซิลเลเตอร์', tags: ['ac', 'bill williams'], category: 'momentum', placement: 'pane', format: 'price', levels: [0],
    desc: 'AO ลบค่าเฉลี่ย 5 แท่งของ AO ดูการเร่งหรือชะลอของโมเมนตัม',
    inputs: [I.len(5, 'fast', 'AO fast'), I.len(34, 'slow', 'AO slow'), I.len(5, 'period', 'Smoothing')], outputs: [hist('v', 'AC')],
    calc: (b, p) => { const m = src(b, 'hl2'), ao = zip(sma(m, int(p, 'fast', 5)), sma(m, int(p, 'slow', 34)), (a, c) => a - c), v = zip(ao, sma(ao, int(p, 'period', 5)), (a, c) => a - c); return { values: { v }, colors: { v: risingColors(v) } }; },
  },
  {
    id: 'dpo', name: 'Detrended Price Oscillator', nameTh: 'ออสซิลเลเตอร์ราคาตัดแนวโน้ม', tags: ['dpo'], category: 'momentum', placement: 'pane', format: 'price', levels: [0],
    desc: 'ราคาลบค่าเฉลี่ยที่เลื่อนย้อนหลังครึ่งช่วง เพื่อดูรอบขึ้นลงโดยไม่มีแนวโน้มใหญ่',
    inputs: [I.len(21)], outputs: [line('v', 'DPO', '#8d6e63')],
    calc: (b, p) => { const n = int(p, 'period', 21), k = Math.floor(n / 2) + 1, c = src(b), m = sma(c, n); return { values: { v: c.map((x, i) => (i >= k && ok(m[i - k]) ? x - (m[i - k] as number) : null)) } }; },
  },
  {
    id: 'tsi', name: 'True Strength Index', nameTh: 'ดัชนีความแข็งแกร่งแท้จริง', tags: ['tsi'], category: 'momentum', placement: 'pane', format: 2, levels: [0],
    desc: 'โมเมนตัมที่ผ่าน EMA สองชั้น หารด้วยขนาดการขยับที่ผ่าน EMA สองชั้นเหมือนกัน',
    inputs: [I.len(25, 'long', 'Long'), I.len(13, 'short', 'Short'), I.len(13, 'signal', 'Signal')], outputs: [line('v', 'TSI', '#2962ff'), line('sig', 'Signal', '#ff6d00', { width: 1 })],
    calc: (b, p) => { const l = int(p, 'long', 25), s = int(p, 'short', 13), d = change(src(b)), v = zip(ema(ema(d, l), s), ema(ema(map(d, Math.abs), l), s), (a, c) => (c ? (100 * a) / c : 0)); return { values: { v, sig: ema(v, int(p, 'signal', 13)) } }; },
  },
  {
    id: 'fisher', name: 'Fisher Transform', nameTh: 'ฟิชเชอร์ทรานส์ฟอร์ม', tags: ['ehlers'], category: 'momentum', placement: 'pane', format: 3, levels: [1.5, 0, -1.5],
    desc: 'แปลงตำแหน่งราคาในช่วง N แท่งให้มีการกระจายใกล้ปกติ จุดกลับตัวจึงเห็นชัด',
    inputs: [I.len(9)], outputs: [line('fish', 'Fisher', '#2962ff'), line('trig', 'Trigger', '#ff6d00', { width: 1 })],
    calc: (b, p) => { const r = fisher(b, int(p, 'period', 9)); return { values: { fish: r.fish, trig: r.trig } }; },
  },
  {
    id: 'coppock', name: 'Coppock Curve', nameTh: 'เส้นคอปปอก', category: 'momentum', placement: 'pane', format: 3, levels: [0],
    desc: 'WMA ของผลรวม ROC สองช่วง เดิมใช้กับกราฟรายเดือนเพื่อดูรอบใหญ่',
    inputs: [I.len(10, 'wma', 'WMA length'), I.len(14, 'long', 'Long ROC'), I.len(11, 'short', 'Short ROC')], outputs: [line('v', 'Coppock', '#26a69a')],
    calc: (b, p) => { const c = src(b); return { values: { v: wma(zip(roc(c, int(p, 'long', 14)), roc(c, int(p, 'short', 11)), (a, d) => a + d), int(p, 'wma', 10)) } }; },
  },
  {
    id: 'elderray', name: 'Elder Ray', nameTh: 'เอลเดอร์เรย์ (แรงกระทิง/แรงหมี)', tags: ['bull power', 'bear power'], category: 'momentum', placement: 'pane', format: 'price', levels: [0],
    desc: 'แรงกระทิง = High − EMA, แรงหมี = Low − EMA บอกว่าราคาไปไกลจากค่าเฉลี่ยแค่ไหน',
    inputs: [I.len(13)], outputs: [hist('bull', 'Bull power'), { ...hist('bear', 'Bear power'), color: '#ef9a9a', color2: DOWN }],
    calc: (b, p) => { const e = ema(src(b), int(p, 'period', 13)); return { values: { bull: b.map((x, i) => (ok(e[i]) ? x.high - (e[i] as number) : null)), bear: b.map((x, i) => (ok(e[i]) ? x.low - (e[i] as number) : null)) } }; },
  },
  {
    id: 'rvgi', name: 'Relative Vigor Index', nameTh: 'ดัชนีความกระฉับกระเฉงสัมพัทธ์', tags: ['rvi', 'rvgi'], category: 'momentum', placement: 'pane', format: 3, levels: [0],
    desc: 'เทียบ (ปิด − เปิด) กับ (สูง − ต่ำ) แบบเรียบ ขาขึ้นมักปิดสูงกว่าเปิด',
    inputs: [I.len(10)], outputs: [line('v', 'RVGI', '#26a69a'), line('sig', 'Signal', DOWN, { width: 1 })],
    calc: (b, p) => {
      const n = int(p, 'period', 10), len = b.length, nu = nulls(len), de = nulls(len);
      for (let i = 3; i < len; i++) { const f = (g: (x: { open: number; high: number; low: number; close: number }) => number) => (g(b[i]!) + 2 * g(b[i - 1]!) + 2 * g(b[i - 2]!) + g(b[i - 3]!)) / 6; nu[i] = f((x) => x.close - x.open); de[i] = f((x) => x.high - x.low); }
      const v = zip(sma(nu, n), sma(de, n), (a, c) => (c ? a / c : 0)), sig = v.map((x, i) => (i >= 3 && ok(x) && ok(v[i - 3]) ? (x + 2 * (v[i - 1] as number) + 2 * (v[i - 2] as number) + (v[i - 3] as number)) / 6 : null));
      return { values: { v, sig } };
    },
  },
  {
    id: 'smi', name: 'Stochastic Momentum Index', nameTh: 'ดัชนีโมเมนตัมสโตแคสติก', tags: ['smi', 'blau'], category: 'momentum', placement: 'pane', format: 2, levels: [40, -40],
    desc: 'ระยะของราคาปิดจากกึ่งกลางช่วงสูง-ต่ำ ผ่าน EMA สองชั้น (−100 ถึง 100)',
    inputs: [I.len(10, 'k', '%K length'), I.len(3, 'd', '%D smoothing'), I.len(3, 'signal', 'Signal')], outputs: [line('v', 'SMI', '#2962ff'), line('sig', 'Signal', '#ff6d00', { width: 1 })],
    calc: (b, p) => {
      const k = int(p, 'k', 10), d = int(p, 'd', 3), h = highest(b.map((x) => x.high), k), l = lowest(b.map((x) => x.low), k);
      const rel = b.map((x, i) => (ok(h[i]) ? x.close - ((h[i] as number) + (l[i] as number)) / 2 : null)), rng = zip(h, l, (a, c) => a - c);
      const v = zip(ema(ema(rel, d), d), ema(ema(rng, d), d), (a, c) => (c ? (100 * a) / (c / 2) : 0));
      return { values: { v, sig: ema(v, int(p, 'signal', 3)) } };
    },
  },
  {
    id: 'crsi', name: 'Connors RSI', nameTh: 'คอนเนอร์ส RSI', tags: ['crsi'], category: 'momentum', placement: 'pane', format: 2, levels: [90, 10],
    desc: 'ค่าเฉลี่ยของ RSI สั้น, RSI ของจำนวนแท่งขึ้น/ลงติดกัน และอันดับเปอร์เซ็นต์ของการเปลี่ยนแปลง',
    inputs: [I.len(3, 'rsi', 'RSI length'), I.len(2, 'streak', 'Streak RSI length'), I.len(100, 'rank', 'Percent rank length')], outputs: [line('v', 'CRSI', '#ab47bc')],
    calc: (b, p) => { const c = src(b), a = rsi(c, int(p, 'rsi', 3)), s = rsi(streak(c), int(p, 'streak', 2)), r = percentRank(roc(c, 1), int(p, 'rank', 100));
      return { values: { v: a.map((x, i) => (ok(x) && ok(s[i]) && ok(r[i]) ? (x + (s[i] as number) + (r[i] as number)) / 3 : null)) } }; },
  },
  {
    id: 'stc', name: 'Schaff Trend Cycle', nameTh: 'วงจรแนวโน้มของชาฟฟ์', tags: ['stc'], category: 'momentum', placement: 'pane', format: 2, levels: [75, 25],
    desc: 'สโตแคสติกสองรอบของ MACD ทำให้ได้เส้นรอบ 0–100 ที่ไวกว่า MACD',
    inputs: [I.len(23, 'fast', 'Fast'), I.len(50, 'slow', 'Slow'), I.len(10, 'cycle', 'Cycle'), I.float('factor', 'Factor', 0.5, 0.01, 1, 0.05)], outputs: [line('v', 'STC', '#ef6c00')],
    calc: (b, p) => ({ values: { v: stc(src(b), int(p, 'fast', 23), int(p, 'slow', 50), int(p, 'cycle', 10), num(p, 'factor', 0.5)) } }),
  },
  {
    id: 'bop', name: 'Balance of Power', nameTh: 'ดุลอำนาจ', tags: ['bop'], category: 'momentum', placement: 'pane', format: 3, levels: [0],
    desc: '(ปิด − เปิด) ÷ (สูง − ต่ำ) ใครคุมแท่งได้มากกว่า ระหว่างฝั่งซื้อกับฝั่งขาย',
    inputs: [I.len(14, 'period', 'Smoothing (1 = off)')], outputs: [line('v', 'BOP', '#26a69a')],
    calc: (b, p) => ({ values: { v: sma(b.map((x) => (x.high > x.low ? (x.close - x.open) / (x.high - x.low) : 0)), int(p, 'period', 14)) } }),
  },
  {
    id: 'kst', name: 'Know Sure Thing', nameTh: 'โนว์ชัวร์ธิง (KST)', tags: ['kst', 'pring'], category: 'momentum', placement: 'pane', format: 3, levels: [0],
    desc: 'ผลรวมถ่วงน้ำหนักของ ROC สี่ช่วงที่เรียบแล้ว ดูโมเมนตัมหลายรอบเวลาพร้อมกัน',
    inputs: [I.len(10, 'r1', 'ROC 1'), I.len(15, 'r2', 'ROC 2'), I.len(20, 'r3', 'ROC 3'), I.len(30, 'r4', 'ROC 4'), I.len(10, 's1', 'SMA 1'), I.len(10, 's2', 'SMA 2'), I.len(10, 's3', 'SMA 3'), I.len(15, 's4', 'SMA 4'), I.len(9, 'signal', 'Signal')],
    outputs: [line('v', 'KST', '#26a69a'), line('sig', 'Signal', DOWN, { width: 1 })],
    calc: (b, p) => {
      const c = src(b), r = (k: number) => sma(roc(c, int(p, 'r' + k, [10, 15, 20, 30][k - 1] as number)), int(p, 's' + k, [10, 10, 10, 15][k - 1] as number));
      const a = r(1), bb = r(2), cc = r(3), d = r(4), v = a.map((x, i) => (ok(x) && ok(bb[i]) && ok(cc[i]) && ok(d[i]) ? x + 2 * (bb[i] as number) + 3 * (cc[i] as number) + 4 * (d[i] as number) : null));
      return { values: { v, sig: sma(v, int(p, 'signal', 9)) } };
    },
  },
  {
    id: 'qstick', name: 'Qstick', nameTh: 'คิวสติก', category: 'momentum', placement: 'pane', format: 'price', levels: [0],
    desc: 'ค่าเฉลี่ยของ (ปิด − เปิด) บวก = แท่งเขียวเด่นกว่า ลบ = แท่งแดงเด่นกว่า',
    inputs: [I.len(8)], outputs: [line('v', 'Qstick', '#5c6bc0')],
    calc: (b, p) => ({ values: { v: sma(b.map((x) => x.close - x.open), int(p, 'period', 8)) } }),
  },
];
export const _mom = { stc, fisher, streak, rsi };
