// Rolling-window building blocks. Every function is causal (value at i uses inputs 0..i) and O(n) or O(n·w)
// with a small window. Series may start with nulls (warm-up of an earlier step); a null inside the data
// restarts the window, like a new series.
import type { Bar, InputDef, Params, Series } from './types';

export const nulls = (n: number): Series => new Array<number | null>(n).fill(null);
export const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);

/** Run `f` on each contiguous stretch of non-null values and put the results back at the same indices. */
export function runs(v: Series, f: (x: number[]) => Series): Series {
  const out = nulls(v.length);
  let i = 0;
  while (i < v.length) {
    if (!ok(v[i])) { i++; continue; }
    let j = i; while (j < v.length && ok(v[j])) j++;
    const r = f(v.slice(i, j) as number[]);
    for (let k = 0; k < r.length; k++) out[i + k] = r[k] ?? null;
    i = j;
  }
  return out;
}

// ---------------------------------------------------------------- price sources
export type Source = 'close' | 'open' | 'high' | 'low' | 'hl2' | 'hlc3' | 'ohlc4' | 'hlcc4';
export const SOURCES: { value: Source; label: string }[] = [
  { value: 'close', label: 'Close' }, { value: 'open', label: 'Open' }, { value: 'high', label: 'High' }, { value: 'low', label: 'Low' },
  { value: 'hl2', label: '(H+L)/2' }, { value: 'hlc3', label: '(H+L+C)/3' }, { value: 'ohlc4', label: '(O+H+L+C)/4' }, { value: 'hlcc4', label: '(H+L+C+C)/4' },
];
export function src(b: Bar[], s: string = 'close'): number[] {
  switch (s) {
    case 'open': return b.map((x) => x.open);
    case 'high': return b.map((x) => x.high);
    case 'low': return b.map((x) => x.low);
    case 'hl2': return b.map((x) => (x.high + x.low) / 2);
    case 'hlc3': return b.map((x) => (x.high + x.low + x.close) / 3);
    case 'ohlc4': return b.map((x) => (x.open + x.high + x.low + x.close) / 4);
    case 'hlcc4': return b.map((x) => (x.high + x.low + 2 * x.close) / 4);
    default: return b.map((x) => x.close);
  }
}
export const vol = (b: Bar[]): number[] => b.map((x) => (ok(x.volume) ? (x.volume as number) : 0));

// ---------------------------------------------------------------- moving averages
/** simple moving average (rolling sum, re-based on the first value for precision) */
export const sma = (v: Series, n: number): Series => runs(v, (x) => {
  const o = nulls(x.length); if (n < 1) return o;
  const base = x[0] as number; let s = 0;
  for (let i = 0; i < x.length; i++) { s += (x[i] as number) - base; if (i >= n) s -= (x[i - n] as number) - base; if (i >= n - 1) o[i] = base + s / n; }
  return o;
});
/** exponential MA, alpha = 2/(n+1), seeded with the SMA of the first n values (StockCharts / TradingView) */
export const ema = (v: Series, n: number): Series => emaAlpha(v, n, 2 / (n + 1));
/** Wilder's smoothing (RMA / SMMA), alpha = 1/n, seeded with an SMA */
export const rma = (v: Series, n: number): Series => emaAlpha(v, n, 1 / n);
export function emaAlpha(v: Series, n: number, a: number): Series {
  return runs(v, (x) => {
    const o = nulls(x.length); if (n < 1) return o;
    let e = 0;
    for (let i = 0; i < x.length; i++) {
      const xi = x[i] as number;
      if (i < n - 1) { e += xi; continue; }
      if (i === n - 1) { e = (e + xi) / n; o[i] = e; continue; }
      e = a * xi + (1 - a) * e; o[i] = e;
    }
    return o;
  });
}
/** linearly weighted MA (newest weight n) — O(n) rolling */
export const wma = (v: Series, n: number): Series => runs(v, (x) => {
  const o = nulls(x.length); if (n < 1) return o;
  const d = (n * (n + 1)) / 2, base = x[0] as number; let s = 0, w = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = (x[i] as number) - base;
    if (i < n) { w += (i + 1) * xi; s += xi; if (i === n - 1) o[i] = base + w / d; continue; }
    w += n * xi - s; s += xi - ((x[i - n] as number) - base);   // shift weights down by one, drop the oldest
    o[i] = base + w / d;
  }
  return o;
});
export const sum = (v: Series, n: number): Series => runs(v, (x) => {
  const o = nulls(x.length); let s = 0;
  for (let i = 0; i < x.length; i++) { s += x[i] as number; if (i >= n) s -= x[i - n] as number; if (i >= n - 1) o[i] = s; }
  return o;
});
/** population standard deviation over n (Bollinger) */
export const stdev = (v: Series, n: number): Series => runs(v, (x) => {
  const o = nulls(x.length); const base = x[0] as number; let s = 0, q = 0;
  for (let i = 0; i < x.length; i++) {
    const xi = (x[i] as number) - base; s += xi; q += xi * xi;
    if (i >= n) { const xo = (x[i - n] as number) - base; s -= xo; q -= xo * xo; }
    if (i >= n - 1) { const m = s / n; o[i] = Math.sqrt(Math.max(0, q / n - m * m)); }
  }
  return o;
});
/** sample standard deviation (n-1), for statistics / historical volatility */
export const stdevS = (v: Series, n: number): Series => stdev(v, n).map((x) => (x == null || n < 2 ? null : x * Math.sqrt(n / (n - 1))));

