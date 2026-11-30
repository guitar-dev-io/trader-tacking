// Moving averages (drawn on the price chart).
import type { IndicatorDef, OutputDef, Series } from './types';
import { I, change, ema, highest, int, linreg, lowest, nulls, num, ok, rma, runs, sma, src, str, sum, vol, wma, zip } from './util';

export const line = (key: string, label: string, color: string, o: Partial<OutputDef> = {}): OutputDef => ({ key, label, kind: 'line', color, width: 2, ...o });

/** double / triple EMA */
const dema = (v: Series, n: number): Series => { const e1 = ema(v, n), e2 = ema(e1, n); return zip(e1, e2, (a, b) => 2 * a - b); };
const tema = (v: Series, n: number): Series => { const e1 = ema(v, n), e2 = ema(e1, n), e3 = ema(e2, n); return e1.map((a, i) => (ok(a) && ok(e2[i]) && ok(e3[i]) ? 3 * a - 3 * (e2[i] as number) + (e3[i] as number) : null)); };
export const hma = (v: Series, n: number): Series => {
  const h = wma(v, Math.max(1, Math.floor(n / 2))), f = wma(v, n);
  return wma(zip(h, f, (a, b) => 2 * a - b), Math.max(1, Math.round(Math.sqrt(n))));
};
/** triangular MA = SMA of an SMA (StockCharts / TradingView) */
const trima = (v: Series, n: number): Series => (n % 2 ? sma(sma(v, (n + 1) / 2), (n + 1) / 2) : sma(sma(v, n / 2), n / 2 + 1));
/** Kaufman adaptive MA: efficiency ratio over n, fast/slow EMA constants; starts at the price n bars in */
export function kama(v: Series, n: number, fast: number, slow: number): Series {
  return runs(v, (x) => {
    const o = nulls(x.length), fs = 2 / (fast + 1), ss = 2 / (slow + 1);
    let k: number | null = null, noise = 0;
    for (let i = 1; i < x.length; i++) {
      noise += Math.abs((x[i] as number) - (x[i - 1] as number));
      if (i > n) noise -= Math.abs((x[i - n] as number) - (x[i - n - 1] as number));
      if (i < n) continue;
      if (k == null) { k = x[i - 1] as number; }
      const er = noise > 0 ? Math.abs((x[i] as number) - (x[i - n] as number)) / noise : 0;
      const sc = (er * (fs - ss) + ss) ** 2;
      k = k + sc * ((x[i] as number) - k); o[i] = k;
    }
    return o;
  });
}
export function alma(v: Series, n: number, offset: number, sigma: number): Series {
  const m = offset * (n - 1), s = n / sigma, w: number[] = [];
  let norm = 0; for (let j = 0; j < n; j++) { const wj = Math.exp(-((j - m) ** 2) / (2 * s * s)); w.push(wj); norm += wj; }
  return runs(v, (x) => { const o = nulls(x.length); for (let i = n - 1; i < x.length; i++) { let a = 0; for (let j = 0; j < n; j++) a += (w[j] as number) * (x[i - n + 1 + j] as number); o[i] = a / norm; } return o; });
}
/** Tillson T3: six EMAs combined with the volume factor */
function t3(v: Series, n: number, a: number): Series {
  const e1 = ema(v, n), e2 = ema(e1, n), e3 = ema(e2, n), e4 = ema(e3, n), e5 = ema(e4, n), e6 = ema(e5, n);
  const c1 = -(a ** 3), c2 = 3 * a * a + 3 * a ** 3, c3 = -6 * a * a - 3 * a - 3 * a ** 3, c4 = 1 + 3 * a + a ** 3 + 3 * a * a;
  return e6.map((x, i) => (ok(x) ? c1 * x + c2 * (e5[i] as number) + c3 * (e4[i] as number) + c4 * (e3[i] as number) : null));
}
/** McGinley dynamic (TradingView form: md += (p - md) / (n · (p/md)^4)), seeded with the SMA */
function mcginley(v: Series, n: number): Series {
  const seed = sma(v, n), o = nulls(v.length); let md: number | null = null;
  for (let i = 0; i < v.length; i++) {
    const p = v[i]; if (!ok(p)) { md = null; continue; }
    if (md == null) { const s = seed[i]; if (ok(s)) { md = s; o[i] = md; } continue; }
    md = md + (p - md) / (n * (p / md) ** 4); o[i] = md;
  }
  return o;
}
/** Ehlers' fractal adaptive MA (n even): fractal dimension of the two halves vs the whole window */
function frama(b: { high: number; low: number }[], v: Series, n: number): Series {
  const h = n / 2, hi = b.map((x) => x.high), lo = b.map((x) => x.low);
  const h1 = highest(hi, h), l1 = lowest(lo, h), h3 = highest(hi, n), l3 = lowest(lo, n);
  const o = nulls(v.length); let f: number | null = null;
  for (let i = 0; i < v.length; i++) {
    const p = v[i]; if (!ok(p)) { f = null; continue; }
    if (i < n - 1 || !ok(h1[i]) || !ok(h1[i - h]) || !ok(h3[i])) continue;
    const n1 = ((h1[i] as number) - (l1[i] as number)) / h, n2 = ((h1[i - h] as number) - (l1[i - h] as number)) / h, n3 = ((h3[i] as number) - (l3[i] as number)) / n;
    let a = 1;
    if (n1 > 0 && n2 > 0 && n3 > 0) { const d = (Math.log(n1 + n2) - Math.log(n3)) / Math.LN2; a = Math.exp(-4.6 * (d - 1)); }
    a = Math.max(0.01, Math.min(1, a));
    f = f == null ? p : a * p + (1 - a) * f; o[i] = f;
  }
  return o;
}
/** Chande's VIDYA: EMA whose alpha is scaled by |CMO(cmoLen)| */
function vidya(v: Series, n: number, cmoLen: number): Series {
  const d = change(v), up = sum(d.map((x) => (ok(x) ? Math.max(x, 0) : null)), cmoLen), dn = sum(d.map((x) => (ok(x) ? Math.max(-x, 0) : null)), cmoLen);
  const seed = sma(v, n), a = 2 / (n + 1), o = nulls(v.length); let y: number | null = null;
  for (let i = 0; i < v.length; i++) {
    const p = v[i]; if (!ok(p)) { y = null; continue; }
    if (y == null) { if (ok(seed[i]) && ok(up[i])) { y = seed[i] as number; o[i] = y; } continue; }
    const u = up[i] as number, w = dn[i] as number, k = u + w > 0 ? Math.abs(u - w) / (u + w) : 0;
    y = a * k * p + (1 - a * k) * y; o[i] = y;
  }
  return o;
}
/** Ehlers' 2-pole super smoother */
function superSmoother(v: Series, n: number): Series {
  const a = Math.exp((-Math.SQRT2 * Math.PI) / n), b = 2 * a * Math.cos((Math.SQRT2 * Math.PI) / n), c2 = b, c3 = -a * a, c1 = 1 - c2 - c3;
  return runs(v, (x) => {
    const o = nulls(x.length);
    for (let i = 0; i < x.length; i++) {
      if (i < 2) { o[i] = x[i] as number; continue; }
      o[i] = (c1 * ((x[i] as number) + (x[i - 1] as number))) / 2 + c2 * (o[i - 1] as number) + c3 * (o[i - 2] as number);
    }
    return o.map((y, i) => (i < n - 1 ? null : y));
  });
}

