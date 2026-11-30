// Price levels: pivot points, previous period high/low, session high/low, Heikin Ashi, average daily range.
// Each level uses only COMPLETED periods (or the running part of the current one), so nothing looks ahead.
import type { Bar, IndicatorDef, Series } from './types';
import { line } from './ma';
import { I, int, nulls, periodKey, str } from './util';

const UP = '#26a69a', DOWN = '#ef5350';
interface Agg { o: number; h: number; l: number; c: number }
const PERIODS = [{ value: 'auto', label: 'Auto' }, { value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }];
const DAY_START = { key: 'dayStart', label: 'Day starts at (UTC hour)', type: 'int' as const, default: 0, min: 0, max: 23 };
export const autoPeriod = (tfSec = 3600): string => (tfSec <= 3600 ? 'day' : tfSec < 86400 ? 'week' : 'month');

/** for each bar: the previous completed period's OHLC and the current period's open */
export function periodWalk(b: Bar[], period: string, off: number, dayStart: number): { prev: (Agg | null)[]; curOpen: number[]; newPeriod: boolean[]; cur: Agg[] } {
  const prev: (Agg | null)[] = [], curOpen: number[] = [], newPeriod: boolean[] = [], cur: Agg[] = [];
  let k = NaN, a: Agg | null = null, last: Agg | null = null;
  for (const x of b) {
    const kk = periodKey(x.time, period, off, dayStart), isNew = kk !== k;
    if (isNew) { if (a) last = a; a = { o: x.open, h: x.high, l: x.low, c: x.close }; k = kk; }
    else if (a) { a.h = Math.max(a.h, x.high); a.l = Math.min(a.l, x.low); a.c = x.close; }
    prev.push(last); curOpen.push((a as Agg).o); newPeriod.push(isNew); cur.push({ ...(a as Agg) });
  }
  return { prev, curOpen, newPeriod, cur };
}
export type PivotKind = 'classic' | 'fibonacci' | 'camarilla' | 'woodie' | 'demark';
/** pivot levels from the previous period (H, L, C, O) and the current period's open (Woodie) */
export function pivotLevels(kind: PivotKind, H: number, L: number, C: number, O: number, curO: number): Record<string, number> {
  const R = H - L;
  switch (kind) {
    case 'fibonacci': { const P = (H + L + C) / 3; return { p: P, r1: P + 0.382 * R, s1: P - 0.382 * R, r2: P + 0.618 * R, s2: P - 0.618 * R, r3: P + R, s3: P - R }; }
    case 'camarilla': { const P = (H + L + C) / 3, k = 1.1 * R; return { p: P, r1: C + k / 12, s1: C - k / 12, r2: C + k / 6, s2: C - k / 6, r3: C + k / 4, s3: C - k / 4, r4: C + k / 2, s4: C - k / 2 }; }
    case 'woodie': { const P = (H + L + 2 * curO) / 4; return { p: P, r1: 2 * P - L, s1: 2 * P - H, r2: P + R, s2: P - R, r3: H + 2 * (P - L), s3: L - 2 * (H - P) }; }
    case 'demark': { const X = C < O ? H + 2 * L + C : C > O ? 2 * H + L + C : H + L + 2 * C; return { p: X / 4, r1: X / 2 - L, s1: X / 2 - H }; }
    default: { const P = (H + L + C) / 3; return { p: P, r1: 2 * P - L, s1: 2 * P - H, r2: P + R, s2: P - R, r3: H + 2 * (P - L), s3: L - 2 * (H - P) }; }
  }
}
const PIV_KEYS = ['p', 'r1', 's1', 'r2', 's2', 'r3', 's3', 'r4', 's4'];
const SESSIONS: Record<string, [number, number]> = { asia: [0, 9], london: [7, 16], newyork: [13, 22] };

export function heikinAshi(b: Bar[]): { o: number[]; h: number[]; l: number[]; c: number[] } {
  const o: number[] = [], h: number[] = [], l: number[] = [], c: number[] = [];
  for (let i = 0; i < b.length; i++) {
    const x = b[i]!, cl = (x.open + x.high + x.low + x.close) / 4, op = i === 0 ? (x.open + x.close) / 2 : ((o[i - 1] as number) + (c[i - 1] as number)) / 2;
    o.push(op); c.push(cl); h.push(Math.max(x.high, op, cl)); l.push(Math.min(x.low, op, cl));
  }
  return { o, h, l, c };
}

