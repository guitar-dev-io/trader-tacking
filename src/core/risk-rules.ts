// Personal risk guardrails (pure, no DOM): evaluates the user's OWN rules against their MT5 positions, pending orders
// and today's closed deals. Output = violations / warnings with a Thai message and the numbers behind it.
// INFORMATION ONLY — nothing here places, changes or closes an order (orders are sent only by the user through the confirmation window, when trading is switched on).
// Wording stays non-advisory: "ตามกฎที่คุณตั้งไว้" (per the rules you set), never "buy" / "sell" / "close".
import { fmtMoney, riskAtSL, valuePerUnit } from './money';
import type { MoneyPosition } from './money';

// ------------------------------------------------------------ rules
export interface RiskRules {
  /** max money at SL of one position / pending order, % of balance */
  perTrade: { on: boolean; pct: number };
  /** max loss today (closed + optionally floating), % of the balance at the start of the day or an amount */
  dailyLoss: { on: boolean; mode: 'pct' | 'amt'; value: number; floating: boolean };
  /** max total money at SL of everything open (positions + pending orders), % of balance */
  openRisk: { on: boolean; pct: number };
  /** max open positions on one symbol */
  perSymbol: { on: boolean; max: number };
  /** max trades opened today */
  tradesPerDay: { on: boolean; max: number };
  /** reminder to pause for `minutes` after `losses` losing trades in a row (today) */
  coolDown: { on: boolean; losses: number; minutes: number };
  /** desktop notification once per breach */
  notify: boolean;
}
export type RuleKey = 'perTrade' | 'dailyLoss' | 'openRisk' | 'perSymbol' | 'tradesPerDay' | 'coolDown' | 'noSL';

/** everything off: guardrails are opt-in */
export const DEFAULT_RULES: RiskRules = {
  perTrade: { on: false, pct: 2 },
  dailyLoss: { on: false, mode: 'pct', value: 5, floating: true },
  openRisk: { on: false, pct: 6 },
  perSymbol: { on: false, max: 3 },
  tradesPerDay: { on: false, max: 5 },
  coolDown: { on: false, losses: 3, minutes: 60 },
  notify: true,
};
/** suggested starting points; the user can change every number */
export const PRESETS: { id: string; name: string; desc: string; rules: RiskRules }[] = [
  { id: 'conservative', name: 'ระมัดระวัง', desc: 'ต่อไม้ 1% · ขาดทุนต่อวัน 3%',
    rules: { perTrade: { on: true, pct: 1 }, dailyLoss: { on: true, mode: 'pct', value: 3, floating: true }, openRisk: { on: true, pct: 3 },
      perSymbol: { on: true, max: 2 }, tradesPerDay: { on: true, max: 3 }, coolDown: { on: true, losses: 2, minutes: 60 }, notify: true } },
  { id: 'standard', name: 'มาตรฐาน', desc: 'ต่อไม้ 2% · ขาดทุนต่อวัน 5%',
    rules: { perTrade: { on: true, pct: 2 }, dailyLoss: { on: true, mode: 'pct', value: 5, floating: true }, openRisk: { on: true, pct: 6 },
      perSymbol: { on: true, max: 3 }, tradesPerDay: { on: true, max: 5 }, coolDown: { on: true, losses: 3, minutes: 30 }, notify: true } },
];

const num = (x: unknown): number | null => (typeof x === 'number' && isFinite(x) ? x : typeof x === 'string' && x.trim() !== '' && isFinite(+x) ? +x : null);
const pos = (x: unknown, d: number, lo = 0, hi = Infinity): number => { const v = num(x); return v != null && v > lo ? Math.min(hi, v) : d; };
const int = (x: unknown, d: number): number => Math.max(1, Math.round(pos(x, d, 0, 1000)));
const bool = (x: unknown, d: boolean): boolean => (typeof x === 'boolean' ? x : d);

