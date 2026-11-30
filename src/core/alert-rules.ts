// Smart alerts: pure rule evaluation (no DOM, no clock of its own — `now` is passed in).
// The rules reuse the results of the existing engines (core/analysis → Analysis, core/bounce → BounceResult);
// nothing here re-detects structure or zones. Runtime/UI/delivery live in src/app/smart-alerts.ts.
import type { Candle } from './types';
import type { Analysis, PatternKey } from './analysis';
import type { BounceResult, BounceZone, ZoneType } from './bounce';

export type RuleKind = 'zone' | 'structure' | 'sweep' | 'pattern' | 'rsi' | 'session' | 'spread' | 'price' | 'news';
export type SessionKey = 'tokyo' | 'shanghai' | 'london' | 'ny';

export interface AlertRule {
  id: string; kind: RuleKind;
  /** symbol the rule watches; '*' = whatever symbol is open on the chart */
  symbol: string;
  /** timeframe label ('15m', '1H', …) for bar rules; empty = any */
  tf?: string;
  enabled: boolean;
  /** fire once, then switch off */
  once: boolean;
  /** minutes before the same rule may fire again */
  cooldownMin: number;
  label?: string; created?: number;
  // zone
  side?: 'buy' | 'sell' | 'any'; types?: ZoneType[]; minScore?: number;
  // structure
  event?: 'BOS' | 'CHoCH' | 'any'; dir?: 'up' | 'down' | 'any';
  // sweep: only previous-day high/low
  pd?: boolean;
  // pattern (atZone: only when the candle sits in a bounce zone of the same direction)
  patterns?: PatternKey[]; atZone?: boolean;
  // rsi
  level?: number; period?: number;
  // session
  session?: SessionKey;
  // spread: fire when spread > mult × median of recent spreads
  mult?: number;
  // price
  price?: number;
  // news: minutes before the event, impact filter
  minutes?: number[]; impact?: 'High' | 'Medium';
}

/** per-rule memory, persisted by the caller */
export interface RuleState { lastFire?: number; done?: boolean; seen?: string[]; spreads?: number[]; prevRsi?: number | null; day?: string }

export interface Fire {
  ruleId: string; kind: RuleKind; symbol: string; tf?: string;
  price: number | null; time: number;          // ms
  /** chart time (UTC seconds) to jump to, when the alert is about a bar */
  barTime?: number;
  title: string; reason: string;
}

export interface BarCtx { symbol: string; tf: string; candles: Candle[]; A: Analysis | null; B: BounceResult | null; fmt?: (v: number) => string }
export interface TickCtx { symbol: string; bid: number | null; ask: number | null; spread?: number | null; B?: BounceResult | null; fmt?: (v: number) => string }
export interface CalEvt { title: string; ccy: string; t: number; impact: string; forecast?: string; previous?: string }

// ------------------------------------------------------------------ names (Thai)
export const KIND_NAME: Record<RuleKind, string> = {
  zone: 'ราคาเข้าโซนจุดเด้ง', structure: 'โครงสร้างเปลี่ยน (BOS/CHoCH)', sweep: 'กวาด liquidity', pattern: 'แท่งเทียนกลับตัวที่โซน',
  rsi: 'RSI ตัดระดับ', session: 'ตลาดเปิด', spread: 'Spread ถ่างผิดปกติ', price: 'ราคาถึงระดับ', news: 'ก่อนข่าวแรง',
};
const ZNAME: Record<ZoneType, string> = { ob: 'Order Block', fvg: 'FVG', sr: 'แนวรับ/ต้าน', swing: 'Swing', fib: 'Golden pocket', sweep: 'Sweep' };
const PNAME: Record<PatternKey, string> = { morning: 'Morning Star', evening: 'Evening Star', bullEng: 'Bullish Engulfing', bearEng: 'Bearish Engulfing', hammer: 'Hammer / Pin bar', star: 'Shooting Star / Pin bar', doji: 'Doji', inside: 'Inside bar' };
const BULL: PatternKey[] = ['morning', 'bullEng', 'hammer'];
const BEAR: PatternKey[] = ['evening', 'bearEng', 'star'];
export const SESSIONS: Record<SessionKey, { name: string; tz: string; open: number }> = {
  tokyo: { name: 'Tokyo', tz: 'Asia/Tokyo', open: 9 * 60 },
  shanghai: { name: 'Shanghai (จีน)', tz: 'Asia/Shanghai', open: 9 * 60 + 30 },
  london: { name: 'London', tz: 'Europe/London', open: 8 * 60 },
  ny: { name: 'New York', tz: 'America/New_York', open: 8 * 60 },
};