// ---------------------------------------------------------------- windows: highest / lowest (monotonic deque)
function extreme(v: Series, n: number, max: boolean, wantIdx: boolean): Series {
  return runs(v, (x) => {
    const o = nulls(x.length), q: number[] = [];
    for (let i = 0; i < x.length; i++) {
      const xi = x[i] as number;
      while (q.length && (max ? (x[q[q.length - 1] as number] as number) <= xi : (x[q[q.length - 1] as number] as number) >= xi)) q.pop();
      q.push(i);
      if ((q[0] as number) <= i - n) q.shift();
      if (i >= n - 1) o[i] = wantIdx ? i - (q[0] as number) : (x[q[0] as number] as number);
    }
    return o;
  });
}
export const highest = (v: Series, n: number): Series => extreme(v, n, true, false);
export const lowest = (v: Series, n: number): Series => extreme(v, n, false, false);
/** bars since the highest / lowest value of the last n (ties: the newest) */
export const highestBars = (v: Series, n: number): Series => extreme(v, n, true, true);
export const lowestBars = (v: Series, n: number): Series => extreme(v, n, false, true);

// ---------------------------------------------------------------- misc
export const change = (v: Series, n = 1): Series => v.map((x, i) => (i < n || !ok(x) || !ok(v[i - n]) ? null : (x as number) - (v[i - n] as number)));
export const lag = (v: Series, n: number): Series => v.map((_, i) => (i - n >= 0 && i - n < v.length ? v[i - n] ?? null : null));
export const roc = (v: Series, n: number): Series => v.map((x, i) => (i < n || !ok(x) || !ok(v[i - n]) || v[i - n] === 0 ? null : (100 * ((x as number) - (v[i - n] as number))) / (v[i - n] as number)));
export const zip = (a: Series, b: Series, f: (x: number, y: number) => number | null): Series => a.map((x, i) => { const y = b[i]; return ok(x) && ok(y) ? f(x, y) : null; });
export const map = (a: Series, f: (x: number, i: number) => number | null): Series => a.map((x, i) => (ok(x) ? f(x, i) : null));
export const tr = (b: Bar[]): number[] => b.map((x, i) => (i === 0 ? x.high - x.low : Math.max(x.high - x.low, Math.abs(x.high - (b[i - 1] as Bar).close), Math.abs(x.low - (b[i - 1] as Bar).close))));
/** Wilder's ATR */
export const atr = (b: Bar[], n: number): Series => rma(tr(b), n);
/** mean absolute deviation from the SMA over n (CCI) */
export function meanDev(v: Series, n: number, m: Series): Series {
  return v.map((_, i) => { const mi = m[i]; if (!ok(mi)) return null; let s = 0; for (let j = i - n + 1; j <= i; j++) s += Math.abs((v[j] as number) - mi); return s / n; });
}
/** rolling least squares over n: value at the newest point, slope per bar, r² */
export function linreg(v: Series, n: number): { value: Series; slope: Series; r2: Series; intercept: Series } {
  const value = nulls(v.length), slope = nulls(v.length), r2 = nulls(v.length), intercept = nulls(v.length);
  if (n < 2) return { value, slope, r2, intercept };
  const sx = (n * (n - 1)) / 2, sxx = ((n - 1) * n * (2 * n - 1)) / 6, dx = n * sxx - sx * sx;
  let i = 0;
  while (i < v.length) {
    if (!ok(v[i])) { i++; continue; }
    const base = v[i] as number; let sy = 0, sxy = 0, syy = 0, k = 0;
    for (; i < v.length && ok(v[i]); i++, k++) {
      const y = (v[i] as number) - base;
      if (k < n) { sxy += k * y; sy += y; syy += y * y; }
      else { const y0 = (v[i - n] as number) - base; sxy = sxy - (sy - y0) + (n - 1) * y; sy += y - y0; syy += y * y - y0 * y0; }
      if (k >= n - 1) {
        const b = (n * sxy - sx * sy) / dx, a = (sy - b * sx) / n, dy = n * syy - sy * sy;
        value[i] = base + a + b * (n - 1); slope[i] = b; intercept[i] = base + a;
        r2[i] = dy <= 1e-18 * Math.max(1, Math.abs(syy)) ? null : Math.max(0, Math.min(1, ((n * sxy - sx * sy) ** 2) / (dx * dy)));
      }
    }
  }
  return { value, slope, r2, intercept };
}
/** first index ≥ i whose value is set */
export const firstOk = (v: Series): number => { for (let i = 0; i < v.length; i++) if (ok(v[i])) return i; return v.length; };