/** Saved rules (any shape, maybe from an older version) → complete, sane rules. */
export function normalizeRules(r: unknown): RiskRules {
  const o = (r && typeof r === 'object' ? r : {}) as Record<string, Record<string, unknown> | undefined>;
  const g = (k: string): Record<string, unknown> => (o[k] && typeof o[k] === 'object' ? (o[k] as Record<string, unknown>) : {});
  const D = DEFAULT_RULES;
  return {
    perTrade: { on: bool(g('perTrade').on, false), pct: pos(g('perTrade').pct, D.perTrade.pct, 0, 100) },
    dailyLoss: { on: bool(g('dailyLoss').on, false), mode: g('dailyLoss').mode === 'amt' ? 'amt' : 'pct', value: pos(g('dailyLoss').value, D.dailyLoss.value), floating: bool(g('dailyLoss').floating, true) },
    openRisk: { on: bool(g('openRisk').on, false), pct: pos(g('openRisk').pct, D.openRisk.pct, 0, 100) },
    perSymbol: { on: bool(g('perSymbol').on, false), max: int(g('perSymbol').max, D.perSymbol.max) },
    tradesPerDay: { on: bool(g('tradesPerDay').on, false), max: int(g('tradesPerDay').max, D.tradesPerDay.max) },
    coolDown: { on: bool(g('coolDown').on, false), losses: int(g('coolDown').losses, D.coolDown.losses), minutes: Math.round(pos(g('coolDown').minutes, D.coolDown.minutes, 0, 24 * 60)) },
    notify: bool((o as Record<string, unknown>).notify, true),
  };
}
export const anyOn = (r: RiskRules): boolean => r.perTrade.on || r.dailyLoss.on || r.openRisk.on || r.perSymbol.on || r.tradesPerDay.on || r.coolDown.on;

// ------------------------------------------------------------ inputs
/** A position or pending order. `account` is optional: with one MT5 account everything belongs to it. */
export interface RiskItem extends MoneyPosition {
  ticket: number;
  /** pending order (counts for per-trade and open risk, not for per-symbol positions) */
  pending?: boolean;
  /** opening time, UTC seconds (positions opened today count as trades today even before the deal history arrives) */
  time?: number;
  /** money at SL (negative = loss) when the caller already knows it; otherwise computed with money.ts */
  slMoney?: number | null;
  /** MT5 account id in the app (multi-account); `acc` is the name the accounts list uses on deals */
  account?: string | number | null; acc?: string | number | null;
}
export interface RiskDeal {
  pos: number; side: string; entry: string; profit: number; commission: number; swap: number; time: number; s?: string;
  account?: string | number | null; acc?: string | number | null;
}
export interface RiskAccount { id?: string | number | null; currency?: string; balance?: number | null; equity?: number | null }
export interface RiskInput {
  rules: RiskRules;
  acct: RiskAccount;
  items: RiskItem[];
  /** closed-deal history covering at least today (deposits/withdrawals = side 'balance', ignored) */
  deals: RiskDeal[];
  /** start of the user's day, UTC seconds */
  dayStart: number;
  /** now, UTC seconds */
  now: number;
}

// ------------------------------------------------------------ output
export type Level = 'violation' | 'warning';
export interface RiskIssue {
  /** stable id (rule + target) — used to notify once per breach */
  id: string;
  rule: RuleKey;
  level: Level;
  /** Thai, non-advisory */
  msg: string;
  /** the measured number and the rule's limit, in `unit` */
  value: number;
  limit: number | null;
  unit: 'money' | 'count' | 'minutes';
  /** % of balance for money values, when known */
  pct?: number | null;
  tickets?: number[];
  symbol?: string;
  account?: string | null;
}
export interface RiskSummary {
  currency: string; balance: number | null; equity: number | null;
  /** balance at the start of the day (balance − today's realized P/L) */
  dayStartBalance: number | null;
  realizedToday: number; floating: number;
  /** loss counted for the daily rule (≥ 0) and the rule's limit in money (null = rule off / unknown balance) */
  dailyLoss: number; dailyLimit: number | null;
  /** total money at SL of open positions + pending orders (≥ 0, only those with an SL) */
  openRisk: number; openRiskPct: number | null; openRiskLimit: number | null;
  /** per-trade limit in money (null = rule off / unknown balance) */
  perTradeLimit: number | null;
  tradesToday: number; tradesLimit: number | null;
  lossStreak: number; coolUntil: number | null;
  noSL: number;
}
export interface RiskReport {
  account: string | null;
  issues: RiskIssue[];
  /** ticket → the worst level of the issues that name it */
  byTicket: Record<number, Level>;
  summary: RiskSummary;
  dailyLossHit: boolean;
  coolingDown: boolean;
}