let seq = 0;
export const newId = (): string => 'r' + Date.now().toString(36) + (seq++).toString(36);

/** ready-made rules for the "add alert" menu */
export interface Preset { key: string; label: string; hint: string; make: (symbol: string, tf: string) => AlertRule }
const base = (kind: RuleKind, symbol: string, extra: Partial<AlertRule> = {}): AlertRule =>
  ({ id: newId(), kind, symbol, enabled: true, once: false, cooldownMin: 30, created: Date.now(), ...extra });
export const PRESETS: Preset[] = [
  { key: 'demand', label: 'แจ้งเมื่อราคาเข้า Demand zone', hint: 'โซนจุดเด้งฝั่ง Buy ★★ ขึ้นไป', make: (s, tf) => base('zone', s, { tf, side: 'buy', minScore: 2 }) },
  { key: 'supply', label: 'แจ้งเมื่อราคาเข้า Supply zone', hint: 'โซนจุดเด้งฝั่ง Sell ★★ ขึ้นไป', make: (s, tf) => base('zone', s, { tf, side: 'sell', minScore: 2 }) },
  { key: 'choch', label: 'แจ้งเมื่อเกิด CHoCH', hint: 'โครงสร้างเปลี่ยนทิศ (สัญญาณกลับตัว)', make: (s, tf) => base('structure', s, { tf, event: 'CHoCH', dir: 'any', cooldownMin: 0 }) },
  { key: 'bos', label: 'แจ้งเมื่อเกิด BOS', hint: 'ทะลุโครงสร้างตามเทรนด์', make: (s, tf) => base('structure', s, { tf, event: 'BOS', dir: 'any', cooldownMin: 0 }) },
  { key: 'sweep', label: 'แจ้งเมื่อกวาด PDH/PDL', hint: 'ราคาแทงทะลุ high/low เมื่อวานแล้วปิดกลับ', make: (s, tf) => base('sweep', s, { tf, side: 'any', pd: true, cooldownMin: 60 }) },
  { key: 'sweepAny', label: 'แจ้งเมื่อกวาด Equal highs/lows', hint: 'กวาด liquidity ทุกจุด (swing + PDH/PDL)', make: (s, tf) => base('sweep', s, { tf, side: 'any', pd: false }) },
  { key: 'pinzone', label: 'แจ้งเมื่อเกิด Pin bar/Engulfing ที่โซน', hint: 'แท่งกลับตัวในโซนจุดเด้ง', make: (s, tf) => base('pattern', s, { tf, patterns: [...BULL, ...BEAR], atZone: true }) },
  { key: 'rsi70', label: 'แจ้งเมื่อ RSI ขึ้นเหนือ 70', hint: 'Overbought', make: (s, tf) => base('rsi', s, { tf, level: 70, dir: 'up', period: 14 }) },
  { key: 'rsi30', label: 'แจ้งเมื่อ RSI ลงต่ำกว่า 30', hint: 'Oversold', make: (s, tf) => base('rsi', s, { tf, level: 30, dir: 'down', period: 14 }) },
  { key: 'shanghai', label: 'แจ้งเมื่อตลาดจีน (Shanghai) เปิด', hint: '09:30 เวลาจีน (08:30 เวลาไทย)', make: (s) => base('session', s, { session: 'shanghai', cooldownMin: 0 }) },
  { key: 'london', label: 'แจ้งเมื่อตลาด London เปิด', hint: '08:00 เวลาลอนดอน', make: (s) => base('session', s, { session: 'london', cooldownMin: 0 }) },
  { key: 'ny', label: 'แจ้งเมื่อตลาด New York เปิด', hint: '08:00 เวลานิวยอร์ก', make: (s) => base('session', s, { session: 'ny', cooldownMin: 0 }) },
  { key: 'spread', label: 'แจ้งเมื่อ Spread ถ่างผิดปกติ', hint: 'มากกว่า 3 เท่าของปกติ', make: (s) => base('spread', s, { mult: 3, cooldownMin: 15 }) },
  { key: 'news', label: 'เตือนก่อนข่าวแรง', hint: '15 และ 5 นาทีก่อนข่าว High impact', make: (s) => base('news', s, { minutes: [15, 5], impact: 'High', cooldownMin: 0 }) },
];

