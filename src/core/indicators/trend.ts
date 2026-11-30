// Trend indicators.
import type { IndicatorDef, Marker, Series } from './types';
import { line } from './ma';
import { I, atr, change, ema, highest, highestBars, int, linreg, lowest, lowestBars, nulls, num, ok, rma, sma, src, str, sum, tr, zip } from './util';

const UP = '#26a69a', DOWN = '#ef5350';
const mid = (h: Series, l: Series): Series => zip(h, l, (a, b) => (a + b) / 2);

/** Wilder's DMI: +DI, -DI, ADX (from bar 1: the first bar has no previous bar) */
export function dmi(b: { high: number; low: number; close: number }[], n: number, adxLen = n): { pdi: Series; mdi: Series; adx: Series } {
  const len = b.length, pdm = nulls(len), mdm = nulls(len), t = nulls(len), r = tr(b as never);
  for (let i = 1; i < len; i++) {
    const up = (b[i] as { high: number }).high - (b[i - 1] as { high: number }).high, dn = (b[i - 1] as { low: number }).low - (b[i] as { low: number }).low;
    pdm[i] = up > dn && up > 0 ? up : 0; mdm[i] = dn > up && dn > 0 ? dn : 0; t[i] = r[i] as number;
  }
  const st = rma(t, n), sp = rma(pdm, n), sm = rma(mdm, n);
  const pdi = zip(sp, st, (a, c) => (c > 0 ? (100 * a) / c : 0)), mdi = zip(sm, st, (a, c) => (c > 0 ? (100 * a) / c : 0));
  const dx = zip(pdi, mdi, (a, c) => (a + c > 0 ? (100 * Math.abs(a - c)) / (a + c) : 0));
  return { pdi, mdi, adx: rma(dx, adxLen) };
}

function supertrend(b: { high: number; low: number; close: number }[], n: number, m: number) {
  const a = atr(b as never, n), up = nulls(b.length), dn = nulls(b.length), dir: (1 | -1 | 0)[] = new Array(b.length).fill(0), markers: Marker[] = [];
  let fu: number | null = null, fd: number | null = null, d: 1 | -1 = 1;
  for (let i = 0; i < b.length; i++) {
    const ai = a[i]; if (!ok(ai)) continue;
    const x = b[i] as { high: number; low: number; close: number }, hl2 = (x.high + x.low) / 2, pc = i ? (b[i - 1] as { close: number }).close : x.close;
    let bu = hl2 - m * ai, bd = hl2 + m * ai;
    if (fu != null && pc > fu) bu = Math.max(bu, fu);
    if (fd != null && pc < fd) bd = Math.min(bd, fd);
    const prev: 1 | -1 = d;
    if (fu != null && fd != null) { if (d === -1 && x.close > fd) d = 1; else if (d === 1 && x.close < fu) d = -1; }
    fu = bu; fd = bd; dir[i] = d;
    if (d === 1) up[i] = bu; else dn[i] = bd;
    if (d !== prev) markers.push({ index: i, text: d === 1 ? 'Buy' : 'Sell', position: d === 1 ? 'below' : 'above', color: d === 1 ? UP : DOWN });
  }
  return { up, dn, dir, markers };
}

export function psar(b: { high: number; low: number; close: number }[], start: number, inc: number, max: number): Series {
  const o = nulls(b.length); if (b.length < 2) return o;
  const B = (i: number) => b[i] as { high: number; low: number; close: number };
  let up = B(1).close >= B(0).close, sar = up ? Math.min(B(0).low, B(1).low) : Math.max(B(0).high, B(1).high), ep = up ? Math.max(B(0).high, B(1).high) : Math.min(B(0).low, B(1).low), af = start;
  o[1] = sar;
  for (let i = 2; i < b.length; i++) {
    const x = B(i);
    sar = sar + af * (ep - sar);
    if (up) {
      sar = Math.min(sar, B(i - 1).low, B(i - 2).low);
      if (x.low < sar) { up = false; sar = ep; ep = x.low; af = start; }
      else if (x.high > ep) { ep = x.high; af = Math.min(max, af + inc); }
    } else {
      sar = Math.max(sar, B(i - 1).high, B(i - 2).high);
      if (x.high > sar) { up = true; sar = ep; ep = x.high; af = start; }
      else if (x.low < ep) { ep = x.low; af = Math.min(max, af + inc); }
    }
    o[i] = sar;
  }
  return o;
}