const R = 'ตามกฎที่คุณตั้งไว้';
const EPS = 1e-9;
const pctStr = (x: number, dp = 2) => (Math.round(x * 10 ** dp) / 10 ** dp).toLocaleString('en-US', { maximumFractionDigits: dp });
const accId = (x: unknown): string | null => (x == null || x === '' ? null : String(x));

/** Net result of each closed position today (profit + commission + swap of its closing deals + opening commission). */
function closedToday(deals: RiskDeal[], from: number): { pos: number; net: number; time: number }[] {
  const by = new Map<number, { pos: number; net: number; time: number; closed: boolean }>();
  for (const d of deals || []) {
    if (d.side === 'balance' || !(d.time >= from)) continue;
    const k = num(d.pos) ?? 0, e = by.get(k) || { pos: k, net: 0, time: 0, closed: false };
    if (d.entry === 'in') e.net += num(d.commission) || 0;
    else { e.net += (num(d.profit) || 0) + (num(d.commission) || 0) + (num(d.swap) || 0); e.closed = true; e.time = Math.max(e.time, d.time); }
    by.set(k, e);
  }
  return [...by.values()].filter((x) => x.closed).sort((a, b) => a.time - b.time);
}
/** Today's realized P/L from deals: closing results + opening commissions; deposits/withdrawals excluded. */
export function realizedToday(deals: RiskDeal[], dayStart: number): number {
  let s = 0;
  for (const d of deals || []) {
    if (d.side === 'balance' || !(d.time >= dayStart)) continue;
    s += d.entry === 'in' ? num(d.commission) || 0 : (num(d.profit) || 0) + (num(d.commission) || 0) + (num(d.swap) || 0);
  }
  return s;
}
/** Trades opened today: distinct positions with an opening deal today, plus open positions opened today. */
export function tradesToday(deals: RiskDeal[], items: RiskItem[], dayStart: number): number {
  const ids = new Set<number>();
  for (const d of deals || []) if (d.side !== 'balance' && d.entry === 'in' && d.time >= dayStart) ids.add(num(d.pos) ?? -ids.size - 1);
  for (const p of items || []) if (!p.pending && num(p.time) != null && (p.time as number) >= dayStart) ids.add(p.ticket);
  return ids.size;
}
/** Losing trades in a row at the end of today's closed trades, and when the last one closed. */
export function lossStreak(deals: RiskDeal[], dayStart: number): { n: number; last: number | null } {
  const c = closedToday(deals, dayStart);
  let n = 0, last: number | null = null;
  for (let i = c.length - 1; i >= 0; i--) { if (c[i].net < -EPS) { n++; if (last == null) last = c[i].time; } else break; }
  return { n, last };
}
/** Money at SL of a position/order (negative = loss), null without an SL or a value per point. */
export function itemSlMoney(p: RiskItem): number | null {
  if (p.slMoney !== undefined) return p.slMoney;
  return riskAtSL(p, valuePerUnit(p));
}
/** The money that can still be lost at SL (≥ 0; an SL already in profit risks nothing). */
const lossAt = (m: number | null): number => (m != null && m < 0 ? -m : 0);