// ------------------------------------------------------------------ helpers
export function describe(r: AlertRule): string {
  const sym = r.symbol === '*' ? 'ทุก symbol' : r.symbol, tf = r.tf ? ` ${r.tf}` : '';
  switch (r.kind) {
    case 'zone': return `${sym}${tf} · เข้าโซน${r.side === 'buy' ? ' Buy' : r.side === 'sell' ? ' Sell' : ''}${r.minScore ? ` ★${r.minScore}+` : ''}${r.types?.length ? ' ' + r.types.map((t) => ZNAME[t]).join('/') : ''}`;
    case 'structure': return `${sym}${tf} · ${r.event === 'any' || !r.event ? 'BOS/CHoCH' : r.event}${r.dir && r.dir !== 'any' ? (r.dir === 'up' ? ' ขาขึ้น' : ' ขาลง') : ''}`;
    case 'sweep': return `${sym}${tf} · กวาด ${r.pd ? 'PDH/PDL' : 'liquidity'}${r.side === 'buy' ? ' (low)' : r.side === 'sell' ? ' (high)' : ''}`;
    case 'pattern': return `${sym}${tf} · ${(r.patterns || []).length ? r.patterns!.map((p) => PNAME[p].split(' /')[0]).slice(0, 3).join(', ') : 'แท่งกลับตัว'}${r.atZone ? ' ที่โซน' : ''}`;
    case 'rsi': return `${sym}${tf} · RSI(${r.period || 14}) ${r.dir === 'down' ? 'ลงต่ำกว่า' : 'ขึ้นเหนือ'} ${r.level}`;
    case 'session': return `ตลาด ${SESSIONS[r.session || 'london'].name} เปิด`;
    case 'spread': return `${sym} · Spread > ${r.mult || 3}× ปกติ`;
    case 'price': return `${sym} · ราคา ${r.dir === 'down' ? '≤' : '≥'} ${r.price}`;
    case 'news': return `ข่าว ${r.impact === 'Medium' ? 'กลาง-แรง' : 'แรง'} · ก่อน ${(r.minutes || [15]).join('/')} นาที`;
  }
}

/** may this rule fire now? (enabled, not done, cooldown over) */
export function canFire(r: AlertRule, st: RuleState, now: number): boolean {
  if (!r.enabled || st.done) return false;
  if (r.cooldownMin > 0 && st.lastFire && now - st.lastFire < r.cooldownMin * 60e3) return false;
  return true;
}
/** record a fire on the state (lastFire, one-shot) */
export function markFired(r: AlertRule, st: RuleState, now: number): void { st.lastFire = now; if (r.once) st.done = true; }

const symOk = (r: AlertRule, symbol: string) => r.symbol === '*' || r.symbol.toUpperCase() === symbol.toUpperCase();
const tfOk = (r: AlertRule, tf: string) => !r.tf || r.tf === tf;
const remember = (st: RuleState, key: string, cap = 60): boolean => {
  const s = st.seen || (st.seen = []);
  if (s.includes(key)) return false;
  s.push(key); if (s.length > cap) s.splice(0, s.length - cap);
  return true;
};
const F = (ctx: { fmt?: (v: number) => string }, v: number) => (ctx.fmt ? ctx.fmt(v) : String(+v.toFixed(5)));
const zoneKey = (side: string, z: BounceZone) => `${side}:${z.lo}:${z.hi}`;
const zIn = (z: BounceZone, lo: number, hi: number) => hi >= Math.min(z.lo, z.hi) && lo <= Math.max(z.lo, z.hi);