// ---------------------------------------------------------------- params
export const num = (p: Params, k: string, d: number): number => { const v = p[k]; const x = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN; return Number.isFinite(x) ? x : d; };
export const int = (p: Params, k: string, d: number, min = 1): number => Math.max(min, Math.round(num(p, k, d)));
export const str = (p: Params, k: string, d: string): string => (typeof p[k] === 'string' ? (p[k] as string) : d);
export const bool = (p: Params, k: string, d: boolean): boolean => (typeof p[k] === 'boolean' ? (p[k] as boolean) : d);

// ---------------------------------------------------------------- input builders
export const I = {
  len: (d: number, key = 'period', label = 'Length', min = 1, max = 2000): InputDef => ({ key, label, type: 'int', default: d, min, max, step: 1 }),
  float: (key: string, label: string, d: number, min?: number, max?: number, step = 0.1): InputDef => ({ key, label, type: 'float', default: d, min, max, step }),
  source: (d: Source = 'close'): InputDef => ({ key: 'source', label: 'Source', type: 'source', default: d, options: SOURCES }),
  select: (key: string, label: string, d: string, options: { value: string; label: string }[]): InputDef => ({ key, label, type: 'select', default: d, options }),
  bool: (key: string, label: string, d: boolean): InputDef => ({ key, label, type: 'bool', default: d }),
};

// ---------------------------------------------------------------- time helpers (sessions, days, weeks)
/** start (bar time) of the UTC-offset day / week (Monday) / month that contains time t. `off` = display offset. */
export function periodKey(t: number, period: string, off = 0, dayStartHour = 0): number {
  const u = t - off - dayStartHour * 3600;   // UTC seconds, shifted to the day start
  const day = Math.floor(u / 86400);
  if (period === 'week') return Math.floor((day + 3) / 7);   // 1970-01-01 was a Thursday → weeks start Monday
  if (period === 'month') { const d = new Date(day * 86400000); return d.getUTCFullYear() * 12 + d.getUTCMonth(); }
  return day;
}