function zigzag(b: { high: number; low: number }[], devPct: number): { v: Series; markers: Marker[] } {
  const v = nulls(b.length), markers: Marker[] = []; if (!b.length) return { v, markers };
  let dir = 0, exI = 0, exP = 0, lastI = 0;
  const h = (i: number) => (b[i] as { high: number }).high, l = (i: number) => (b[i] as { low: number }).low;
  let hiI = 0, loI = 0;
  for (let i = 0; i < b.length; i++) {
    if (dir === 0) {   // wait for the first swing of devPct from the first bar's range
      if (h(i) > h(hiI)) hiI = i; if (l(i) < l(loI)) loI = i;
      if (h(hiI) >= l(loI) * (1 + devPct / 100)) {
        if (loI < hiI) { v[loI] = l(loI); dir = 1; exI = hiI; exP = h(hiI); lastI = loI; } else { v[hiI] = h(hiI); dir = -1; exI = loI; exP = l(loI); lastI = hiI; }
      }
      continue;
    }
    if (dir === 1) {
      if (h(i) > exP) { exP = h(i); exI = i; }
      else if (l(i) <= exP * (1 - devPct / 100)) { v[exI] = exP; markers.push({ index: exI, text: 'H', position: 'above', color: DOWN }); lastI = exI; dir = -1; exP = l(i); exI = i; }
    } else {
      if (l(i) < exP) { exP = l(i); exI = i; }
      else if (h(i) >= exP * (1 + devPct / 100)) { v[exI] = exP; markers.push({ index: exI, text: 'L', position: 'below', color: UP }); lastI = exI; dir = 1; exP = h(i); exI = i; }
    }
  }
  if (dir !== 0 && exI > lastI) v[exI] = exP;   // the unfinished leg (moves until confirmed)
  return { v, markers };
}