// ------------------------------------------------------------ evaluation of one account
export function evaluate(inp: RiskInput): RiskReport {
  const rules = normalizeRules(inp.rules), a = inp.acct || {}, cur = a.currency || 'USD';
  const account = accId(a.id);
  const money = (v: number) => fmtMoney(v, cur, { sign: false });
  const items = inp.items || [], deals = inp.deals || [];
  const bal = num(a.balance), eq = num(a.equity);
  const realized = realizedToday(deals, inp.dayStart);
  const floating = items.filter((p) => !p.pending).reduce((s, p) => s + (num(p.profit) || 0) + (num(p.swap) || 0), 0);
  const dayStartBalance = bal != null ? bal - realized : null;
  const pctOf = (v: number, base: number | null = bal) => (base && base > 0 ? (v / base) * 100 : null);
  const issues: RiskIssue[] = [];
  const add = (x: Omit<RiskIssue, 'account'>) => issues.push({ ...x, account });

  // ---- per position / order: no SL, money at SL vs the per-trade rule
  const perTradeLimit = rules.perTrade.on && bal && bal > 0 ? (bal * rules.perTrade.pct) / 100 : null;
  let openRisk = 0, noSL = 0;
  for (const p of items) {
    const what = `${p.pending ? 'ออเดอร์รอ' : 'ไม้'} #${p.ticket} ${p.s} ${p.side === 'sell' ? 'Sell' : 'Buy'} ${p.vol}`;
    if (!(num(p.sl) && (p.sl as number) > 0)) {
      noSL++;
      // with a per-trade or open-risk rule an SL-less trade can't be measured against it → violation; otherwise a heads-up
      const strict = rules.perTrade.on || rules.openRisk.on;
      add({ id: `noSL:${p.ticket}`, rule: 'noSL', level: strict ? 'violation' : 'warning', value: 0, limit: null, unit: 'money', tickets: [p.ticket], symbol: p.s,
        msg: `${what} ไม่ได้ตั้ง Stop Loss — ขาดทุนได้ไม่จำกัด${strict ? ` และวัดกับกฎความเสี่ยง${R}ไม่ได้` : ''}` });
      continue;
    }
    const m = itemSlMoney(p), loss = lossAt(m);
    openRisk += loss;
    if (perTradeLimit != null && m != null && loss > perTradeLimit * (1 + EPS) + 0.005) {
      add({ id: `perTrade:${p.ticket}`, rule: 'perTrade', level: 'violation', value: loss, limit: perTradeLimit, unit: 'money', pct: pctOf(loss), tickets: [p.ticket], symbol: p.s,
        msg: `${what} ถ้าโดน SL ขาดทุน ${money(loss)} (${pctStr(pctOf(loss) || 0)}% ของ Balance) เกินความเสี่ยงต่อไม้ ${pctStr(rules.perTrade.pct)}% (${money(perTradeLimit)}) ${R}` });
    }
  }

  // ---- total open risk
  const openRiskLimit = rules.openRisk.on && bal && bal > 0 ? (bal * rules.openRisk.pct) / 100 : null;
  if (openRiskLimit != null) {
    const tickets = items.filter((p) => lossAt(num(p.sl) ? itemSlMoney(p) : null) > 0).map((p) => p.ticket);
    if (openRisk > openRiskLimit * (1 + EPS) + 0.005)
      add({ id: 'openRisk', rule: 'openRisk', level: 'violation', value: openRisk, limit: openRiskLimit, unit: 'money', pct: pctOf(openRisk), tickets,
        msg: `ความเสี่ยงรวมที่เปิดอยู่ (ถ้าโดน SL ทุกไม้) ${money(openRisk)} (${pctStr(pctOf(openRisk) || 0)}%) เกินขีด ${pctStr(rules.openRisk.pct)}% (${money(openRiskLimit)}) ${R}` });
    else if (openRisk >= openRiskLimit * 0.8 && openRisk > 0)
      add({ id: 'openRisk:near', rule: 'openRisk', level: 'warning', value: openRisk, limit: openRiskLimit, unit: 'money', pct: pctOf(openRisk),
        msg: `ความเสี่ยงรวมที่เปิดอยู่ ${money(openRisk)} ใกล้ขีด ${pctStr(rules.openRisk.pct)}% (${money(openRiskLimit)}) ${R}` });
  }

  // ---- positions per symbol
  if (rules.perSymbol.on) {
    const by = new Map<string, number[]>();
    for (const p of items) if (!p.pending) { const k = String(p.s); by.set(k, [...(by.get(k) || []), p.ticket]); }
    for (const [s, t] of by) if (t.length > rules.perSymbol.max)
      add({ id: `perSymbol:${s}`, rule: 'perSymbol', level: 'violation', value: t.length, limit: rules.perSymbol.max, unit: 'count', tickets: t, symbol: s,
        msg: `${s} เปิดอยู่ ${t.length} ไม้ เกิน ${rules.perSymbol.max} ไม้ต่อ symbol ${R}` });
  }

  // ---- trades today
  const nTrades = tradesToday(deals, items, inp.dayStart);
  const tradesLimit = rules.tradesPerDay.on ? rules.tradesPerDay.max : null;
  if (tradesLimit != null) {
    if (nTrades > tradesLimit)
      add({ id: 'tradesPerDay', rule: 'tradesPerDay', level: 'violation', value: nTrades, limit: tradesLimit, unit: 'count',
        msg: `วันนี้เปิดไปแล้ว ${nTrades} ไม้ เกิน ${tradesLimit} ไม้ต่อวัน ${R}` });
    else if (nTrades === tradesLimit)
      add({ id: 'tradesPerDay:full', rule: 'tradesPerDay', level: 'warning', value: nTrades, limit: tradesLimit, unit: 'count',
        msg: `วันนี้เปิดครบ ${tradesLimit} ไม้ต่อวัน ${R}แล้ว` });
  }

  // ---- daily loss
  const dayPL = realized + (rules.dailyLoss.floating ? floating : 0);
  const dailyLoss = Math.max(0, -dayPL);
  const dailyLimit = !rules.dailyLoss.on ? null : rules.dailyLoss.mode === 'amt' ? rules.dailyLoss.value
    : dayStartBalance && dayStartBalance > 0 ? (dayStartBalance * rules.dailyLoss.value) / 100 : null;
  let dailyLossHit = false;
  if (dailyLimit != null) {
    const what = rules.dailyLoss.floating ? 'ขาดทุนวันนี้ (ปิดแล้ว + ลอยตัว)' : 'ขาดทุนที่ปิดแล้ววันนี้';
    const lim = `${rules.dailyLoss.mode === 'pct' ? pctStr(rules.dailyLoss.value) + '% · ' : ''}${money(dailyLimit)}`;
    if (dailyLoss >= dailyLimit - 0.005 && dailyLoss > 0) {
      dailyLossHit = true;
      add({ id: 'dailyLoss', rule: 'dailyLoss', level: 'violation', value: dailyLoss, limit: dailyLimit, unit: 'money', pct: pctOf(dailyLoss, dayStartBalance),
        msg: `${what} ${money(dailyLoss)} ถึงขีดขาดทุนต่อวัน (${lim}) ${R} — อาจเป็นเวลาที่ดีที่จะพักก่อน` });
    } else if (dailyLoss >= dailyLimit * 0.8 && dailyLoss > 0) {
      add({ id: 'dailyLoss:near', rule: 'dailyLoss', level: 'warning', value: dailyLoss, limit: dailyLimit, unit: 'money', pct: pctOf(dailyLoss, dayStartBalance),
        msg: `${what} ${money(dailyLoss)} ใกล้ขีดขาดทุนต่อวัน (${lim}) ${R}` });
    }
    // what's still open could take the day past the limit if every SL is hit (realized + floating-at-SL)
    if (!dailyLossHit && openRisk > 0) {
      const worst = Math.max(0, -(realized - openRisk));
      if (worst > dailyLimit + 0.005)
        add({ id: 'dailyLoss:atSL', rule: 'dailyLoss', level: 'warning', value: worst, limit: dailyLimit, unit: 'money', pct: pctOf(worst, dayStartBalance),
          msg: `ถ้าทุกไม้ที่เปิดอยู่โดน SL ขาดทุนวันนี้จะเป็น ${money(worst)} เกินขีดขาดทุนต่อวัน (${lim}) ${R}` });
    }
  }

  // ---- cool-down after N losses in a row
  const ls = lossStreak(deals, inp.dayStart);
  let coolUntil: number | null = null;
  if (rules.coolDown.on && ls.n >= rules.coolDown.losses && ls.last != null) {
    const until = ls.last + rules.coolDown.minutes * 60;
    if (inp.now < until) {
      coolUntil = until;
      const left = Math.max(1, Math.ceil((until - inp.now) / 60));
      add({ id: `coolDown:${ls.last}`, rule: 'coolDown', level: 'warning', value: ls.n, limit: rules.coolDown.losses, unit: 'count',
        msg: `ขาดทุนติดกัน ${ls.n} ไม้ — ${R} ให้พัก ${rules.coolDown.minutes} นาทีหลังขาดทุน ${rules.coolDown.losses} ไม้ติด (เหลืออีก ${left} นาที)` });
    }
  }

  const byTicket: Record<number, Level> = {};
  for (const x of issues) for (const t of x.tickets || []) if (x.rule !== 'openRisk') byTicket[t] = byTicket[t] === 'violation' || x.level === 'violation' ? 'violation' : 'warning';
  // violations first, then warnings
  issues.sort((x, y) => (x.level === y.level ? 0 : x.level === 'violation' ? -1 : 1));
  return {
    account, issues, byTicket, dailyLossHit, coolingDown: coolUntil != null,
    summary: {
      currency: cur, balance: bal, equity: eq, dayStartBalance, realizedToday: realized, floating, dailyLoss, dailyLimit,
      openRisk, openRiskPct: pctOf(openRisk), openRiskLimit, perTradeLimit, tradesToday: nTrades, tradesLimit,
      lossStreak: ls.n, coolUntil, noSL,
    },
  };
}