const one = (id: string, name: string, nameTh: string, color: string, period: number, desc: string, f: (v: Series, n: number) => Series, tags: string[] = []): IndicatorDef => ({
  id, name, nameTh, tags, category: 'ma', placement: 'overlay', desc, format: 'price',
  inputs: [I.len(period), I.source()], outputs: [line('v', name, color)],
  calc: (b, p) => ({ values: { v: f(src(b, str(p, 'source', 'close')), int(p, 'period', period)) } }),
});

export const MA: IndicatorDef[] = [
  one('sma', 'SMA', 'ค่าเฉลี่ยเคลื่อนที่อย่างง่าย', '#f5a623', 20, 'ราคาเฉลี่ยของ N แท่งล่าสุด ทุกแท่งมีน้ำหนักเท่ากัน', sma, ['simple moving average', 'ma']),
  one('ema', 'EMA', 'ค่าเฉลี่ยเคลื่อนที่แบบเอ็กซ์โปเนนเชียล', '#2962ff', 50, 'ค่าเฉลี่ยที่ให้น้ำหนักแท่งล่าสุดมากกว่า จึงตามราคาเร็วกว่า SMA', ema, ['exponential moving average']),
  one('wma', 'WMA', 'ค่าเฉลี่ยถ่วงน้ำหนัก', '#e040fb', 20, 'ค่าเฉลี่ยที่ถ่วงน้ำหนักเป็นเส้นตรง แท่งใหม่สุดมีน้ำหนักมากสุด', wma, ['weighted moving average', 'lwma']),
  one('dema', 'DEMA', 'ค่าเฉลี่ย EMA สองชั้น', '#00bcd4', 20, 'EMA ที่หักความล่าช้าออกด้วย 2×EMA − EMA ของ EMA', dema, ['double exponential']),
  one('tema', 'TEMA', 'ค่าเฉลี่ย EMA สามชั้น', '#26a69a', 20, 'EMA สามชั้นที่ลดความล่าช้าลงอีก (3×E1 − 3×E2 + E3)', tema, ['triple exponential']),
  one('trima', 'TRIMA', 'ค่าเฉลี่ยสามเหลี่ยม', '#8d6e63', 20, 'SMA ของ SMA ให้น้ำหนักกลางช่วงมากสุด เส้นจึงเรียบมาก', trima, ['triangular moving average']),
  one('hma', 'Hull MA', 'ค่าเฉลี่ยฮัลล์', '#ff7043', 21, 'ค่าเฉลี่ยที่เรียบและตามราคาเร็ว สร้างจาก WMA หลายช่วง', hma, ['hma', 'hull']),
  {
    id: 'kama', name: 'KAMA', nameTh: 'ค่าเฉลี่ยปรับตัวของคอฟแมน', tags: ['kaufman adaptive'], category: 'ma', placement: 'overlay', format: 'price',
    desc: 'ค่าเฉลี่ยที่เร็วขึ้นเมื่อราคาวิ่งเป็นทาง และช้าลงเมื่อราคาแกว่งไปมา',
    inputs: [I.len(10, 'period', 'ER length'), I.len(2, 'fast', 'Fast'), I.len(30, 'slow', 'Slow'), I.source()], outputs: [line('v', 'KAMA', '#7e57c2')],
    calc: (b, p) => ({ values: { v: kama(src(b, str(p, 'source', 'close')), int(p, 'period', 10), int(p, 'fast', 2), int(p, 'slow', 30)) } }),
  },
  {
    id: 'alma', name: 'ALMA', nameTh: 'ค่าเฉลี่ยของ Arnaud Legoux', tags: ['arnaud legoux'], category: 'ma', placement: 'overlay', format: 'price',
    desc: 'ค่าเฉลี่ยถ่วงน้ำหนักแบบระฆังคว่ำ เลื่อนน้ำหนักไปทางแท่งล่าสุด ทั้งเรียบและไว',
    inputs: [I.len(9), I.float('offset', 'Offset', 0.85, 0, 1, 0.05), I.float('sigma', 'Sigma', 6, 0.5, 50, 0.5), I.source()], outputs: [line('v', 'ALMA', '#ec407a')],
    calc: (b, p) => ({ values: { v: alma(src(b, str(p, 'source', 'close')), int(p, 'period', 9), num(p, 'offset', 0.85), num(p, 'sigma', 6)) } }),
  },
  {
    id: 'vwma', name: 'VWMA', nameTh: 'ค่าเฉลี่ยถ่วงด้วยวอลุ่ม', tags: ['volume weighted moving average'], category: 'ma', placement: 'overlay', format: 'price', volume: true,
    desc: 'ค่าเฉลี่ยที่แท่งวอลุ่มมาก (tick volume ใน MT5) มีน้ำหนักมากกว่า',
    inputs: [I.len(20), I.source()], outputs: [line('v', 'VWMA', '#29b6f6')],
    calc: (b, p) => { const n = int(p, 'period', 20), s = src(b, str(p, 'source', 'close')), v = vol(b); const pv = sum(s.map((x, i) => x * (v[i] as number)), n), vs = sum(v, n); return { values: { v: zip(pv, vs, (a, c) => (c > 0 ? a / c : null)) } }; },
  },
  one('smma', 'SMMA (RMA)', 'ค่าเฉลี่ยแบบเรียบของไวล์เดอร์', '#9ccc65', 14, 'ค่าเฉลี่ยแบบ Wilder (alpha = 1/N) ใช้ใน RSI และ ATR', rma, ['rma', 'wilder', 'smoothed moving average']),
  {
    id: 'zlema', name: 'ZLEMA', nameTh: 'EMA ไร้ความล่าช้า', tags: ['zero lag ema'], category: 'ma', placement: 'overlay', format: 'price',
    desc: 'EMA ของราคาที่ชดเชยความล่าช้าด้วยส่วนต่างจากราคาเมื่อ (N−1)/2 แท่งก่อน',
    inputs: [I.len(20), I.source()], outputs: [line('v', 'ZLEMA', '#ffca28')],
    calc: (b, p) => { const n = int(p, 'period', 20), s = src(b, str(p, 'source', 'close')), L = Math.floor((n - 1) / 2); return { values: { v: ema(s.map((x, i) => (i >= L ? 2 * x - (s[i - L] as number) : null)), n) } }; },
  },
  {
    id: 't3', name: 'T3', nameTh: 'ค่าเฉลี่ย T3 ของทิลสัน', tags: ['tillson'], category: 'ma', placement: 'overlay', format: 'price',
    desc: 'ค่าเฉลี่ยจาก EMA หกชั้นผสมกัน เรียบมากแต่ยังตามราคาได้ดี',
    inputs: [I.len(5), I.float('vf', 'Volume factor', 0.7, 0, 1, 0.05), I.source()], outputs: [line('v', 'T3', '#ab47bc')],
    calc: (b, p) => ({ values: { v: t3(src(b, str(p, 'source', 'close')), int(p, 'period', 5), num(p, 'vf', 0.7)) } }),
  },
  one('lsma', 'LSMA', 'ค่าเฉลี่ยกำลังสองน้อยที่สุด', '#5c6bc0', 25, 'ปลายเส้นถดถอยเชิงเส้นของ N แท่งล่าสุด (Linear Regression Curve)', (v, n) => linreg(v, n).value, ['least squares', 'linear regression curve']),
  one('mcginley', 'McGinley Dynamic', 'แม็คกินลีย์ ไดนามิก', '#26c6da', 14, 'ค่าเฉลี่ยที่ปรับความเร็วตามระยะห่างของราคาจากเส้นเอง ลดการกระโดด', mcginley, ['md']),
  {
    id: 'frama', name: 'FRAMA', nameTh: 'ค่าเฉลี่ยปรับตามแฟร็กทัล', tags: ['fractal adaptive', 'ehlers'], category: 'ma', placement: 'overlay', format: 'price',
    desc: 'ค่าเฉลี่ยของ Ehlers ที่ปรับความเร็วตามมิติแฟร็กทัลของราคา (เป็นทาง = เร็ว, แกว่ง = ช้า)',
    inputs: [{ ...I.len(16), min: 2, step: 2 }, I.source('hl2')], outputs: [line('v', 'FRAMA', '#d4e157')],
    calc: (b, p) => { let n = int(p, 'period', 16, 2); if (n % 2) n++; return { values: { v: frama(b, src(b, str(p, 'source', 'hl2')), n) } }; },
  },
  {
    id: 'vidya', name: 'VIDYA', nameTh: 'ค่าเฉลี่ยดัชนีความผันผวนของชานด์', tags: ['variable index dynamic average', 'chande'], category: 'ma', placement: 'overlay', format: 'price',
    desc: 'EMA ที่เร่งความเร็วตามความแรงของโมเมนตัม (CMO) ช่วงไซด์เวย์จะแทบนิ่ง',
    inputs: [I.len(20), I.len(9, 'cmo', 'CMO length'), I.source()], outputs: [line('v', 'VIDYA', '#ff8a65')],
    calc: (b, p) => ({ values: { v: vidya(src(b, str(p, 'source', 'close')), int(p, 'period', 20), int(p, 'cmo', 9)) } }),
  },
  one('supersmoother', 'Super Smoother', 'ซูเปอร์สมูทเทอร์ของเอห์เลอร์ส', '#80cbc4', 10, 'ฟิลเตอร์สองขั้วของ Ehlers ตัดความแกว่งสั้น ๆ ออก ได้เส้นเรียบที่ล่าช้าน้อย', superSmoother, ['ehlers']),
];
export const _ma = { dema, tema, trima, t3, mcginley, frama, vidya, superSmoother };
