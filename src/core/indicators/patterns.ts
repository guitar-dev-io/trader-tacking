// Candlestick pattern markers and TD Sequential counts — the same detectors the price-action analysis uses
// (src/core/analysis.ts), so the chart markers and the analysis always agree.
import type { Bar, IndicatorDef, Marker, Params } from './types';
import { PAT, _patterns, _td, type PatternKey } from '../analysis';
import { atr, bool, I as IN, int, num, ok } from './util';

const UP = '#26a69a', DOWN = '#ef5350', GREY = '#787b86';


// ---------------------------------------------------------------- extra candlestick patterns (marker-only)
// A separate detector from the analysis one (src/core/analysis.ts): it only draws labels and never feeds the
// analysis signals or scores. Written from the public textbook definitions. Every rule looks at bar i and the
// bars before it only (no look-ahead); the marker goes on the last bar of the pattern.
// Terms (per bar): body = |close-open|, range = high-low, upper/lower = shadow above/below the body.
//  - doji:   body <= 10% of range (range > 0)
//  - long:   body >= 0.8 * ATR(14)  (marubozu needs this too)
//  - trend:  "downtrend before" = close of the bar just before the pattern is lower than the close `trend` bars
//            earlier (default 5); "uptrend before" the opposite. Reversal patterns need it; the others do not.
//  - gaps:   forex/CFD bars often open at the previous close, so "opens below the prior close" is accepted
//            wherever the textbook says "gaps down".
interface Hit { dir: 1 | -1 | 0; name: string; short: string }
interface Ctx { b: Bar[]; a: (number | null)[]; trend: number; tol: number }
const DOJI = 0.1, LONG = 0.8;
const body = (x: Bar) => Math.abs(x.close - x.open), rng = (x: Bar) => x.high - x.low;
const top = (x: Bar) => Math.max(x.open, x.close), bot = (x: Bar) => Math.min(x.open, x.close);
const upper = (x: Bar) => x.high - top(x), lower = (x: Bar) => bot(x) - x.low;
const bull = (x: Bar) => x.close > x.open, bear = (x: Bar) => x.close < x.open;
const isDoji = (x: Bar) => rng(x) > 0 && body(x) <= DOJI * rng(x);
const isLong = (x: Bar, a: number) => body(x) >= LONG * a;
/** pattern starts at bar j; true when the trend before it (bars up to j-1) points `down` (or up) */
const trendBefore = (c: Ctx, j: number, down: boolean) => {
  const k = j - 1 - c.trend; if (k < 0) return false;
  return down ? c.b[j - 1].close < c.b[k].close : c.b[j - 1].close > c.b[k].close;
};
const hit = (dir: 1 | -1 | 0, name: string, short: string): Hit => ({ dir, name, short });
type Test = (c: Ctx, i: number, a: number) => Hit | null;
const FAMILIES: { key: string; label: string; test: Test }[] = [
  // Harami: bar1 long, bar2 has the opposite colour, a real body (not a doji) and sits fully inside bar1's body.
  { key: 'harami', label: 'Harami', test: (c, i, a) => {
    if (i < 1) return null; const p = c.b[i - 1], x = c.b[i];
    if (!isLong(p, a) || isDoji(x) || body(x) >= body(p) || top(x) > top(p) || bot(x) < bot(p)) return null;
    if (bear(p) && bull(x) && trendBefore(c, i - 1, true)) return hit(1, 'Bullish Harami', 'Har');
    if (bull(p) && bear(x) && trendBefore(c, i - 1, false)) return hit(-1, 'Bearish Harami', 'Har');
    return null; } },
  // Harami Cross: same, but bar2 is a doji inside bar1's body.
  { key: 'haramicross', label: 'Harami Cross', test: (c, i, a) => {
    if (i < 1) return null; const p = c.b[i - 1], x = c.b[i];
    if (!isLong(p, a) || !isDoji(x) || top(x) > top(p) || bot(x) < bot(p)) return null;
    if (bear(p) && trendBefore(c, i - 1, true)) return hit(1, 'Bullish Harami Cross', 'HCr');
    if (bull(p) && trendBefore(c, i - 1, false)) return hit(-1, 'Bearish Harami Cross', 'HCr');
    return null; } },
  // Piercing Line: long bear, then a bull bar opening at/below the prior close that closes above the prior
  // body midpoint but below its open.
  { key: 'piercing', label: 'Piercing Line', test: (c, i, a) => {
    if (i < 1) return null; const p = c.b[i - 1], x = c.b[i], mid = (p.open + p.close) / 2;
    return bear(p) && isLong(p, a) && bull(x) && x.open <= p.close && x.close > mid && x.close < p.open && trendBefore(c, i - 1, true) ? hit(1, 'Piercing Line', 'Prc') : null; } },
  // Dark Cloud Cover: mirror of the piercing line after an uptrend.
  { key: 'darkcloud', label: 'Dark Cloud Cover', test: (c, i, a) => {
    if (i < 1) return null; const p = c.b[i - 1], x = c.b[i], mid = (p.open + p.close) / 2;
    return bull(p) && isLong(p, a) && bear(x) && x.open >= p.close && x.close < mid && x.close > p.open && trendBefore(c, i - 1, false) ? hit(-1, 'Dark Cloud Cover', 'DCC') : null; } },
  // Three White Soldiers: three long bull bars, each opening inside the prior body, closing higher, with an
  // upper shadow of at most 30% of the body.
  { key: 'soldiers', label: 'Three White Soldiers', test: (c, i, a) => {
    if (i < 2) return null; const t = [c.b[i - 2], c.b[i - 1], c.b[i]];
    for (let k = 0; k < 3; k++) if (!bull(t[k]) || !isLong(t[k], a) || upper(t[k]) > 0.3 * body(t[k])) return null;
    for (let k = 1; k < 3; k++) if (t[k].open < t[k - 1].open || t[k].open > t[k - 1].close || t[k].close <= t[k - 1].close) return null;
    return hit(1, 'Three White Soldiers', '3WS'); } },
  // Three Black Crows: mirror (lower shadow at most 30% of the body).
  { key: 'crows', label: 'Three Black Crows', test: (c, i, a) => {
    if (i < 2) return null; const t = [c.b[i - 2], c.b[i - 1], c.b[i]];
    for (let k = 0; k < 3; k++) if (!bear(t[k]) || !isLong(t[k], a) || lower(t[k]) > 0.3 * body(t[k])) return null;
    for (let k = 1; k < 3; k++) if (t[k].open > t[k - 1].open || t[k].open < t[k - 1].close || t[k].close >= t[k - 1].close) return null;
    return hit(-1, 'Three Black Crows', '3BC'); } },
  // Three Inside Up/Down: a harami (bar1 long, bar2 opposite colour inside bar1's body), then bar3 closes
  // beyond bar1's open in the reversal direction.
  { key: 'inside3', label: 'Three Inside Up/Down', test: (c, i, a) => {
    if (i < 2) return null; const p = c.b[i - 2], m = c.b[i - 1], x = c.b[i];
    const inside = isLong(p, a) && !isDoji(m) && body(m) < body(p) && top(m) <= top(p) && bot(m) >= bot(p);
    if (inside && bear(p) && bull(m) && bull(x) && x.close > p.open && trendBefore(c, i - 2, true)) return hit(1, 'Three Inside Up', '3IU');
    if (inside && bull(p) && bear(m) && bear(x) && x.close < p.open && trendBefore(c, i - 2, false)) return hit(-1, 'Three Inside Down', '3ID');
    return null; } },
  // Three Outside Up/Down: bar2 engulfs bar1's body in the opposite colour, bar3 continues (closes beyond bar2's close).
  { key: 'outside3', label: 'Three Outside Up/Down', test: (c, i) => {
    if (i < 2) return null; const p = c.b[i - 2], m = c.b[i - 1], x = c.b[i];
    const engulf = body(p) > 0 && top(m) >= top(p) && bot(m) <= bot(p) && body(m) > body(p);
    if (engulf && bear(p) && bull(m) && bull(x) && x.close > m.close && trendBefore(c, i - 2, true)) return hit(1, 'Three Outside Up', '3OU');
    if (engulf && bull(p) && bear(m) && bear(x) && x.close < m.close && trendBefore(c, i - 2, false)) return hit(-1, 'Three Outside Down', '3OD');
    return null; } },
  // Marubozu: a long body with each shadow at most 5% of the range.
  { key: 'marubozu', label: 'Marubozu', test: (c, i, a) => {
    const x = c.b[i]; if (rng(x) <= 0 || !isLong(x, a) || upper(x) > 0.05 * rng(x) || lower(x) > 0.05 * rng(x)) return null;
    return bull(x) ? hit(1, 'Bullish Marubozu', 'Mar') : hit(-1, 'Bearish Marubozu', 'Mar'); } },
  // Spinning Top: small body (more than a doji, at most 30% of range) with both shadows at least as long as the body.
  { key: 'spinning', label: 'Spinning Top', test: (c, i) => {
    const x = c.b[i], r = rng(x); if (r <= 0 || isDoji(x) || body(x) > 0.3 * r || upper(x) < body(x) || lower(x) < body(x)) return null;
    return hit(0, 'Spinning Top', 'ST'); } },
  // Dragonfly Doji: doji with the body at the top (upper shadow <= 10% of range, lower shadow >= 60%).
  { key: 'dragonfly', label: 'Dragonfly Doji', test: (c, i) => {
    const x = c.b[i]; return isDoji(x) && upper(x) <= 0.1 * rng(x) && lower(x) >= 0.6 * rng(x) ? hit(1, 'Dragonfly Doji', 'DrD') : null; } },
  // Gravestone Doji: mirror (body at the bottom).
  { key: 'gravestone', label: 'Gravestone Doji', test: (c, i) => {
    const x = c.b[i]; return isDoji(x) && lower(x) <= 0.1 * rng(x) && upper(x) >= 0.6 * rng(x) ? hit(-1, 'Gravestone Doji', 'GrD') : null; } },
  // Long-legged Doji: doji with both shadows at least 35% of the range.
  { key: 'longleg', label: 'Long-legged Doji', test: (c, i) => {
    const x = c.b[i]; return isDoji(x) && upper(x) >= 0.35 * rng(x) && lower(x) >= 0.35 * rng(x) ? hit(0, 'Long-legged Doji', 'LLD') : null; } },
  // Hanging Man: after an uptrend, small body (more than a doji) at the top: lower shadow >= 2x body, upper <= 15% of range.
  { key: 'hanging', label: 'Hanging Man', test: (c, i) => {
    const x = c.b[i], r = rng(x); if (r <= 0 || isDoji(x) || body(x) > 0.35 * r || lower(x) < 2 * body(x) || upper(x) > 0.15 * r) return null;
    return trendBefore(c, i, false) ? hit(-1, 'Hanging Man', 'HM') : null; } },
  // Inverted Hammer: after a downtrend, small body at the bottom: upper shadow >= 2x body, lower <= 15% of range.
  { key: 'invhammer', label: 'Inverted Hammer', test: (c, i) => {
    const x = c.b[i], r = rng(x); if (r <= 0 || isDoji(x) || body(x) > 0.35 * r || upper(x) < 2 * body(x) || lower(x) > 0.15 * r) return null;
    return trendBefore(c, i, true) ? hit(1, 'Inverted Hammer', 'IH') : null; } },
  // Tweezer Top: after an uptrend a bull bar then a bear bar whose highs differ by at most `tol` x ATR (default 0.1).
  { key: 'tweezer', label: 'Tweezer Top/Bottom', test: (c, i, a) => {
    if (i < 1) return null; const p = c.b[i - 1], x = c.b[i]; if (isDoji(p) || isDoji(x)) return null;
    if (bull(p) && bear(x) && Math.abs(p.high - x.high) <= c.tol * a && trendBefore(c, i - 1, false)) return hit(-1, 'Tweezer Top', 'TwT');
    if (bear(p) && bull(x) && Math.abs(p.low - x.low) <= c.tol * a && trendBefore(c, i - 1, true)) return hit(1, 'Tweezer Bottom', 'TwB');
    return null; } },
  // Morning Doji Star: long bear, a doji whose body is at/below bar1's close, then a bull bar closing above bar1's body midpoint.
  { key: 'mdstar', label: 'Morning Doji Star', test: (c, i, a) => {
    if (i < 2) return null; const p = c.b[i - 2], m = c.b[i - 1], x = c.b[i];
    return bear(p) && isLong(p, a) && isDoji(m) && top(m) <= p.close && bull(x) && x.close > (p.open + p.close) / 2 && trendBefore(c, i - 2, true) ? hit(1, 'Morning Doji Star', 'MDS') : null; } },
  // Evening Doji Star: mirror.
  { key: 'edstar', label: 'Evening Doji Star', test: (c, i, a) => {
    if (i < 2) return null; const p = c.b[i - 2], m = c.b[i - 1], x = c.b[i];
    return bull(p) && isLong(p, a) && isDoji(m) && bot(m) >= p.close && bear(x) && x.close < (p.open + p.close) / 2 && trendBefore(c, i - 2, false) ? hit(-1, 'Evening Doji Star', 'EDS') : null; } },
  // Abandoned Baby: bar1 long, bar2 a doji whose whole range (shadows included) gaps clear of both neighbours, bar3 reverses.
  { key: 'baby', label: 'Abandoned Baby', test: (c, i, a) => {
    if (i < 2) return null; const p = c.b[i - 2], m = c.b[i - 1], x = c.b[i];
    if (!isDoji(m)) return null;
    if (bear(p) && isLong(p, a) && bull(x) && m.high < p.low && m.high < x.low && x.close > (p.open + p.close) / 2 && trendBefore(c, i - 2, true)) return hit(1, 'Bullish Abandoned Baby', 'AB');
    if (bull(p) && isLong(p, a) && bear(x) && m.low > p.high && m.low > x.high && x.close < (p.open + p.close) / 2 && trendBefore(c, i - 2, false)) return hit(-1, 'Bearish Abandoned Baby', 'AB');
    return null; } },
];
const COLOR = { 1: UP, [-1]: DOWN, 0: GREY } as Record<number, string>;
function extraMarkers(b: Bar[], p: Params): Marker[] {
  const a = atr(b, 14), c: Ctx = { b, a, trend: int(p, 'trend', 5), tol: num(p, 'tol', 0.1) }, out: Marker[] = [];
  const on = FAMILIES.filter((f) => bool(p, f.key, true)), show = { 1: bool(p, 'bull', true), [-1]: bool(p, 'bear', true), 0: bool(p, 'neutral', true) } as Record<number, boolean>;
  for (let i = 0; i < b.length; i++) {
    const ai = a[i]; if (!ok(ai) || ai <= 0) continue;
    for (const f of on) {
      const h = f.test(c, i, ai); if (!h || !show[h.dir]) continue;
      out.push({ index: i, text: h.short, title: h.name, position: h.dir === 1 ? 'below' : 'above', color: COLOR[h.dir] });
    }
  }
  return out;
}
export const PATTERNS: IndicatorDef[] = [
  {
    id: 'candles', name: 'Candlestick Patterns', nameTh: 'รูปแบบแท่งเทียน', tags: ['engulfing', 'hammer', 'doji', 'morning star', 'pin bar', 'inside bar'], category: 'patterns', placement: 'overlay', format: 'price',
    desc: 'ป้ายบนแท่งที่เข้ารูป Engulfing, Hammer/Pin bar, Shooting star, Morning/Evening star, Doji, Inside bar',
    inputs: [{ key: 'bull', label: 'รูปขาขึ้น', type: 'bool', default: true }, { key: 'bear', label: 'รูปขาลง', type: 'bool', default: true }, { key: 'neutral', label: 'Doji / Inside bar', type: 'bool', default: false }],
    outputs: [],
    calc: (b, p) => {
      const pats = _patterns(b, atr(b, 14)), markers: Marker[] = [], on = { 1: bool(p, 'bull', true), [-1]: bool(p, 'bear', true), 0: bool(p, 'neutral', false) } as Record<number, boolean>;
      pats.forEach((list: PatternKey[], i: number) => {
        for (const k of list) { const d = PAT[k]; if (!on[d.dir]) continue; markers.push({ index: i, text: d.short, title: d.name, position: d.dir === 1 ? 'below' : 'above', color: d.dir === 1 ? UP : d.dir === -1 ? DOWN : GREY }); }
      });
      return { values: {}, markers };
    },
  },
  {
    id: 'candles2', name: 'Candlestick Patterns (extended)', nameTh: 'รูปแบบแท่งเทียน (ชุดขยาย)', tags: ['harami', 'piercing', 'dark cloud', 'three white soldiers', 'three black crows', 'marubozu', 'spinning top', 'dragonfly', 'gravestone', 'hanging man', 'inverted hammer', 'tweezer', 'abandoned baby', 'doji star', 'three inside', 'three outside'], category: 'patterns', placement: 'overlay', format: 'price',
    desc: 'ป้ายบนแท่งที่เข้ารูป Harami, Piercing, Dark Cloud, Three Soldiers/Crows, Marubozu, Tweezer, Doji Star ฯลฯ (เฉพาะแสดงป้าย)',
    inputs: [
      IN.bool('bull', 'รูปขาขึ้น', true), IN.bool('bear', 'รูปขาลง', true), IN.bool('neutral', 'รูปกลาง (Spinning Top, Long-legged Doji)', true),
      { key: 'trend', label: 'จำนวนแท่งตรวจแนวโน้มก่อนหน้า', type: 'int', default: 5, min: 1, max: 50, step: 1 },
      IN.float('tol', 'Tweezer: ความต่างสูงสุดของ High/Low (x ATR)', 0.1, 0, 1, 0.05),
      ...FAMILIES.map((f) => IN.bool(f.key, f.label, true)),
    ],
    outputs: [],
    calc: (b, p) => ({ values: {}, markers: extraMarkers(b, p) }),
  },
  {
    id: 'tdseq', name: 'TD Sequential (setup)', nameTh: 'นับ TD Sequential', tags: ['demark', 'td9', 'td count'], category: 'patterns', placement: 'overlay', format: 'price',
    desc: 'นับแท่งที่ปิดสูงกว่า/ต่ำกว่าราคาปิด 4 แท่งก่อนติดกัน ครบ 9 แสดงตัวเลขเด่น',
    inputs: [{ key: 'all', label: 'แสดงทุกตัวเลข (ไม่ใช่แค่ 9)', type: 'bool', default: false }],
    outputs: [],
    calc: (b, p) => {
      const t = _td(b), all = bool(p, 'all', false), markers: Marker[] = [];
      for (let i = 0; i < b.length; i++) {
        const u = t.up[i] as number, d = t.dn[i] as number;
        if (u && (all || u === 9)) markers.push({ index: i, text: String(u), position: 'above', color: u === 9 ? '#ff9800' : GREY });
        if (d && (all || d === 9)) markers.push({ index: i, text: String(d), position: 'below', color: d === 9 ? '#00bcd4' : GREY });
      }
      return { values: {}, markers };
    },
  },
];
