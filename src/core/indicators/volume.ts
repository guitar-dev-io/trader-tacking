// Volume indicators. MT5 sends TICK volume (number of price changes per bar), not traded volume: the UI labels
// these as tick volume when the source is MT5. A bar without volume counts as 0.
import type { Bar, IndicatorDef, Profile, Series } from './types';
import { line } from './ma';
import { I, change, ema, int, nulls, num, ok, periodKey, sma, src, str, sum, vol, zip } from './util';

const UP = '#26a69a', DOWN = '#ef5350';
const cum = (v: Series): Series => { let s = 0; return v.map((x) => (ok(x) ? (s += x) : s)); };
export const hasVolume = (b: Bar[]): boolean => b.some((x) => ok(x.volume) && (x.volume as number) > 0);
/** money-flow multiplier ((C−L) − (H−C)) / (H−L) */
const mfm = (x: Bar) => (x.high > x.low ? (x.close - x.low - (x.high - x.close)) / (x.high - x.low) : 0);
const adLine = (b: Bar[]): Series => { const v = vol(b); return cum(b.map((x, i) => mfm(x) * (v[i] as number))); };

/** VWAP (and ±k·σ bands) that restarts at each period; `from` = first bar (anchored VWAP) */
function vwap(b: Bar[], s: number[], key: (i: number) => number, from = 0): { v: Series; sd: Series } {
  const v = nulls(b.length), sd = nulls(b.length), vo = vol(b);
  let k = NaN, base = 0, sv = 0, spv = 0, spv2 = 0;
  for (let i = from; i < b.length; i++) {
    const kk = key(i);
    if (kk !== k) { k = kk; base = s[i] as number; sv = 0; spv = 0; spv2 = 0; }
    const w = vo[i] as number, x = (s[i] as number) - base;
    sv += w; spv += w * x; spv2 += w * x * x;
    if (sv > 0) { const m = spv / sv; v[i] = base + m; sd[i] = Math.sqrt(Math.max(0, spv2 / sv - m * m)); }
  }
  return { v, sd };
}
/** volume at price over bars [from, to]: each bar's volume is spread over the rows its range covers */
export function volumeProfile(b: Bar[], from: number, to: number, rows: number, vaPct: number): Profile | null {
  from = Math.max(0, from); to = Math.min(b.length - 1, to);
  if (to < from || rows < 1) return null;
  let hi = -Infinity, lo = Infinity;
  for (let i = from; i <= to; i++) { hi = Math.max(hi, b[i]!.high); lo = Math.min(lo, b[i]!.low); }
  if (!(hi > lo)) return null;
  const step = (hi - lo) / rows, R = Array.from({ length: rows }, (_, k) => ({ lo: lo + k * step, hi: lo + (k + 1) * step, vol: 0, up: 0 })), vo = vol(b);
  for (let i = from; i <= to; i++) {
    const x = b[i]!, w = vo[i] as number; if (!(w > 0)) continue;
    const a = Math.min(rows - 1, Math.floor((x.low - lo) / step)), c = Math.min(rows - 1, Math.floor((x.high - lo) / step)), span = x.high - x.low;
    for (let k = a; k <= c; k++) {
      const r = R[k]!, part = span > 0 ? (Math.min(x.high, r.hi) - Math.max(x.low, r.lo)) / span : 1 / (c - a + 1);
      r.vol += w * part; if (x.close >= x.open) r.up += w * part;
    }
  }
  const total = R.reduce((s, r) => s + r.vol, 0); if (!(total > 0)) return null;
  let poc = 0; R.forEach((r, k) => { if (r.vol > R[poc]!.vol) poc = k; });
  let a = poc, c = poc, inVa = R[poc]!.vol;
  while (inVa < (total * vaPct) / 100 && (a > 0 || c < rows - 1)) {
    const dn = a > 0 ? R[a - 1]!.vol : -1, upv = c < rows - 1 ? R[c + 1]!.vol : -1;
    if (upv >= dn) { c++; inVa += upv; } else { a--; inVa += dn; }
  }
  return { from, to, rows: R, poc: (R[poc]!.lo + R[poc]!.hi) / 2, vah: R[c]!.hi, val: R[a]!.lo };
}
/** 'session' (day) / 'week' / 'month' key of bar i (UTC + day-start hour) */
const periodOf = (b: Bar[], period: string, off: number, dayStart: number) => (i: number) => periodKey(b[i]!.time, period === 'session' ? 'day' : period, off, dayStart);
const ANCHORS = [{ value: 'session', label: 'Session (day)' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }];
/** time input → bar time: unix seconds, or an ISO date/time (UTC unless it has an offset) */
export function timeOf(v: unknown, off: number): number | null {
  if (typeof v === 'number' && v > 0) return v + off;
  if (typeof v !== 'string' || !v.trim()) return null;
  const s = v.trim(), t = /^\d+$/.test(s) ? +s * 1000 : Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) || !/T|\d:\d/.test(s) ? s : s + 'Z');
  return Number.isFinite(t) ? Math.floor(t / 1000) + off : null;
}

