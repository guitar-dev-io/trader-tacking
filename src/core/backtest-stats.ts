// Honest back-test statistics for the simulated setups (analysis signals, bounce-zone touches) — pure, no DOM.
//  • sample size n everywhere a win rate is shown, with a Wilson 95% confidence interval; n < 30 is flagged
//  • trading costs (spread + commission + slippage, in price units) turned into R per trade: results before AND after costs
//  • expectancy (R), profit factor, max consecutive losses, max drawdown (R)
//  • out-of-sample: trades are split by bar index (first 70% of the bars / last 30%); a large difference is flagged
//    as possible over-fitting
// Look-ahead: the simulators (analysis.ts, bounce.ts) enter a trade only after the bar that confirmed its zone /
// setup has closed — every trade carries `confirm` and `entry` bar indices, and the unit tests prove that changing
// the future does not change any trade that was already decided.

export interface BtTrade {
  /** bar whose close confirmed the zone / setup (everything the trade used is known at that close) */
  confirm: number;
  /** bar on which the trade was entered (entry price reached on / after it) */
  entryIdx: number;
  /** bar on which it was decided (SL / TP hit, or the time limit); null = still open (never counted) */
  exitIdx: number | null;
  dir: 1 | -1;
  entry: number;
  sl: number;
  /** |entry − sl| in price */
  risk: number;
  /** result in R before costs (+2 = TP at 2R, −1 = stop, expired = marked to the close) */
  r: number;
  res: 'win' | 'loss' | 'expired';
  /** group key (setup / zone type) */
  key: string;
}
export interface Costs {
  /** spread in price units (default: the live median spread) */
  spread: number;
  /** commission per round turn, in price units (e.g. $7 / lot on gold = 0.07) */
  commission: number;
  /** slippage per side, in price units */
  slippage: number;
}
export const NO_COSTS: Costs = { spread: 0, commission: 0, slippage: 0 };
export const SMALL_N = 30;
export const SMALL_TEXT = 'ตัวอย่างน้อย เชื่อถือได้ต่ำ';
export const DISCLAIMER = 'ผลทดสอบย้อนหลังในอดีตไม่ได้รับประกันผลในอนาคต — เป็นการจำลองบนข้อมูลที่โหลดมา ไม่ใช่คำแนะนำการลงทุน';

/** cost of one round turn in price units */
export const costPrice = (c: Costs): number => Math.max(0, +c.spread || 0) + Math.max(0, +c.commission || 0) + 2 * Math.max(0, +c.slippage || 0);
/** the trade's result after costs, in R */
export const netR = (t: Pick<BtTrade, 'r' | 'risk'>, c: Costs): number => t.r - (t.risk > 0 ? costPrice(c) / t.risk : 0);

/** Wilson score interval for k successes in n trials (z = 1.96 → 95%) */
export function wilson(k: number, n: number, z = 1.96): { lo: number; hi: number } | null {
  if (!(n > 0)) return null;
  const p = k / n, z2 = z * z, d = 1 + z2 / n, c = p + z2 / (2 * n), m = z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return { lo: Math.max(0, (c - m) / d), hi: Math.min(1, (c + m) / d) };
}

export interface Summary {
  n: number; wins: number; losses: number; expired: number;
  winRate: number | null; ci: { lo: number; hi: number } | null; small: boolean;
  expectancy: number | null; totalR: number; profitFactor: number | null; maxConsecLosses: number; maxDrawdown: number;
}
/** statistics of a sequence of R results (in the order they happened). A win is a result > 0. */
export function summarize(rs: readonly number[], res?: readonly BtTrade['res'][]): Summary {
  let wins = 0, losses = 0, expired = 0, gp = 0, gl = 0, eq = 0, peak = 0, dd = 0, run = 0, maxRun = 0;
  rs.forEach((r, i) => {
    if (res && res[i] === 'expired') expired++;
    if (r > 0) { wins++; gp += r; run = 0; } else { if (r < 0) gl -= r; losses++; run++; maxRun = Math.max(maxRun, run); }
    eq += r; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq);
  });
  const n = rs.length;
  return { n, wins, losses, expired, winRate: n ? wins / n : null, ci: wilson(wins, n), small: n < SMALL_N,
    expectancy: n ? eq / n : null, totalR: eq, profitFactor: gl > 0 ? gp / gl : gp > 0 ? Infinity : null, maxConsecLosses: maxRun, maxDrawdown: dd };
}