export const TREND: IndicatorDef[] = [
  {
    id: 'ichimoku', name: 'Ichimoku Cloud', nameTh: 'อิชิโมกุ', tags: ['ichimoku kinko hyo', 'kumo', 'tenkan', 'kijun'], category: 'trend', placement: 'overlay', format: 'price',
    desc: 'ชุดเส้นสมดุลจากจุดกึ่งกลางสูงสุด-ต่ำสุดหลายช่วง พร้อมเมฆที่เลื่อนไปข้างหน้า',
    inputs: [I.len(9, 'tenkan', 'Tenkan'), I.len(26, 'kijun', 'Kijun'), I.len(52, 'senkou', 'Senkou B'), I.len(26, 'disp', 'Displacement')],
    outputs: [line('tenkan', 'Tenkan', '#2962ff', { width: 1 }), line('kijun', 'Kijun', '#b71c1c', { width: 1 }),
      line('spanA', 'Senkou A', '#43a047', { width: 1, offset: (p) => int(p, 'disp', 26) - 1 }), line('spanB', 'Senkou B', '#e53935', { width: 1, offset: (p) => int(p, 'disp', 26) - 1 }),
      line('chikou', 'Chikou', '#9c27b0', { width: 1, offset: (p) => -(int(p, 'disp', 26) - 1) })],
    calc: (b, p) => {
      const H = b.map((x) => x.high), L = b.map((x) => x.low), dc = (n: number) => mid(highest(H, n), lowest(L, n));
      const t = dc(int(p, 'tenkan', 9)), k = dc(int(p, 'kijun', 26));
      return { values: { tenkan: t, kijun: k, spanA: zip(t, k, (a, c) => (a + c) / 2), spanB: dc(int(p, 'senkou', 52)), chikou: b.map((x) => x.close) } };
    },
  },
  {
    id: 'supertrend', name: 'SuperTrend', nameTh: 'ซูเปอร์เทรนด์', category: 'trend', placement: 'overlay', format: 'price',
    desc: 'เส้นตามแนวโน้มจาก ATR ใต้ราคาเมื่อขาขึ้น เหนือราคาเมื่อขาลง สลับข้างเมื่อราคาปิดทะลุ',
    inputs: [I.len(10, 'period', 'ATR length'), I.float('mult', 'Multiplier', 3, 0.1, 20, 0.1)],
    outputs: [line('up', 'Up', UP, { gaps: true }), line('dn', 'Down', DOWN, { gaps: true })],
    calc: (b, p) => { const r = supertrend(b, int(p, 'period', 10), num(p, 'mult', 3)); return { values: { up: r.up, dn: r.dn }, markers: r.markers }; },
  },
  {
    id: 'psar', name: 'Parabolic SAR', nameTh: 'พาราโบลิก SAR', tags: ['sar', 'stop and reverse'], category: 'trend', placement: 'overlay', format: 'price',
    desc: 'จุดหยุดตามแนวโน้มที่ขยับเข้าหาราคาเร็วขึ้นเรื่อย ๆ และกลับข้างเมื่อราคาแตะ',
    inputs: [I.float('start', 'Start', 0.02, 0.001, 1, 0.01), I.float('inc', 'Increment', 0.02, 0.001, 1, 0.01), I.float('max', 'Maximum', 0.2, 0.01, 1, 0.01)],
    outputs: [{ key: 'v', label: 'SAR', kind: 'dots', color: '#2196f3', width: 2 }],
    calc: (b, p) => ({ values: { v: psar(b, num(p, 'start', 0.02), num(p, 'inc', 0.02), num(p, 'max', 0.2)) } }),
  },
  {
    id: 'adx', name: 'ADX / DMI', nameTh: 'ดัชนีทิศทาง ADX', tags: ['average directional index', 'directional movement', '+di', '-di', 'dmi'], category: 'trend', placement: 'pane', format: 2, levels: [25],
    desc: 'ADX วัดความแรงของแนวโน้ม (ไม่บอกทิศ) ส่วน +DI / −DI บอกว่าฝั่งไหนแรงกว่า',
    inputs: [I.len(14, 'period', 'DI length'), I.len(14, 'adx', 'ADX smoothing')],
    outputs: [line('adx', 'ADX', '#ff9800'), line('pdi', '+DI', UP, { width: 1 }), line('mdi', '−DI', DOWN, { width: 1 })],
    calc: (b, p) => { const r = dmi(b, int(p, 'period', 14), int(p, 'adx', 14)); return { values: { adx: r.adx, pdi: r.pdi, mdi: r.mdi } }; },
  },
  {
    id: 'aroon', name: 'Aroon', nameTh: 'อรูน', category: 'trend', placement: 'pane', format: 2, levels: [70, 30],
    desc: 'นับว่าจุดสูงสุด/ต่ำสุดล่าสุดเกิดขึ้นมาแล้วกี่แท่ง แปลงเป็น 0–100',
    inputs: [I.len(25)], outputs: [line('up', 'Aroon Up', UP), line('dn', 'Aroon Down', DOWN), line('osc', 'Oscillator', '#9e9e9e', { width: 1, hidden: true })],
    calc: (b, p) => {
      const n = int(p, 'period', 25), hb = highestBars(b.map((x) => x.high), n + 1), lb = lowestBars(b.map((x) => x.low), n + 1);
      const up = hb.map((x) => (ok(x) ? (100 * (n - x)) / n : null)), dn = lb.map((x) => (ok(x) ? (100 * (n - x)) / n : null));
      return { values: { up, dn, osc: zip(up, dn, (a, c) => a - c) } };
    },
  },
  {
    id: 'vortex', name: 'Vortex', nameTh: 'วอร์เท็กซ์', tags: ['vi+', 'vi-'], category: 'trend', placement: 'pane', format: 3, levels: [1],
    desc: 'เทียบแรงเคลื่อนขึ้นกับลงเทียบกับช่วงราคา เส้น VI+ เหนือ VI− แปลว่าแรงขึ้นมากกว่า',
    inputs: [I.len(14)], outputs: [line('p', 'VI+', UP), line('m', 'VI−', DOWN)],
    calc: (b, p) => {
      const n = int(p, 'period', 14), len = b.length, vp = nulls(len), vm = nulls(len), t = nulls(len), r = tr(b);
      for (let i = 1; i < len; i++) { const x = b[i]!, y = b[i - 1]!; vp[i] = Math.abs(x.high - y.low); vm[i] = Math.abs(x.low - y.high); t[i] = r[i] as number; }
      const st = sum(t, n);
      return { values: { p: zip(sum(vp, n), st, (a, c) => (c > 0 ? a / c : null)), m: zip(sum(vm, n), st, (a, c) => (c > 0 ? a / c : null)) } };
    },
  },
  {
    id: 'trix', name: 'TRIX', nameTh: 'ทริกซ์', category: 'trend', placement: 'pane', format: 4, levels: [0],
    desc: 'อัตราเปลี่ยนแปลง (%) ต่อแท่งของ EMA สามชั้น ตัดความแกว่งเล็ก ๆ ออก',
    inputs: [I.len(15), I.len(9, 'signal', 'Signal')], outputs: [line('v', 'TRIX', '#e91e63'), line('sig', 'Signal', '#90a4ae', { width: 1 })],
    calc: (b, p) => {
      const n = int(p, 'period', 15), e3 = ema(ema(ema(src(b), n), n), n);
      const v = e3.map((x, i) => (i && ok(x) && ok(e3[i - 1]) && e3[i - 1] !== 0 ? (100 * (x - (e3[i - 1] as number))) / (e3[i - 1] as number) : null));
      return { values: { v, sig: ema(v, int(p, 'signal', 9)) } };
    },
  },
  {
    id: 'massindex', name: 'Mass Index', nameTh: 'แมสอินเด็กซ์', category: 'trend', placement: 'pane', format: 2, levels: [27, 26.5],
    desc: 'ผลรวมอัตราส่วน EMA ของช่วงราคา ใช้ดูช่วงที่ช่วงราคากว้างขึ้นผิดปกติ ("reversal bulge")',
    inputs: [I.len(9, 'ema', 'EMA length'), I.len(25, 'period', 'Sum length')], outputs: [line('v', 'Mass', '#8e24aa')],
    calc: (b, p) => { const e = int(p, 'ema', 9), e1 = ema(b.map((x) => x.high - x.low), e), e2 = ema(e1, e); return { values: { v: sum(zip(e1, e2, (a, c) => (c > 0 ? a / c : null)), int(p, 'period', 25)) } }; },
  },
  {
    id: 'chandekroll', name: 'Chande Kroll Stop', nameTh: 'จุดหยุดของชานด์-ครอลล์', category: 'trend', placement: 'overlay', format: 'price',
    desc: 'จุดหยุดสองเส้นจากจุดสูง/ต่ำสุดลบ/บวก ATR แล้วเลือกค่าสุดขั้วอีกรอบ',
    inputs: [I.len(10, 'p', 'ATR length (p)'), I.float('x', 'Multiplier (x)', 1, 0.1, 10, 0.1), I.len(9, 'q', 'Stop length (q)')],
    outputs: [line('long', 'Stop long', UP, { width: 1 }), line('short', 'Stop short', DOWN, { width: 1 })],
    calc: (b, pr) => {
      const p = int(pr, 'p', 10), x = num(pr, 'x', 1), q = int(pr, 'q', 9), a = atr(b, p);
      const fh = zip(highest(b.map((c) => c.high), p), a, (h, v) => h - x * v), fl = zip(lowest(b.map((c) => c.low), p), a, (l, v) => l + x * v);
      return { values: { short: highest(fh, q), long: lowest(fl, q) } };
    },
  },
  {
    id: 'linregch', name: 'Linear Regression Channel', nameTh: 'ช่องถดถอยเชิงเส้น', tags: ['regression', 'channel'], category: 'trend', placement: 'overlay', format: 'price', repaints: true,
    desc: 'เส้นตรงที่พอดีกับ N แท่งล่าสุด ± ส่วนเบี่ยงเบนมาตรฐาน (วาดใหม่ทุกแท่ง)',
    inputs: [I.len(100, 'period', 'Length', 2), I.float('dev', 'Deviations', 2, 0.1, 10, 0.1), I.source()],
    outputs: [line('mid', 'Middle', '#2962ff', { width: 1 }), line('up', 'Upper', '#2962ff', { width: 1, style: 'dashed' }), line('lo', 'Lower', '#2962ff', { width: 1, style: 'dashed' })],
    calc: (b, p) => {
      const n = Math.min(int(p, 'period', 100, 2), b.length), s = src(b, str(p, 'source', 'close')), mid = nulls(b.length), up = nulls(b.length), lo = nulls(b.length);
      if (n >= 2) {
        const r = linreg(s, n), e = b.length - 1, a = r.intercept[e], sl = r.slope[e];
        if (ok(a) && ok(sl)) {
          let q = 0; for (let k = 0; k < n; k++) q += ((s[e - n + 1 + k] as number) - (a + sl * k)) ** 2;
          const d = num(p, 'dev', 2) * Math.sqrt(q / n);
          for (let k = 0; k < n; k++) { const y = a + sl * k; mid[e - n + 1 + k] = y; up[e - n + 1 + k] = y + d; lo[e - n + 1 + k] = y - d; }
        }
      }
      return { values: { mid, up, lo } };
    },
  },
  {
    id: 'chop', name: 'Choppiness Index', nameTh: 'ดัชนีความแกว่ง', tags: ['chop'], category: 'trend', placement: 'pane', format: 2, levels: [61.8, 38.2],
    desc: 'ค่าสูงแปลว่าราคาแกว่งไม่มีทิศ ค่าต่ำแปลว่าราคาวิ่งเป็นแนวโน้ม (0–100)',
    inputs: [I.len(14, 'period', 'Length', 2)], outputs: [line('v', 'CHOP', '#26a69a')],
    calc: (b, p) => {
      const n = int(p, 'period', 14, 2), s = sum(tr(b), n), hh = highest(b.map((x) => x.high), n), ll = lowest(b.map((x) => x.low), n);
      return { values: { v: s.map((x, i) => (ok(x) && ok(hh[i]) && (hh[i] as number) > (ll[i] as number) ? (100 * Math.log10(x / ((hh[i] as number) - (ll[i] as number)))) / Math.log10(n) : null)) } };
    },
  },
  {
    id: 'alligator', name: 'Williams Alligator', nameTh: 'อัลลิเกเตอร์ของวิลเลียมส์', tags: ['jaw', 'teeth', 'lips', 'bill williams'], category: 'trend', placement: 'overlay', format: 'price',
    desc: 'เส้น SMMA สามเส้น (กราม ฟัน ริมฝีปาก) เลื่อนไปข้างหน้า เส้นพันกัน = ตลาดพัก กางออก = มีแนวโน้ม',
    inputs: [I.len(13, 'jaw', 'Jaw'), I.len(8, 'jawOff', 'Jaw offset', 0), I.len(8, 'teeth', 'Teeth'), I.len(5, 'teethOff', 'Teeth offset', 0), I.len(5, 'lips', 'Lips'), I.len(3, 'lipsOff', 'Lips offset', 0)],
    outputs: [line('jaw', 'Jaw', '#2962ff', { offset: (p) => int(p, 'jawOff', 8, 0) }), line('teeth', 'Teeth', '#e53935', { offset: (p) => int(p, 'teethOff', 5, 0) }), line('lips', 'Lips', '#43a047', { offset: (p) => int(p, 'lipsOff', 3, 0) })],
    calc: (b, p) => { const m = src(b, 'hl2'); return { values: { jaw: rma(m, int(p, 'jaw', 13)), teeth: rma(m, int(p, 'teeth', 8)), lips: rma(m, int(p, 'lips', 5)) } }; },
  },
  {
    id: 'gator', name: 'Gator Oscillator', nameTh: 'เกเตอร์ออสซิลเลเตอร์', tags: ['bill williams'], category: 'trend', placement: 'pane', format: 'price',
    desc: 'ระยะห่างระหว่างเส้นของ Alligator เป็นแท่งบน/ล่าง สีเขียว = กางออก สีแดง = หุบเข้า',
    inputs: [I.len(13, 'jaw', 'Jaw'), I.len(8, 'teeth', 'Teeth'), I.len(5, 'lips', 'Lips')],
    outputs: [{ key: 'up', label: 'Upper', kind: 'histogram', color: UP, color2: DOWN }, { key: 'dn', label: 'Lower', kind: 'histogram', color: UP, color2: DOWN }],
    calc: (b, p) => {
      const m = src(b, 'hl2'), sh = (v: Series, k: number) => v.map((_, i) => (i >= k ? v[i - k] ?? null : null));
      const jaw = sh(rma(m, int(p, 'jaw', 13)), 8), teeth = sh(rma(m, int(p, 'teeth', 8)), 5), lips = sh(rma(m, int(p, 'lips', 5)), 3);
      const up = zip(jaw, teeth, (a, c) => Math.abs(a - c)), dn = zip(teeth, lips, (a, c) => -Math.abs(a - c));
      const col = (v: Series, sign: number) => v.map((x, i) => (ok(x) && i && ok(v[i - 1]) ? (sign * x >= sign * (v[i - 1] as number) ? UP : DOWN) : null));
      return { values: { up, dn }, colors: { up: col(up, 1), dn: col(dn, -1) } };
    },
  },
  {
    id: 'fractals', name: 'Williams Fractals', nameTh: 'แฟร็กทัลของวิลเลียมส์', tags: ['fractal', 'bill williams'], category: 'trend', placement: 'overlay', format: 'price', repaints: true,
    desc: 'จุดสูง/ต่ำที่มีแท่งต่ำกว่า/สูงกว่าทั้งสองข้าง — ยืนยันได้หลังจากแท่งด้านขวาปิดครบ จึงขึ้นย้อนหลัง',
    inputs: [I.len(2, 'period', 'Bars each side')],
    outputs: [{ key: 'up', label: 'Up fractal', kind: 'dots', color: DOWN, width: 3 }, { key: 'dn', label: 'Down fractal', kind: 'dots', color: UP, width: 3 }],
    calc: (b, p) => {
      const n = int(p, 'period', 2), up = nulls(b.length), dn = nulls(b.length);
      for (let i = n; i < b.length - n; i++) {
        let isH = true, isL = true; const x = b[i]!;
        for (let j = 1; j <= n; j++) { const a = b[i - j]!, c = b[i + j]!; if (!(x.high > a.high && x.high > c.high)) isH = false; if (!(x.low < a.low && x.low < c.low)) isL = false; }
        if (isH) up[i] = x.high;
        if (isL) dn[i] = x.low;
      }
      return { values: { up, dn } };
    },
  },
  {
    id: 'zigzag', name: 'ZigZag', nameTh: 'ซิกแซก', tags: ['swing'], category: 'trend', placement: 'overlay', format: 'price', repaints: true,
    desc: 'เส้นเชื่อมจุดกลับตัวที่ราคาย้อนเกินกี่ % — ขาสุดท้ายขยับได้จนกว่าจะยืนยัน',
    inputs: [I.float('dev', 'Deviation %', 1, 0.01, 50, 0.1)], outputs: [line('v', 'ZigZag', '#ff9800')],
    calc: (b, p) => { const r = zigzag(b, num(p, 'dev', 1)); return { values: { v: r.v }, markers: r.markers }; },
  },
  {
    id: 'vhf', name: 'Vertical Horizontal Filter', nameTh: 'ตัวกรองแนวตั้ง-แนวนอน', tags: ['vhf'], category: 'trend', placement: 'pane', format: 3,
    desc: 'ช่วงราคาปิดสูงสุด-ต่ำสุดเทียบกับผลรวมการขยับทีละแท่ง ค่าสูง = มีแนวโน้ม ค่าต่ำ = ไซด์เวย์',
    inputs: [I.len(28)], outputs: [line('v', 'VHF', '#5c6bc0')],
    calc: (b, p) => {
      const n = int(p, 'period', 28), c = src(b), hc = highest(c, n), lc = lowest(c, n), s = sum(change(c).map((x) => (ok(x) ? Math.abs(x) : null)), n);
      return { values: { v: s.map((x, i) => (ok(x) && x > 0 && ok(hc[i]) ? ((hc[i] as number) - (lc[i] as number)) / x : null)) } };
    },
  },
];
export const _trend = { supertrend, zigzag, sma };
