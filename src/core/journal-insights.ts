// Trade journal v2: per-trade annotations (setup, reason, emotions, plan, mistakes, rating, lesson), the plan seen
// when a position was opened (SL/TP), R multiples, and "what works for me" insights grouped by those tags.
// Pure functions, no DOM, no Node — used by the journal page (renderer) and the main process (Claude tool).
import type { Trade } from './journal';

export const SETUPS = ['Demand/Supply zone', 'OB', 'FVG', 'BOS', 'CHoCH', 'Liquidity sweep', 'Breakout', 'Pullback', 'Fibo 0.618/OTE', 'Range', 'News', 'Other'];
export const EMOTIONS: { k: string; l: string }[] = [
  { k: 'calm', l: 'สงบ' }, { k: 'confident', l: 'มั่นใจ' }, { k: 'fomo', l: 'FOMO' },
  { k: 'fear', l: 'กลัว' }, { k: 'revenge', l: 'อยากเอาคืน' }, { k: 'bored', l: 'เบื่อ / ว่าง' },
];
export const MISTAKES: { k: string; l: string }[] = [
  { k: 'early', l: 'เข้าเร็วไป' }, { k: 'nosl', l: 'ไม่ตั้ง SL' }, { k: 'movedsl', l: 'ขยับ SL หนี' },
  { k: 'oversize', l: 'lot ใหญ่เกิน' }, { k: 'chased', l: 'ไล่ราคา' }, { k: 'overtrade', l: 'เทรดถี่เกิน' },
];
export const MIN_SAMPLE = 10;

export interface Annotation {
  setups: string[];
  reason?: string;
  emoBefore?: string;
  emoAfter?: string;
  /** followed the plan? null = not answered */
  followed?: boolean | null;
  mistakes: string[];
  /** 1–5, 0 = not rated */
  rating?: number;
  lesson?: string;
  updated?: number;
}
/** SL/TP etc. as first seen while the position was open (the plan), plus whether the SL was moved later */
export interface PlanInfo {
  pos: number; s: string; side: 'buy' | 'sell'; vol: number; openPrice: number;
  sl: number; tp: number; seen: number; slMoved?: boolean; lastSl?: number;
}
export type Notes = Record<string, Annotation>;
export type Plans = Record<string, PlanInfo>;

export const emptyNote = (): Annotation => ({ setups: [], mistakes: [], followed: null, rating: 0, reason: '', lesson: '', emoBefore: '', emoAfter: '' });
export const hasContent = (a: Annotation | null | undefined): boolean =>
  !!a && !!((a.setups && a.setups.length) || (a.mistakes && a.mistakes.length) || a.reason || a.lesson || a.emoBefore || a.emoAfter || a.followed != null || a.rating);

/** clean user input: known shapes only, trimmed text, rating 0–5 */
export function normalize(a: Partial<Annotation> | null | undefined, now = 0): Annotation | null {
  if (!a) return null;
  const txt = (v: unknown, n = 2000): string => String(v ?? '').trim().slice(0, n);
  const list = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.map((x) => txt(x, 60)).filter(Boolean))].slice(0, 20) : []);
  const out: Annotation = {
    setups: list(a.setups), mistakes: list(a.mistakes), reason: txt(a.reason), lesson: txt(a.lesson),
    emoBefore: txt(a.emoBefore, 20), emoAfter: txt(a.emoAfter, 20),
    followed: a.followed === true ? true : a.followed === false ? false : null,
    rating: Math.max(0, Math.min(5, Math.round(+(a.rating || 0)) || 0)),
  };
  if (!hasContent(out)) return null;
  out.updated = now || undefined;
  return out;
}

/** risk in price units from the plan (|entry − SL|), null without an SL */
export function riskDistance(p: PlanInfo | null | undefined): number | null {
  if (!p || !(p.sl > 0) || !(p.openPrice > 0)) return null;
  const d = Math.abs(p.openPrice - p.sl);
  return d > 0 ? d : null;
}
/** R multiple of a closed trade = price move in the trade's favour ÷ planned risk (entry − SL). Price-based:
 *  commission/swap are not in it (they are in the money P/L). null when no SL was known. */
export function rMultiple(t: Pick<Trade, 'side' | 'openPrice' | 'closePrice' | 'closed'>, p: PlanInfo | null | undefined): number | null {
  const risk = riskDistance(p);
  if (risk == null || !t.closed || t.openPrice == null || t.closePrice == null) return null;
  const move = (t.closePrice - t.openPrice) * (t.side === 'buy' ? 1 : -1);
  return Math.round((move / risk) * 100) / 100;
}

export interface IGroup {
  key: string; label: string; n: number; wins: number; losses: number; winRate: number;
  net: number; gross: number; grossLoss: number; pf: number;
  /** expectancy = average net result per trade (money) */
  exp: number;
  avgR: number | null; rN: number; small: boolean;
}
export interface Insights {
  total: number; annotated: number;
  bySetup: IGroup[]; byEmotion: IGroup[]; byMistake: IGroup[]; byPlan: IGroup[]; byRating: IGroup[];
  noSl: IGroup | null;
  best: IGroup | null;
  worst: IGroup | null;
  avgR: number | null;
}