export const VOLUME: IndicatorDef[] = [
  {
    id: 'volume', name: 'Volume', nameTh: 'วอลุ่ม', tags: ['tick volume', 'vol'], category: 'volume', placement: 'pane', format: 'volume', volume: true,
    desc: 'ปริมาณต่อแท่ง (ใน MT5 คือ tick volume = จำนวนครั้งที่ราคาเปลี่ยน) พร้อมเส้นค่าเฉลี่ย',
    inputs: [I.len(20, 'period', 'MA length')], outputs: [{ key: 'v', label: 'Volume', kind: 'histogram', color: UP + 'aa', color2: DOWN + 'aa' }, line('ma', 'MA', '#ff9800', { width: 1 })],
    calc: (b, p) => { const v = vol(b); return { values: { v, ma: sma(v, int(p, 'period', 20)) }, colors: { v: b.map((x) => (x.close >= x.open ? UP + 'aa' : DOWN + 'aa')) } }; },
  },
  {
    id: 'obv', name: 'On Balance Volume', nameTh: 'วอลุ่มสะสม (OBV)', tags: ['obv'], category: 'volume', placement: 'pane', format: 'volume', volume: true,
    desc: 'บวกวอลุ่มเมื่อปิดสูงขึ้น ลบเมื่อปิดต่ำลง สะสมไปเรื่อย ๆ',
    inputs: [], outputs: [line('v', 'OBV', '#2962ff')],
    calc: (b) => { const v = vol(b); return { values: { v: cum(b.map((x, i) => (i === 0 ? 0 : x.close > b[i - 1]!.close ? (v[i] as number) : x.close < b[i - 1]!.close ? -(v[i] as number) : 0))) } }; },
  },
  {
    id: 'ad', name: 'Accumulation/Distribution', nameTh: 'การสะสม/กระจาย (A/D)', tags: ['a/d', 'adl', 'chaikin'], category: 'volume', placement: 'pane', format: 'volume', volume: true,
    desc: 'สะสมวอลุ่มตามตำแหน่งราคาปิดในแท่ง ปิดใกล้สูงสุด = สะสม ปิดใกล้ต่ำสุด = กระจาย',
    inputs: [], outputs: [line('v', 'A/D', '#26a69a')],
    calc: (b) => ({ values: { v: adLine(b) } }),
  },
  {
    id: 'chaikinosc', name: 'Chaikin Oscillator', nameTh: 'ออสซิลเลเตอร์ไชคิน', tags: ['chaikin'], category: 'volume', placement: 'pane', format: 'volume', volume: true, levels: [0],
    desc: 'EMA เร็วลบ EMA ช้าของเส้น A/D ดูโมเมนตัมของการสะสม',
    inputs: [I.len(3, 'fast', 'Fast'), I.len(10, 'slow', 'Slow')], outputs: [line('v', 'Chaikin Osc', '#ef6c00')],
    calc: (b, p) => { const a = adLine(b); return { values: { v: zip(ema(a, int(p, 'fast', 3)), ema(a, int(p, 'slow', 10)), (x, y) => x - y) } }; },
  },
  {
    id: 'cmf', name: 'Chaikin Money Flow', nameTh: 'กระแสเงินของไชคิน', tags: ['cmf'], category: 'volume', placement: 'pane', format: 3, volume: true, levels: [0],
    desc: 'ผลรวมวอลุ่มถ่วงด้วยตำแหน่งราคาปิดในแท่ง หารวอลุ่มรวม N แท่ง (−1 ถึง 1)',
    inputs: [I.len(20)], outputs: [line('v', 'CMF', '#26a69a')],
    calc: (b, p) => { const n = int(p, 'period', 20), v = vol(b); return { values: { v: zip(sum(b.map((x, i) => mfm(x) * (v[i] as number)), n), sum(v, n), (a, c) => (c > 0 ? a / c : 0)) } }; },
  },
  {
    id: 'mfi', name: 'Money Flow Index', nameTh: 'ดัชนีกระแสเงิน', tags: ['mfi'], category: 'volume', placement: 'pane', format: 2, volume: true, levels: [80, 20],
    desc: 'คล้าย RSI แต่ถ่วงด้วยวอลุ่ม เทียบกระแสเงินขาขึ้นกับขาลง (0–100)',
    inputs: [I.len(14)], outputs: [line('v', 'MFI', '#7e57c2')],
    calc: (b, p) => {
      const n = int(p, 'period', 14), tp = src(b, 'hlc3'), v = vol(b), pos = nulls(b.length), neg = nulls(b.length);
      for (let i = 1; i < b.length; i++) { const f = (tp[i] as number) * (v[i] as number); pos[i] = (tp[i] as number) > (tp[i - 1] as number) ? f : 0; neg[i] = (tp[i] as number) < (tp[i - 1] as number) ? f : 0; }
      return { values: { v: zip(sum(pos, n), sum(neg, n), (a, c) => (c === 0 ? (a === 0 ? 50 : 100) : 100 - 100 / (1 + a / c))) } };
    },
  },
  {
    id: 'vwap', name: 'VWAP', nameTh: 'ราคาเฉลี่ยถ่วงวอลุ่ม', tags: ['volume weighted average price', 'vwap bands'], category: 'volume', placement: 'overlay', format: 'price', volume: true,
    desc: 'ราคาเฉลี่ยถ่วงด้วยวอลุ่มตั้งแต่ต้นวัน/สัปดาห์/เดือน พร้อมแบนด์ ±ส่วนเบี่ยงเบน (เปิดได้ในตั้งค่า)',
    inputs: [I.select('anchor', 'Anchor', 'session', ANCHORS), I.source('hlc3'), I.float('b1', 'Band 1 ×σ', 1, 0, 10, 0.5), I.float('b2', 'Band 2 ×σ', 2, 0, 10, 0.5), { key: 'dayStart', label: 'Day starts at (UTC hour)', type: 'int', default: 0, min: 0, max: 23 }],
    outputs: [line('v', 'VWAP', '#ff9800'), line('u1', 'Upper 1', '#ffb74d', { width: 1, hidden: true }), line('l1', 'Lower 1', '#ffb74d', { width: 1, hidden: true }), line('u2', 'Upper 2', '#ffcc80', { width: 1, hidden: true, style: 'dashed' }), line('l2', 'Lower 2', '#ffcc80', { width: 1, hidden: true, style: 'dashed' })],
    calc: (b, p, ctx) => {
      const r = vwap(b, src(b, str(p, 'source', 'hlc3')), periodOf(b, str(p, 'anchor', 'session'), ctx.tzOffset || 0, int(p, 'dayStart', 0, 0)));
      const k1 = num(p, 'b1', 1), k2 = num(p, 'b2', 2), band = (k: number) => zip(r.v, r.sd, (a, s) => a + k * s);
      return { values: { v: r.v, u1: band(k1), l1: band(-k1), u2: band(k2), l2: band(-k2) } };
    },
  },
  {
    id: 'avwap', name: 'Anchored VWAP', nameTh: 'VWAP เริ่มจากจุดที่เลือก', tags: ['anchored', 'avwap'], category: 'volume', placement: 'overlay', format: 'price', volume: true,
    desc: 'VWAP ที่เริ่มนับจากวัน-เวลาที่เลือก (เช่น จุดต่ำสุดสำคัญ) ไม่รีเซ็ตทุกวัน',
    inputs: [{ key: 'anchor', label: 'Start (date/time, UTC)', type: 'time', default: '' }, I.source('hlc3')], outputs: [line('v', 'AVWAP', '#e040fb')],
    calc: (b, p, ctx) => {
      const t = timeOf(p.anchor, ctx.tzOffset || 0); let from = 0;
      if (t != null) { from = b.findIndex((x) => x.time >= t); if (from < 0) return { values: { v: nulls(b.length) } }; }
      return { values: { v: vwap(b, src(b, str(p, 'source', 'hlc3')), () => 0, from).v } };
    },
  },
  {
    id: 'vprofile', name: 'Volume Profile (visible range)', nameTh: 'โปรไฟล์วอลุ่ม (ช่วงที่มองเห็น)', tags: ['vpvr', 'poc', 'value area'], category: 'volume', placement: 'overlay', format: 'price', volume: true, repaints: true,
    desc: 'วอลุ่มสะสมในแต่ละระดับราคาของแท่งที่มองเห็นบนจอ พร้อม POC และ Value Area (คำนวณใหม่เมื่อเลื่อนกราฟ)',
    inputs: [I.len(24, 'rows', 'Rows', 4, 200), I.float('va', 'Value area %', 70, 10, 100, 1), I.len(150, 'bars', 'Bars when no range', 10, 5000)],
    outputs: [line('poc', 'POC', '#ff5252', { width: 1 }), line('vah', 'VA high', '#42a5f5', { width: 1, style: 'dashed' }), line('val', 'VA low', '#42a5f5', { width: 1, style: 'dashed' })],
    calc: (b, p, ctx) => {
      const r = ctx.range || [b.length - int(p, 'bars', 150), b.length - 1];
      const pr = volumeProfile(b, r[0], r[1], int(p, 'rows', 24, 4), num(p, 'va', 70)), poc = nulls(b.length), vah = nulls(b.length), val = nulls(b.length);
      if (pr) for (let i = pr.from; i <= pr.to; i++) { poc[i] = pr.poc; vah[i] = pr.vah; val[i] = pr.val; }
      return { values: { poc, vah, val }, profile: pr || undefined };
    },
  },
  {
    id: 'force', name: 'Force Index', nameTh: 'ดัชนีแรง', tags: ['elder force'], category: 'volume', placement: 'pane', format: 'volume', volume: true, levels: [0],
    desc: 'การเปลี่ยนของราคาปิด × วอลุ่ม แล้วทำ EMA (แรงผลักของราคาตามวอลุ่ม)',
    inputs: [I.len(13)], outputs: [line('v', 'Force', '#ef5350')],
    calc: (b, p) => { const v = vol(b); return { values: { v: ema(change(src(b)).map((d, i) => (ok(d) ? d * (v[i] as number) : null)), int(p, 'period', 13)) } }; },
  },
  {
    id: 'eom', name: 'Ease of Movement', nameTh: 'ความง่ายในการเคลื่อนที่', tags: ['eom', 'emv'], category: 'volume', placement: 'pane', format: 4, volume: true, levels: [0],
    desc: 'ราคากลางขยับได้ไกลแค่ไหนต่อวอลุ่ม ค่าบวกสูง = ขึ้นง่ายด้วยวอลุ่มน้อย',
    inputs: [I.len(14), I.float('div', 'Divisor', 10000, 1, 1e9, 1000)], outputs: [line('v', 'EOM', '#26a69a')],
    calc: (b, p) => {
      const d = num(p, 'div', 10000), v = vol(b), e = nulls(b.length);
      for (let i = 1; i < b.length; i++) { const x = b[i]!, y = b[i - 1]!, w = v[i] as number; e[i] = w > 0 && x.high > x.low ? ((x.high + x.low) / 2 - (y.high + y.low) / 2) / (w / d / (x.high - x.low)) : 0; }
      return { values: { v: sma(e, int(p, 'period', 14)) } };
    },
  },
  {
    id: 'pvt', name: 'Price Volume Trend', nameTh: 'แนวโน้มราคา-วอลุ่ม', tags: ['pvt'], category: 'volume', placement: 'pane', format: 'volume', volume: true,
    desc: 'สะสมวอลุ่ม × % การเปลี่ยนของราคาปิด (คล้าย OBV แต่ละเอียดกว่า)',
    inputs: [], outputs: [line('v', 'PVT', '#5c6bc0')],
    calc: (b) => { const v = vol(b); return { values: { v: cum(b.map((x, i) => (i && b[i - 1]!.close ? ((x.close - b[i - 1]!.close) / b[i - 1]!.close) * (v[i] as number) : 0))) } }; },
  },
  ...(['nvi', 'pvi'] as const).map((id): IndicatorDef => ({
    id, name: id === 'nvi' ? 'Negative Volume Index' : 'Positive Volume Index', nameTh: id === 'nvi' ? 'ดัชนีวอลุ่มลบ' : 'ดัชนีวอลุ่มบวก', tags: [id], category: 'volume', placement: 'pane', format: 2, volume: true,
    desc: id === 'nvi' ? 'ขยับตาม % ราคาเฉพาะแท่งที่วอลุ่มลดลง (เริ่ม 1000) พร้อม EMA สัญญาณ' : 'ขยับตาม % ราคาเฉพาะแท่งที่วอลุ่มเพิ่มขึ้น (เริ่ม 1000) พร้อม EMA สัญญาณ',
    inputs: [I.len(255, 'signal', 'Signal EMA')], outputs: [line('v', id.toUpperCase(), '#26a69a'), line('sig', 'Signal', '#ff9800', { width: 1 })],
    calc: (b, p) => {
      const v = vol(b), o: Series = []; let x = 1000;
      for (let i = 0; i < b.length; i++) {
        if (i && (id === 'nvi' ? (v[i] as number) < (v[i - 1] as number) : (v[i] as number) > (v[i - 1] as number)) && b[i - 1]!.close) x *= 1 + (b[i]!.close - b[i - 1]!.close) / b[i - 1]!.close;
        o.push(x);
      }
      return { values: { v: o, sig: ema(o, int(p, 'signal', 255)) } };
    },
  })),
  {
    id: 'klinger', name: 'Klinger Oscillator', nameTh: 'ออสซิลเลเตอร์คลิงเกอร์', tags: ['kvo', 'klinger volume'], category: 'volume', placement: 'pane', format: 'volume', volume: true, levels: [0],
    desc: 'ส่วนต่าง EMA สองเส้นของ "volume force" ที่คำนึงทิศทางและช่วงราคา',
    inputs: [I.len(34, 'fast', 'Fast'), I.len(55, 'slow', 'Slow'), I.len(13, 'signal', 'Signal')], outputs: [line('v', 'KVO', '#26a69a'), line('sig', 'Signal', DOWN, { width: 1 })],
    calc: (b, p) => {
      const v = vol(b), tp = src(b, 'hlc3'), vf = nulls(b.length); let trend = 0, cm = 0;
      for (let i = 1; i < b.length; i++) {
        const t = (tp[i] as number) > (tp[i - 1] as number) ? 1 : -1, dm = b[i]!.high - b[i]!.low, pdm = b[i - 1]!.high - b[i - 1]!.low;
        cm = i > 1 && t === trend ? cm + dm : pdm + dm; trend = t;
        vf[i] = cm > 0 ? (v[i] as number) * Math.abs(2 * (dm / cm) - 1) * t * 100 : 0;
      }
      const k = zip(ema(vf, int(p, 'fast', 34)), ema(vf, int(p, 'slow', 55)), (a, c) => a - c);
      return { values: { v: k, sig: ema(k, int(p, 'signal', 13)) } };
    },
  },
  {
    id: 'volosc', name: 'Volume Oscillator', nameTh: 'ออสซิลเลเตอร์วอลุ่ม', tags: ['pvo'], category: 'volume', placement: 'pane', format: 2, volume: true, levels: [0],
    desc: 'EMA วอลุ่มเร็วเทียบ EMA วอลุ่มช้า (%) วอลุ่มกำลังเพิ่มหรือลด',
    inputs: [I.len(5, 'fast', 'Fast'), I.len(10, 'slow', 'Slow')], outputs: [line('v', 'Vol Osc %', '#42a5f5')],
    calc: (b, p) => { const v = vol(b); return { values: { v: zip(ema(v, int(p, 'fast', 5)), ema(v, int(p, 'slow', 10)), (a, c) => (c > 0 ? (100 * (a - c)) / c : null)) } }; },
  },
];