/** Wilder RSI of the closes; last value or null */
export function rsiLast(closes: number[], period = 14): (number | null)[] {
  const out: (number | null)[] = closes.map(() => null);
  if (closes.length <= period) return out;
  let g = 0, l = 0;
  for (let i = 1; i <= period; i++) { const d = (closes[i] as number) - (closes[i - 1] as number); if (d > 0) g += d; else l -= d; }
  g /= period; l /= period; out[period] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = period + 1; i < closes.length; i++) {
    const d = (closes[i] as number) - (closes[i - 1] as number);
    g = (g * (period - 1) + Math.max(d, 0)) / period; l = (l * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

function zonesOf(B: BounceResult | null | undefined, r: AlertRule): { side: 'buy' | 'sell'; z: BounceZone }[] {
  if (!B) return [];
  const sides: ('buy' | 'sell')[] = r.side === 'buy' ? ['buy'] : r.side === 'sell' ? ['sell'] : ['buy', 'sell'];
  const out: { side: 'buy' | 'sell'; z: BounceZone }[] = [];
  for (const side of sides) for (const z of B[side] || []) {
    if (r.minScore && (z.stars || 0) < r.minScore) continue;
    if (r.types?.length && !z.types.some((t) => r.types!.includes(t))) continue;
    out.push({ side, z });
  }
  return out;
}
const zoneFire = (r: AlertRule, st: RuleState, ctx: { symbol: string; fmt?: (v: number) => string }, tf: string | undefined, lo: number, hi: number, price: number, now: number, barTime?: number): Fire | null => {
  // only the first zone the price enters fires; a zone fires once (until it disappears from the engine's list)
  for (const { side, z } of zonesOf((ctx as BarCtx).B, r)) {
    if (!zIn(z, lo, hi)) continue;
    if (!remember(st, zoneKey(side, z))) continue;
    const types = z.types.map((t) => ZNAME[t]).join(' + ');
    return { ruleId: r.id, kind: 'zone', symbol: ctx.symbol, tf, price, time: now, barTime,
      title: `${ctx.symbol} เข้าโซน ${side === 'buy' ? 'Buy (Demand)' : 'Sell (Supply)'} ${'★'.repeat(z.stars || 0)}`,
      reason: `ราคาเข้าโซน ${F(ctx, Math.min(z.lo, z.hi))}–${F(ctx, Math.max(z.lo, z.hi))} (${types}) · SL ${F(ctx, z.sl)} · TP1 ${F(ctx, z.tp1)} — รอแท่งยืนยันก่อนตัดสินใจ` };
  }
  return null;
};

// ------------------------------------------------------------------ evaluation
/** rules that look at the last CLOSED bar of the open chart */
export function evalBar(r: AlertRule, ctx: BarCtx, st: RuleState, now: number): Fire | null {
  if (!symOk(r, ctx.symbol) || !tfOk(r, ctx.tf) || !canFire(r, st, now)) return null;
  const c = ctx.candles, n = c.length, last = c[n - 1];
  if (!last) return null;
  let f: Fire | null = null;
  const mk = (title: string, reason: string, price = last.close): Fire => ({ ruleId: r.id, kind: r.kind, symbol: ctx.symbol, tf: ctx.tf, price, time: now, barTime: last.time, title, reason });
  switch (r.kind) {
    case 'zone': f = zoneFire(r, st, ctx, ctx.tf, last.low, last.high, last.close, now, last.time); break;
    case 'structure': {
      const A = ctx.A; if (!A) break;
      const ev = A.events.filter((e) => e.idx === n - 1);
      for (const e of ev) {
        if (r.event && r.event !== 'any' && e.type !== r.event) continue;
        if (r.dir && r.dir !== 'any' && (r.dir === 'up' ? 1 : -1) !== e.dir) continue;
        if (!remember(st, `${e.type}:${last.time}`)) continue;
        f = mk(`${ctx.symbol} ${ctx.tf} เกิด ${e.type} ${e.dir === 1 ? 'ขาขึ้น' : 'ขาลง'}`,
          e.type === 'CHoCH' ? `ราคาปิดทะลุ ${F(ctx, e.price)} สวนเทรนด์เดิม — โครงสร้างอาจเปลี่ยนทิศ ดูจังหวะย่อกลับมาทดสอบ`
            : `ราคาปิดทะลุ ${F(ctx, e.price)} ตามเทรนด์ — เทรนด์ยังไปต่อ`, e.price);
        break;
      }
      break;
    }
    case 'sweep': {
      const B = ctx.B; if (!B) break;
      for (const s of B.liq.sweeps) {
        if (s.j !== n - 1) continue;
        if (r.pd && s.kind !== 'pd') continue;
        if (r.side === 'buy' && s.side !== 'low') continue;
        if (r.side === 'sell' && s.side !== 'high') continue;
        if (!remember(st, `${s.side}:${s.price}:${last.time}`)) continue;
        const what = s.kind === 'pd' ? (s.side === 'low' ? 'PDL (low เมื่อวาน)' : 'PDH (high เมื่อวาน)') : (s.side === 'low' ? 'Equal lows / swing low' : 'Equal highs / swing high');
        f = mk(`${ctx.symbol} ${ctx.tf} กวาด ${s.side === 'low' ? 'low' : 'high'} แล้วปิดกลับ`,
          `แทงทะลุ ${what} ที่ ${F(ctx, s.price)} แล้วปิดกลับ — stop ของ${s.side === 'low' ? 'ฝั่ง Buy' : 'ฝั่ง Sell'}โดนกวาด อาจกลับตัว${s.side === 'low' ? 'ขึ้น' : 'ลง'}`, s.price);
        break;
      }
      break;
    }
    case 'pattern': {
      const A = ctx.A; if (!A) break;
      const pats = (A.patterns[n - 1] || []).filter((p) => !r.patterns?.length || r.patterns.includes(p));
      for (const p of pats) {
        const bull = BULL.includes(p), bear = BEAR.includes(p);
        if (r.atZone) {
          if (!ctx.B || (!bull && !bear)) continue;
          const zs = ctx.B[bull ? 'buy' : 'sell'] || [];
          const z = zs.find((zz) => zIn(zz, last.low, last.high));
          if (!z) continue;
          if (!remember(st, `${p}:${last.time}`)) continue;
          f = mk(`${ctx.symbol} ${ctx.tf} ${PNAME[p]} ที่โซน ${bull ? 'Buy' : 'Sell'}`,
            `แท่งกลับตัว${bull ? 'ขึ้น' : 'ลง'}ปิดในโซน ${F(ctx, Math.min(z.lo, z.hi))}–${F(ctx, Math.max(z.lo, z.hi))} — สัญญาณยืนยันจุดเด้ง`);
        } else {
          if (!remember(st, `${p}:${last.time}`)) continue;
          f = mk(`${ctx.symbol} ${ctx.tf} เกิด ${PNAME[p]}`, `แท่งล่าสุดเป็น ${PNAME[p]}`);
        }
        break;
      }
      break;
    }
    case 'rsi': {
      const level = r.level ?? 70, rs = rsiLast(c.map((x) => x.close), r.period || 14);
      const cur = rs[n - 1], prev = rs[n - 2];
      if (cur == null || prev == null) break;
      const up = r.dir !== 'down';
      if (up ? prev < level && cur >= level : prev > level && cur <= level) {
        if (!remember(st, `${last.time}`)) break;
        f = mk(`${ctx.symbol} ${ctx.tf} RSI ${up ? 'ขึ้นเหนือ' : 'ลงต่ำกว่า'} ${level}`,
          `RSI(${r.period || 14}) = ${cur.toFixed(1)} ${up ? '— เข้าโซน Overbought ระวังแรงขายทำกำไร' : '— เข้าโซน Oversold ระวังแรงซื้อกลับ'}`);
      }
      break;
    }
    default: return null;
  }
  if (f) markFired(r, st, now);
  return f;
}

/** rules that look at live quotes (cheap: no engine work) */
export function evalTick(r: AlertRule, ctx: TickCtx, st: RuleState, now: number): Fire | null {
  if (!symOk(r, ctx.symbol) || !canFire(r, st, now) || ctx.bid == null) return null;
  const mid = ctx.ask != null ? (ctx.bid + ctx.ask) / 2 : ctx.bid;
  let f: Fire | null = null;
  switch (r.kind) {
    case 'price': {
      if (r.price == null) break;
      const hit = r.dir === 'down' ? ctx.bid <= r.price : ctx.bid >= r.price;
      if (hit) f = { ruleId: r.id, kind: 'price', symbol: ctx.symbol, price: ctx.bid, time: now, title: `${ctx.symbol} ${r.dir === 'down' ? 'ลงถึง' : 'ขึ้นถึง'} ${F(ctx, r.price)}`, reason: `ราคาตอนนี้ Bid ${F(ctx, ctx.bid)}` };
      break;
    }
    case 'spread': {
      const sp = ctx.spread ?? (ctx.ask != null ? ctx.ask - ctx.bid : null);
      if (sp == null || !(sp >= 0)) break;
      const arr = st.spreads || (st.spreads = []);
      const sorted = [...arr].sort((a, b) => a - b), med = sorted.length ? sorted[sorted.length >> 1] as number : 0;
      arr.push(sp); if (arr.length > 200) arr.shift();
      if (sorted.length >= 30 && med > 0 && sp > (r.mult || 3) * med)
        f = { ruleId: r.id, kind: 'spread', symbol: ctx.symbol, price: ctx.bid, time: now, title: `${ctx.symbol} Spread ถ่าง ${(sp / med).toFixed(1)}×`,
          reason: `Spread ${F(ctx, sp)} (ปกติ ~${F(ctx, med)}) — มักเกิดช่วงข่าว/เปิดตลาด ระวังโดน SL จาก spread` };
      break;
    }
    case 'zone': f = zoneFire(r, st, { ...ctx, B: ctx.B || null } as BarCtx & TickCtx, undefined, mid, mid, mid, now); break;
    default: return null;
  }
  if (f) markFired(r, st, now);
  return f;
}

/** local wall-clock minutes of `now` in an IANA zone */
export function localMinutes(now: number, tz: string): { min: number; day: string } {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(new Date(now));
  const g = (t: string) => p.find((x) => x.type === t)?.value || '';
  return { min: +g('hour') * 60 + +g('minute'), day: `${g('year')}-${g('month')}-${g('day')} ${g('weekday')}` };
}

/** rules driven by the clock: session opens, news countdown */
export function evalClock(r: AlertRule, symbol: string, st: RuleState, now: number, events: CalEvt[] = []): Fire | null {
  if (!symOk(r, symbol) || !canFire(r, st, now)) return null;
  let f: Fire | null = null;
  if (r.kind === 'session') {
    const s = SESSIONS[r.session || 'london'], { min, day } = localMinutes(now, s.tz);
    const weekend = /Sat|Sun/.test(day);
    // window of 10 minutes after the open, once per local day
    if (!weekend && min >= s.open && min < s.open + 10 && st.day !== day) {
      st.day = day;
      f = { ruleId: r.id, kind: 'session', symbol, price: null, time: now, title: `ตลาด ${s.name} เปิดแล้ว`, reason: `${s.name} เปิด — volume และความผันผวนมักเพิ่มขึ้น ระวัง spread ช่วงแรก` };
    }
  } else if (r.kind === 'news') {
    const mins = [...(r.minutes?.length ? r.minutes : [15])].sort((a, b) => a - b);
    const want = (e: CalEvt) => (r.impact === 'Medium' ? e.impact === 'High' || e.impact === 'Medium' : e.impact === 'High');
    for (const e of events) {
      if (!want(e)) continue;
      const left = e.t * 1000 - now;
      if (left <= 0) continue;
      const m = mins.find((x) => left <= x * 60e3);
      if (m == null) continue;
      const key = `${e.t}|${e.ccy}|${e.title}`;
      // mark this bucket and every larger one, so opening the app 3 min before only says "3 นาที" once
      const fresh = remember(st, `${key}|${m}`, 200);
      for (const x of mins) if (x > m) remember(st, `${key}|${x}`, 200);
      if (!fresh) continue;
      const left1 = Math.max(1, Math.round(left / 60e3));
      f = { ruleId: r.id, kind: 'news', symbol, price: null, time: now, barTime: e.t,
        title: `ข่าวแรงใน ${left1} นาที: ${e.ccy} ${e.title}`,
        reason: `${e.ccy} ${e.title}${e.forecast ? ` · คาด ${e.forecast}` : ''}${e.previous ? ` · ก่อนหน้า ${e.previous}` : ''} — ราคามักกระชาก/spread ถ่าง พิจารณาเลื่อน SL หรือรอหลังข่าว` };
      break;
    }
  }
  if (f) { st.lastFire = now; if (r.once) st.done = true; }
  return f;
}

// ------------------------------------------------------------------ quiet hours
export interface QuietHours { on: boolean; from: string; to: string }
/** true when `d` (local time) falls inside the quiet window; windows may wrap midnight (22:00–07:00) */
export function inQuiet(q: QuietHours | null | undefined, d: Date): boolean {
  if (!q || !q.on) return false;
  const p = (s: string) => { const [h, m] = s.split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const a = p(q.from), b = p(q.to), x = d.getHours() * 60 + d.getMinutes();
  return a === b ? false : a < b ? x >= a && x < b : x >= a || x < b;
}

/** message text shared by toast/OS notification/Telegram */
export function fireText(f: Fire, fmtTime: (ms: number) => string, fmt?: (v: number) => string): { title: string; body: string } {
  const price = f.price == null ? '' : ` · ราคา ${fmt ? fmt(f.price) : f.price}`;
  return { title: f.title, body: `${f.symbol}${f.tf ? ' ' + f.tf : ''} · ${KIND_NAME[f.kind]}${price} · ${fmtTime(f.time)}\n${f.reason}` };
}