export interface Split { gross: Summary; net: Summary }
export interface Honest {
  all: Split; is: Split; oos: Split;
  /** first bar of the out-of-sample part */
  splitAt: number; splitPct: number;
  /** mean cost per trade in R */
  costR: number | null; costs: Costs;
  overfit: { flag: boolean; why: string[] };
}
const decided = (t: BtTrade) => t.exitIdx != null && isFinite(t.r) && t.risk > 0;
/** the whole picture for a list of trades: all / in-sample / out-of-sample, before and after costs */
export function honest(trades: readonly BtTrade[], nBars: number, costs: Costs = NO_COSTS, splitPct = 0.7): Honest {
  const T = trades.filter(decided).slice().sort((a, b) => (a.exitIdx as number) - (b.exitIdx as number) || a.entryIdx - b.entryIdx);
  const splitAt = Math.floor(nBars * splitPct);
  const pair = (L: BtTrade[]): Split => ({ gross: summarize(L.map((t) => t.r), L.map((t) => t.res)), net: summarize(L.map((t) => netR(t, costs)), L.map((t) => t.res)) });
  const isT = T.filter((t) => t.entryIdx < splitAt), oosT = T.filter((t) => t.entryIdx >= splitAt);
  const out: Honest = { all: pair(T), is: pair(isT), oos: pair(oosT), splitAt, splitPct, costs,
    costR: T.length ? T.reduce((s, t) => s + (t.r - netR(t, costs)), 0) / T.length : null, overfit: { flag: false, why: [] } };
  out.overfit = overfitCheck(out.is.net, out.oos.net);
  return out;
}
/** large in-sample vs out-of-sample differences (after costs) → possible over-fitting */
export function overfitCheck(a: Summary, b: Summary, minN = 10): { flag: boolean; why: string[] } {
  const why: string[] = [];
  if (a.n < minN || b.n < minN) return { flag: false, why: a.n + b.n ? [`ตัวอย่างช่วงใดช่วงหนึ่งน้อยกว่า ${minN} ไม้ — ยังเทียบช่วงแรก/ช่วงหลังไม่ได้`] : [] };
  if (a.ci && b.winRate != null && (b.winRate < a.ci.lo || b.winRate > a.ci.hi)) why.push(`อัตราชนะช่วงหลัง ${pct(b.winRate)} อยู่นอกช่วงความเชื่อมั่นของช่วงแรก (${pct(a.ci.lo)}–${pct(a.ci.hi)})`);
  if (a.expectancy != null && b.expectancy != null) {
    if (a.expectancy > 0 && b.expectancy <= 0) why.push(`ช่วงแรกได้กำไร (${rr(a.expectancy)}) แต่ช่วงหลังไม่ได้ (${rr(b.expectancy)})`);
    else if (Math.abs(a.expectancy - b.expectancy) > 0.5) why.push(`ค่าเฉลี่ยต่อไม้ต่างกันมาก (${rr(a.expectancy)} vs ${rr(b.expectancy)})`);
  }
  return { flag: why.length > 0, why };
}

// ------------------------------------------------------------------ formatting (Thai UI, API)
export const pct = (v: number | null | undefined, d = 0): string => (v == null || !isFinite(v) ? '—' : (v * 100).toFixed(d) + '%');
export const rr = (v: number | null | undefined): string => (v == null || !isFinite(v) ? '—' : (v >= 0 ? '+' : '') + v.toFixed(2) + 'R');
export const pf = (v: number | null | undefined): string => (v == null ? '—' : v === Infinity ? '∞' : v.toFixed(2));
/** "55% (n=40, 95% CI 40–69%)" — the one way a win rate is shown */
export function wrText(wins: number, n: number): string {
  if (!n) return '— (n=0)';
  const ci = wilson(wins, n) as { lo: number; hi: number };
  return `${pct(wins / n)} (n=${n}, 95% CI ${pct(ci.lo)}–${pct(ci.hi)})${n < SMALL_N ? ' · ' + SMALL_TEXT : ''}`;
}
/** compact for tables: { wr, ci, small } */
export function wrCell(wins: number, n: number): { wr: string; ci: string; small: boolean } {
  const ci = wilson(wins, n);
  return { wr: n ? pct(wins / n) : '—', ci: ci ? `${pct(ci.lo)}–${pct(ci.hi)}` : '—', small: n < SMALL_N };
}
/** plain summary for the API / Claude */
export function summaryPayload(h: Honest) {
  const s = (x: Summary) => ({ n: x.n, winRate: x.winRate, ci95: x.ci, smallSample: x.small, expectancyR: x.expectancy, profitFactor: x.profitFactor === Infinity ? null : x.profitFactor, maxConsecLosses: x.maxConsecLosses, maxDrawdownR: x.maxDrawdown });
  return { beforeCosts: s(h.all.gross), afterCosts: s(h.all.net), inSample: s(h.is.net), outOfSample: s(h.oos.net), splitPct: h.splitPct, costs: h.costs, costPerTradeR: h.costR,
    possibleOverfit: h.overfit.flag, overfitReasons: h.overfit.why, disclaimer: DISCLAIMER };
}

/** trades from the analysis signals (entry at the signal bar's close, exit at TP2 / SL / time limit marked to the close) */
interface SigLike { idx: number; dir: 1 | -1; entry: number; sl: number; risk: number; setup: string; basis?: number; r2: { res: string; at: number | null } }
export function signalTrades(signals: readonly SigLike[], closes: readonly number[], rr2: number, maxBars: number): BtTrade[] {
  const out: BtTrade[] = [];
  for (const s of signals) {
    if (s.r2.res === 'open') continue;
    let r: number, exitIdx: number;
    if (s.r2.res === 'win') { r = rr2; exitIdx = s.r2.at as number; }
    else if (s.r2.res === 'loss') { r = -1; exitIdx = s.r2.at as number; }
    else { exitIdx = s.idx + maxBars; const cl = closes[exitIdx]; if (cl == null) continue; r = ((cl - s.entry) * s.dir) / s.risk; }
    out.push({ confirm: s.basis ?? s.idx, entryIdx: s.idx, exitIdx, dir: s.dir, entry: s.entry, sl: s.sl, risk: s.risk, r, res: s.r2.res as BtTrade['res'], key: s.setup });
  }
  return out;
}