const r2 = (v: number): number => Math.round(v * 100) / 100;
function group(key: string, label: string, ts: Trade[], plans: Plans): IGroup {
  let wins = 0, losses = 0, net = 0, gross = 0, grossLoss = 0, rSum = 0, rN = 0;
  for (const t of ts) {
    net += t.net;
    if (t.net > 0) { wins++; gross += t.net; } else if (t.net < 0) { losses++; grossLoss += -t.net; }
    const r = rMultiple(t, plans[String(t.pos)]);
    if (r != null) { rSum += r; rN++; }
  }
  const n = ts.length;
  return { key, label, n, wins, losses, winRate: n ? wins / n : 0, net: r2(net), gross: r2(gross), grossLoss: r2(grossLoss),
    pf: grossLoss > 0 ? r2(gross / grossLoss) : gross > 0 ? Infinity : 0, exp: n ? r2(net / n) : 0, avgR: rN ? r2(rSum / rN) : null, rN, small: n < MIN_SAMPLE };
}
function groupBy(ts: Trade[], keysOf: (t: Trade) => string[], label: (k: string) => string, plans: Plans): IGroup[] {
  const m = new Map<string, Trade[]>();
  for (const t of ts) for (const k of keysOf(t)) { if (!m.has(k)) m.set(k, []); m.get(k)!.push(t); }
  return [...m.entries()].map(([k, list]) => group(k, label(k), list, plans)).sort((a, b) => b.net - a.net);
}
const emoLabel = (k: string): string => (EMOTIONS.find((e) => e.k === k) || { l: k }).l;
const mistakeLabel = (k: string): string => (MISTAKES.find((e) => e.k === k) || { l: k }).l;

/** Insights over CLOSED trades. Groups only include trades that carry that annotation. */
export function insights(trades: Trade[], notes: Notes, plans: Plans = {}): Insights {
  const ts = trades.filter((t) => t.closed);
  const note = (t: Trade): Annotation | undefined => notes[String(t.pos)];
  const annotated = ts.filter((t) => hasContent(note(t)));
  const bySetup = groupBy(ts, (t) => note(t)?.setups || [], (k) => k, plans);
  const byEmotion = groupBy(ts, (t) => { const e = note(t)?.emoBefore; return e ? [e] : []; }, emoLabel, plans);
  const byMistake = groupBy(ts, (t) => note(t)?.mistakes || [], mistakeLabel, plans);
  const byPlan = groupBy(ts, (t) => { const f = note(t)?.followed; return f == null ? [] : [f ? 'yes' : 'no']; }, (k) => (k === 'yes' ? 'ทำตามแผน' : 'ไม่ทำตามแผน'), plans);
  const byRating = groupBy(ts, (t) => { const r = note(t)?.rating; return r ? [String(r)] : []; }, (k) => '★'.repeat(+k), plans)
    .sort((a, b) => +b.key - +a.key);
  // trades seen open without an SL (from the recorded plan), whether or not annotated
  const noSlTs = ts.filter((t) => { const p = plans[String(t.pos)]; return p && !(p.sl > 0); });
  const noSl = noSlTs.length ? group('nosl-plan', 'เปิดไม้โดยไม่มี SL', noSlTs, plans) : null;
  // callouts: best/worst setup with enough trades first; fall back to any sample (flagged small)
  const pick = (list: IGroup[], better: (a: IGroup, b: IGroup) => boolean): IGroup | null => {
    const pool = list.filter((g) => !g.small).length ? list.filter((g) => !g.small) : list;
    return pool.reduce<IGroup | null>((acc, g) => (!acc || better(g, acc) ? g : acc), null);
  };
  const best = pick(bySetup.filter((g) => g.net > 0), (a, b) => a.net > b.net);
  const worst = pick(bySetup.filter((g) => g.net < 0), (a, b) => a.net < b.net);
  let rSum = 0, rN = 0;
  for (const t of ts) { const r = rMultiple(t, plans[String(t.pos)]); if (r != null) { rSum += r; rN++; } }
  return { total: ts.length, annotated: annotated.length, bySetup, byEmotion, byMistake, byPlan, byRating, noSl, best, worst, avgR: rN ? r2(rSum / rN) : null };
}