export const LEVELS: IndicatorDef[] = [
  {
    id: 'pivots', name: 'Pivot Points', nameTh: 'จุดพิวอต', tags: ['pivot', 'classic', 'fibonacci', 'camarilla', 'woodie', 'demark', 'floor'], category: 'levels', placement: 'overlay', format: 'price',
    desc: 'ระดับ P, R1–R3, S1–S3 จากสูง/ต่ำ/ปิดของวัน (สัปดาห์/เดือน) ก่อนหน้า หลายสูตรให้เลือก',
    inputs: [I.select('kind', 'Type', 'classic', [{ value: 'classic', label: 'Classic' }, { value: 'fibonacci', label: 'Fibonacci' }, { value: 'camarilla', label: 'Camarilla' }, { value: 'woodie', label: 'Woodie' }, { value: 'demark', label: 'DeMark' }]),
      I.select('period', 'Period', 'auto', PERIODS), DAY_START],
    outputs: [{ key: 'p', label: 'P', kind: 'step', color: '#ff9800', width: 1 },
      ...[1, 2, 3, 4].flatMap((k) => [{ key: 'r' + k, label: 'R' + k, kind: 'step' as const, color: DOWN, width: 1, hidden: k === 4 }, { key: 's' + k, label: 'S' + k, kind: 'step' as const, color: UP, width: 1, hidden: k === 4 }])],
    calc: (b, p, ctx) => {
      const per = str(p, 'period', 'auto') === 'auto' ? autoPeriod(ctx.tfSec) : str(p, 'period', 'day'), kind = str(p, 'kind', 'classic') as PivotKind;
      const w = periodWalk(b, per, ctx.tzOffset || 0, int(p, 'dayStart', 0, 0)), out: Record<string, Series> = {};
      PIV_KEYS.forEach((k) => { out[k] = nulls(b.length); });
      w.prev.forEach((a, i) => { if (!a) return; const L = pivotLevels(kind, a.h, a.l, a.c, a.o, w.curOpen[i] as number); for (const k of PIV_KEYS) if (L[k] != null) (out[k] as Series)[i] = L[k] as number; });
      return { values: out };
    },
  },
  {
    id: 'prevhl', name: 'Previous High/Low', nameTh: 'สูง/ต่ำของวัน-สัปดาห์ก่อน', tags: ['pdh', 'pdl', 'pwh', 'pwl', 'previous day'], category: 'levels', placement: 'overlay', format: 'price',
    desc: 'เส้นจุดสูงสุด ต่ำสุด (และราคาปิด) ของวัน/สัปดาห์/เดือนที่ปิดไปแล้วล่าสุด',
    inputs: [I.select('period', 'Period', 'day', PERIODS.slice(1)), DAY_START],
    outputs: [{ key: 'h', label: 'Prev high', kind: 'step', color: DOWN, width: 1 }, { key: 'l', label: 'Prev low', kind: 'step', color: UP, width: 1 }, { key: 'c', label: 'Prev close', kind: 'step', color: '#9e9e9e', width: 1, hidden: true, style: 'dashed' }],
    calc: (b, p, ctx) => { const w = periodWalk(b, str(p, 'period', 'day'), ctx.tzOffset || 0, int(p, 'dayStart', 0, 0)); return { values: { h: w.prev.map((a) => (a ? a.h : null)), l: w.prev.map((a) => (a ? a.l : null)), c: w.prev.map((a) => (a ? a.c : null)) } }; },
  },
  {
    id: 'sessionhl', name: 'Session High/Low', nameTh: 'สูง/ต่ำของช่วงตลาด', tags: ['asia', 'london', 'new york', 'session range'], category: 'levels', placement: 'overlay', format: 'price',
    desc: 'จุดสูงสุด/ต่ำสุดของช่วงตลาดเอเชีย ลอนดอน หรือนิวยอร์ก (เวลา UTC) ค้างเส้นไว้จนถึงรอบถัดไป',
    inputs: [I.select('session', 'Session', 'asia', [{ value: 'asia', label: 'Asia 00–09 UTC' }, { value: 'london', label: 'London 07–16 UTC' }, { value: 'newyork', label: 'New York 13–22 UTC' }, { value: 'custom', label: 'Custom' }]),
      { key: 'start', label: 'Custom start (UTC hour)', type: 'int', default: 0, min: 0, max: 23 }, { key: 'end', label: 'Custom end (UTC hour)', type: 'int', default: 9, min: 0, max: 24 }],
    outputs: [{ key: 'h', label: 'Session high', kind: 'step', color: '#ffa726', width: 1, gaps: true }, { key: 'l', label: 'Session low', kind: 'step', color: '#29b6f6', width: 1, gaps: true }],
    calc: (b, p, ctx) => {
      const s = str(p, 'session', 'asia'), [st, en] = s === 'custom' ? [int(p, 'start', 0, 0), int(p, 'end', 9, 0)] : (SESSIONS[s] || [0, 9]), off = ctx.tzOffset || 0;
      const h = nulls(b.length), l = nulls(b.length); let hi: number | null = null, lo: number | null = null, inS = false, day = NaN;
      for (let i = 0; i < b.length; i++) {
        const u = b[i]!.time - off, hr = (((u % 86400) + 86400) % 86400) / 3600, d = Math.floor(u / 86400);
        const now = st < en ? hr >= st && hr < en : hr >= st || hr < en;
        if (now && (!inS || (st < en && d !== day))) { hi = b[i]!.high; lo = b[i]!.low; day = d; }
        else if (now) { hi = Math.max(hi as number, b[i]!.high); lo = Math.min(lo as number, b[i]!.low); }
        inS = now; h[i] = hi; l[i] = lo;
      }
      return { values: { h, l } };
    },
  },
  {
    id: 'ha', name: 'Heikin Ashi', nameTh: 'ไฮเก้นอาชิ', tags: ['heiken ashi', 'ha'], category: 'levels', placement: 'overlay', format: 'price',
    desc: 'แท่งเทียนเฉลี่ยที่กรองความแกว่ง สีแท่งต่อเนื่องเมื่อมีแนวโน้ม (เปลี่ยนชนิดกราฟเป็น Heikin Ashi ได้ด้วย)',
    inputs: [], outputs: [{ key: 'ha', label: 'Heikin Ashi', kind: 'candles', color: UP + '99', color2: DOWN + '99' }],
    calc: (b) => { const r = heikinAshi(b); return { values: { ha_o: r.o, ha_h: r.h, ha_l: r.l, ha_c: r.c } }; },
  },
  {
    id: 'adr', name: 'Average Daily Range', nameTh: 'ช่วงราคาเฉลี่ยต่อวัน', tags: ['adr', 'daily range'], category: 'levels', placement: 'overlay', format: 'price',
    desc: 'ค่าเฉลี่ยช่วงสูง-ต่ำของ N วันที่ปิดแล้ว และเส้นเป้าของวันนี้: ต่ำสุดวันนี้ + ADR / สูงสุดวันนี้ − ADR',
    inputs: [I.len(14, 'period', 'Days'), DAY_START],
    outputs: [{ key: 'hi', label: 'Low + ADR', kind: 'step', color: DOWN, width: 1, style: 'dashed' }, { key: 'lo', label: 'High − ADR', kind: 'step', color: UP, width: 1, style: 'dashed' }, { key: 'adr', label: 'ADR', kind: 'value', color: '#9e9e9e' }],
    calc: (b, p, ctx) => {
      const n = int(p, 'period', 14), w = periodWalk(b, 'day', ctx.tzOffset || 0, int(p, 'dayStart', 0, 0)), adr = nulls(b.length), hi = nulls(b.length), lo = nulls(b.length), ranges: number[] = [];
      let s = 0;
      for (let i = 0; i < b.length; i++) {
        if (w.newPeriod[i] && w.prev[i]) { const a = w.prev[i] as Agg; ranges.push(a.h - a.l); s += a.h - a.l; if (ranges.length > n) s -= ranges.shift() as number; }
        if (ranges.length >= n) { const v = s / n, c = w.cur[i] as Agg; adr[i] = v; hi[i] = c.l + v; lo[i] = c.h - v; }
      }
      return { values: { adr, hi, lo } };
    },
  },
];