// ------------------------------------------------------------ several MT5 accounts
/**
 * One report per account. Positions/deals carry an optional `account`; items without one belong to the first
 * account (so a single-account setup needs no ids at all). Accounts without data still get a report.
 */
export function evaluateAccounts(inp: Omit<RiskInput, 'acct'> & { accounts: RiskAccount[] }): RiskReport[] {
  const accts = inp.accounts && inp.accounts.length ? inp.accounts : [{}];
  const first = accId(accts[0].id);
  const known = new Set(accts.map((a) => accId(a.id)));
  const owner = (x: { account?: string | number | null; acc?: string | number | null }) => { const k = accId(x.account ?? x.acc); return k != null && known.has(k) ? k : first; };
  return accts.map((a) => {
    const id = accId(a.id);
    return evaluate({ ...inp, acct: a, items: (inp.items || []).filter((p) => owner(p) === id), deals: (inp.deals || []).filter((d) => owner(d) === id) });
  });
}

// ------------------------------------------------------------ planner
export interface PlanCheck { limit: number; loss: number; over: boolean; maxLot: number | null; pct: number; msg: string }
/**
 * Planned trade vs the per-trade rule. `loss` = money lost at SL for `lot` (positive number). Suggests the largest lot
 * (rounded down to `step`) that stays within the rule; null when even `minLot` is over it. null when the rule is off.
 */
