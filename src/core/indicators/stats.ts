// Statistics: correlation with another symbol, regression slope / r², z-score, median, percent rank.
import type { Bar, IndicatorDef, Series } from './types';
import { line } from './ma';
import { I, int, linreg, nulls, ok, sma, src, stdev, str, zip } from './util';

/** share of the previous n values that are ≤ the current value, in % (TradingView's ta.percentrank) */
export function percentRank(v: Series, n: number): Series {
  return v.map((x, i) => {
    if (!ok(x) || i < n) return null;
    let c = 0; for (let j = i - n; j < i; j++) { const y = v[j]; if (!ok(y)) return null; if (y <= x) c++; }
    return (100 * c) / n;
  });
}
/** rolling median of n (sorted window, insert/remove in O(n)) */
export function median(v: Series, n: number): Series {
  const o = nulls(v.length), w: number[] = [];
  let run = 0;
  const ins = (x: number) => { let lo = 0, hi = w.length; while (lo < hi) { const m = (lo + hi) >> 1; if ((w[m] as number) < x) lo = m + 1; else hi = m; } w.splice(lo, 0, x); };
  const del = (x: number) => { let lo = 0, hi = w.length; while (lo < hi) { const m = (lo + hi) >> 1; if ((w[m] as number) < x) lo = m + 1; else hi = m; } w.splice(lo, 1); };
  for (let i = 0; i < v.length; i++) {
    const x = v[i]; if (!ok(x)) { w.length = 0; run = 0; continue; }
    ins(x); run++; if (run > n) del(v[i - n] as number);
    if (run >= n) o[i] = n % 2 ? (w[(n - 1) / 2] as number) : ((w[n / 2 - 1] as number) + (w[n / 2] as number)) / 2;
  }
  return o;
}
/** Pearson correlation of two aligned series over n (null when a value in the window is missing) */
export function correlation(a: Series, b: Series, n: number): Series {
  const o = nulls(a.length); let k = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, ba = 0, bb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    if (!ok(x) || !ok(y)) { k = 0; sa = sb = saa = sbb = sab = 0; continue; }
    if (k === 0) { ba = x; bb = y; }
    const dx = x - ba, dy = y - bb; sa += dx; sb += dy; saa += dx * dx; sbb += dy * dy; sab += dx * dy; k++;
    if (k > n) { const px = (a[i - n] as number) - ba, py = (b[i - n] as number) - bb; sa -= px; sb -= py; saa -= px * px; sbb -= py * py; sab -= px * py; }
    if (k >= n) { const cov = sab - (sa * sb) / n, va = saa - (sa * sa) / n, vb = sbb - (sb * sb) / n; o[i] = va > 0 && vb > 0 ? Math.max(-1, Math.min(1, cov / Math.sqrt(va * vb))) : null; }
  }
  return o;
}
/** closes of `other` at the times of `bars` (exact time match, else null) */
export function alignCloses(bars: Bar[], other: Bar[] | null | undefined): Series {
  if (!other || !other.length) return nulls(bars.length);
  const m = new Map<number, number>(); for (const x of other) m.set(x.time, x.close);
  return bars.map((x) => m.get(x.time) ?? null);
}

export const STATS: IndicatorDef[] = [
  {
    id: 'correl', name: 'Correlation Coefficient', nameTh: 'ค่าสหสัมพันธ์กับอีก symbol', tags: ['correlation', 'pearson'], category: 'stats', placement: 'pane', format: 3, levels: [1, 0, -1], secondary: true,
    desc: 'ราคาปิดของกราฟนี้กับอีก symbol ขยับไปทางเดียวกันแค่ไหน (+1 ไปทางเดียวกัน, −1 สวนทาง)',
    inputs: [{ key: 'symbol', label: 'Symbol', type: 'symbol', default: 'EURUSD' }, I.len(20, 'period', 'Length', 2)], outputs: [line('v', 'Correlation', '#42a5f5')],
    calc: (b, p, ctx) => ({ values: { v: correlation(src(b), alignCloses(b, ctx.secondary), int(p, 'period', 20, 2)) } }),
  },
  {
    id: 'lrslope', name: 'Linear Regression Slope', nameTh: 'ความชันการถดถอยเชิงเส้น', tags: ['slope', 'regression'], category: 'stats', placement: 'pane', format: 'price', levels: [0],
    desc: 'ความชันของเส้นตรงที่พอดีกับ N แท่งล่าสุด (ราคาเปลี่ยนต่อแท่ง)',
    inputs: [I.len(20, 'period', 'Length', 2), I.source()], outputs: [line('v', 'Slope', '#26a69a')],
    calc: (b, p) => ({ values: { v: linreg(src(b, str(p, 'source', 'close')), int(p, 'period', 20, 2)).slope } }),
  },
  {
    id: 'rsquared', name: 'R-Squared', nameTh: 'ค่า R² ของการถดถอย', tags: ['r2', 'coefficient of determination'], category: 'stats', placement: 'pane', format: 3, levels: [0.7],
    desc: 'ราคาเรียงตัวเป็นเส้นตรงแค่ไหนใน N แท่ง (0 = กระจาย, 1 = เป็นเส้นตรงพอดี)',
    inputs: [I.len(20, 'period', 'Length', 2), I.source()], outputs: [line('v', 'R²', '#ab47bc')],
    calc: (b, p) => ({ values: { v: linreg(src(b, str(p, 'source', 'close')), int(p, 'period', 20, 2)).r2 } }),
  },
  {
    id: 'zscore', name: 'Z-Score', nameTh: 'ค่ามาตรฐาน (Z-score)', tags: ['standard score'], category: 'stats', placement: 'pane', format: 2, levels: [2, 0, -2],
    desc: 'ราคาห่างจากค่าเฉลี่ย N แท่งกี่เท่าของส่วนเบี่ยงเบนมาตรฐาน',
    inputs: [I.len(20, 'period', 'Length', 2), I.source()], outputs: [line('v', 'Z', '#ef6c00')],
    calc: (b, p) => { const n = int(p, 'period', 20, 2), s = src(b, str(p, 'source', 'close')), m = sma(s, n), sd = stdev(s, n); return { values: { v: s.map((x, i) => (ok(m[i]) && (sd[i] as number) > 0 ? (x - (m[i] as number)) / (sd[i] as number) : null)) } }; },
  },
  {
    id: 'median', name: 'Moving Median', nameTh: 'ค่ามัธยฐานเคลื่อนที่', tags: ['median'], category: 'stats', placement: 'overlay', format: 'price',
    desc: 'ค่ากลางของราคา N แท่งล่าสุด ไม่ไหวตามแท่งที่ผิดปกติเหมือนค่าเฉลี่ย',
    inputs: [I.len(20), I.source()], outputs: [line('v', 'Median', '#8d6e63')],
    calc: (b, p) => ({ values: { v: median(src(b, str(p, 'source', 'close')), int(p, 'period', 20)) } }),
  },
  {
    id: 'percentrank', name: 'Percent Rank', nameTh: 'อันดับเปอร์เซ็นต์', tags: ['percentile'], category: 'stats', placement: 'pane', format: 1, levels: [80, 20],
    desc: 'ราคาปัจจุบันสูงกว่าหรือเท่ากับกี่ % ของ N แท่งก่อนหน้า',
    inputs: [I.len(100), I.source()], outputs: [line('v', '%Rank', '#5c6bc0')],
    calc: (b, p) => ({ values: { v: percentRank(src(b, str(p, 'source', 'close')), int(p, 'period', 100)) } }),
  },
];
export const _stats = { zip };