/** CSV of closed trades with the plan and the annotations */
export function csvWithNotes(ts: Trade[], notes: Notes, plans: Plans = {}): string {
  const iso = (t: number | null): string => (t == null ? '' : new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 19));
  const rows: (string | number)[][] = [['position', 'symbol', 'side', 'lots', 'open_time_utc', 'open_price', 'close_time_utc', 'close_price', 'profit', 'commission', 'swap', 'net',
    'plan_sl', 'plan_tp', 'r_multiple', 'setups', 'reason', 'emotion_before', 'emotion_after', 'followed_plan', 'mistakes', 'rating', 'lesson']];
  for (const t of ts.filter((x) => x.closed)) {
    const a = notes[String(t.pos)], p = plans[String(t.pos)], r = rMultiple(t, p);
    rows.push([t.pos, t.s, t.side, t.vol, iso(t.open), t.openPrice ?? '', iso(t.close), t.closePrice ?? '', t.profit, t.commission, t.swap, t.net,
      p && p.sl > 0 ? p.sl : '', p && p.tp > 0 ? p.tp : '', r ?? '',
      a ? a.setups.join('; ') : '', a?.reason || '', a?.emoBefore || '', a?.emoAfter || '', a?.followed == null ? '' : a.followed ? 'yes' : 'no',
      a ? a.mistakes.join('; ') : '', a?.rating || '', a?.lesson || '']);
  }
  return rows.map((row) => row.map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(',')).join('\n') + '\n';
}

/** Track positions while open: record the plan (first SL/TP seen) and report opened / closed positions.
 *  `prev` = positions open at the previous snapshot (pos → PlanInfo). Pure: returns the new map. */
export function trackPositions(prev: Plans, positions: { ticket: number; s: string; side: 'buy' | 'sell'; vol: number; open: number; sl: number; tp: number }[], now: number, first = false):
  { open: Plans; opened: PlanInfo[]; closed: PlanInfo[]; updated: PlanInfo[] } {
  const open: Plans = {}, opened: PlanInfo[] = [], updated: PlanInfo[] = [];
  for (const p of positions || []) {
    const k = String(p.ticket), was = prev[k];
    if (!was) {
      const info: PlanInfo = { pos: p.ticket, s: p.s, side: p.side, vol: p.vol, openPrice: p.open, sl: +p.sl || 0, tp: +p.tp || 0, seen: now, lastSl: +p.sl || 0 };
      open[k] = info;
      if (!first) opened.push(info);
      updated.push(info);
    } else {
      const info: PlanInfo = { ...was, vol: p.vol };
      const sl = +p.sl || 0;
      if (!(info.sl > 0) && sl > 0) { info.sl = sl; info.lastSl = sl; updated.push(info); }        // SL added later: that is the plan
      else if (info.sl > 0 && sl !== (info.lastSl ?? info.sl)) {
        // moved away from the price (bigger risk) = "moved SL"; trailing it into profit is not a mistake
        const away = info.side === 'buy' ? sl < (info.lastSl ?? info.sl) : sl > (info.lastSl ?? info.sl);
        if (away || !(sl > 0)) info.slMoved = true;
        info.lastSl = sl; updated.push(info);
      }
      if (!(info.tp > 0) && +p.tp > 0) { info.tp = +p.tp; updated.push(info); }
      open[k] = info;
    }
  }
  const closed = Object.keys(prev).filter((k) => !open[k]).map((k) => prev[k]!);
  return { open, opened, closed, updated };
}

/** deterministic annotations for the sample account ("ดูตัวอย่าง") so the insights section shows something */
export function sampleNotes(trades: Trade[], seed = 11): { notes: Notes; plans: Plans } {
  let x = seed >>> 0 || 1;
  const rnd = (): number => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  const notes: Notes = {}, plans: Plans = {};
  const good = ['Demand/Supply zone', 'Liquidity sweep', 'Fibo 0.618/OTE', 'Pullback'], bad = ['Breakout', 'News', 'Range'];
  for (const t of trades.filter((tt) => tt.closed)) {
    const win = t.net > 0;
    if (t.openPrice != null && t.closePrice != null) {
      const move = Math.abs(t.closePrice - t.openPrice) || t.openPrice * 0.001;
      const risk = win ? move / (1 + rnd() * 1.5) : move * (0.9 + rnd() * 0.3);
      const noSl = rnd() < 0.06;
      plans[String(t.pos)] = { pos: t.pos, s: t.s, side: t.side, vol: t.vol, openPrice: t.openPrice, sl: noSl ? 0 : +(t.side === 'buy' ? t.openPrice - risk : t.openPrice + risk).toFixed(5), tp: 0, seen: t.open || 0 };
    }
    if (rnd() < 0.25) continue;                       // some trades never annotated
    const setup = win ? (rnd() < 0.75 ? good : bad) : (rnd() < 0.6 ? bad : good);
    const followed = win ? rnd() < 0.8 : rnd() < 0.35;
    const mistakes = followed ? [] : [MISTAKES[Math.floor(rnd() * MISTAKES.length)]!.k];
    const emo = followed ? (rnd() < 0.6 ? 'calm' : 'confident') : ['fomo', 'revenge', 'bored', 'fear'][Math.floor(rnd() * 4)]!;
    notes[String(t.pos)] = { setups: [setup[Math.floor(rnd() * setup.length)]!], mistakes, followed, emoBefore: emo, emoAfter: win ? 'calm' : 'fear',
      rating: win ? 3 + Math.floor(rnd() * 3) : 1 + Math.floor(rnd() * 3), reason: '', lesson: '', updated: t.close || 0 };
  }
  return { notes, plans };
}