export function checkPlan(rules: RiskRules, o: { balance: number; loss: number; lot: number; step?: number; minLot?: number; currency?: string }): PlanCheck | null {
  const r = normalizeRules(rules);
  if (!r.perTrade.on || !(o.balance > 0) || !(o.loss > 0) || !(o.lot > 0)) return null;
  const limit = (o.balance * r.perTrade.pct) / 100, step = o.step && o.step > 0 ? o.step : 0.01, minLot = o.minLot && o.minLot > 0 ? o.minLot : step;
  const over = o.loss > limit * (1 + EPS) + 0.005;
  const raw = Math.floor(((o.lot * limit) / o.loss) / step + 1e-9) * step;
  const dp = Math.max(0, -Math.floor(Math.log10(step)));
  const maxLot = raw + 1e-9 >= minLot ? +raw.toFixed(dp) : null;
  const money = (v: number) => fmtMoney(v, o.currency || 'USD', { sign: false });
  const msg = !over ? `อยู่ในกฎความเสี่ยงต่อไม้ ${pctStr(r.perTrade.pct)}% (${money(limit)}) ${R}`
    : `แผนนี้ถ้าโดน SL ขาดทุน ${money(o.loss)} (${pctStr((o.loss / o.balance) * 100)}% ของ Balance) เกินความเสี่ยงต่อไม้ ${pctStr(r.perTrade.pct)}% (${money(limit)}) ${R}`
      + (maxLot != null ? ` — lot สูงสุดตามกฎนี้ ≈ ${maxLot.toFixed(dp)}` : ` — แม้ lot ขั้นต่ำ ${minLot} ก็เกินกฎนี้`);
  return { limit, loss: o.loss, over, maxLot, pct: r.perTrade.pct, msg };
}
