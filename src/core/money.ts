// Money math for the user's own MT5 positions (pure, no DOM): formatting with currency, value of a price move,
// P/L at SL / TP, break-even of several positions, account totals and cent (USC) accounts.
// READ-ONLY information — nothing here places or changes an order.

export interface MoneyPosition {
  s: string; side: 'buy' | 'sell'; vol: number; open: number; sl?: number; tp?: number; price?: number;
  profit?: number; swap?: number;
  /** EA ≥ 1.04: digits, tick value (account currency per tick per 1.0 lot), tick size, contract size */
  dg?: number; tv?: number; tsz?: number; cs?: number;
}
export interface MoneyAccount { currency?: string; balance?: number; equity?: number; margin?: number; free?: number; leverage?: number; demo?: boolean; credit?: number }

const num = (x: unknown): number | null => (typeof x === 'number' && isFinite(x) ? x : typeof x === 'string' && x !== '' && isFinite(+x) ? +x : null);
const dir = (p: { side: string }): number => (p.side === 'sell' ? -1 : 1);

// ------------------------------------------------------------ currency + formatting
/** Cent account: currency USC (brokers also write USc / US cent) or a cent symbol suffix. */
export const isCentCurrency = (cur?: string | null): boolean => /^us[ c]?c(ent)?$/i.test(String(cur || '').trim()) || /cent/i.test(String(cur || ''));
export const CENT = 100;

export interface FmtOpts { sign?: boolean; dp?: number }
/** "+$1,234.56" · "−12.30 USC" · "+5.00 EUR" · "—" for missing values. `sign:false` → no "+" on positives. */
export function fmtMoney(v: unknown, cur?: string | null, o: FmtOpts = {}): string {
  const n = num(v); if (n == null) return '—';
  const dp = o.dp ?? 2, c = String(cur || 'USD').toUpperCase();
  const a = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
  const s = n < 0 && Math.abs(n) >= 0.5 * 10 ** -dp ? '−' : n > 0 && o.sign !== false && Math.abs(n) >= 0.5 * 10 ** -dp ? '+' : '';
  if (c === 'USD') return `${s}$${a}`;
  return `${s}${a} ${isCentCurrency(c) ? 'USC' : c}`;
}
/** USD equivalent shown next to cent amounts ("≈ $12.34"); '' for other currencies. */
export function usdEquivalent(v: unknown, cur?: string | null, o: FmtOpts = {}): string {
  const n = num(v); if (n == null || !isCentCurrency(cur)) return '';
  return '≈ ' + fmtMoney(n / CENT, 'USD', o);
}
/** Money and, for cent accounts, its USD equivalent: "−1,930.00 USC (≈ −$19.30)". */
export const fmtMoneyFull = (v: unknown, cur?: string | null, o: FmtOpts = {}): string => {
  const eq = usdEquivalent(v, cur, o);
  return fmtMoney(v, cur, o) + (eq ? ` (${eq})` : '');
};
export const signCls = (v: unknown): '' | 'up' | 'down' => { const n = num(v); return n == null || Math.abs(n) < 0.005 ? '' : n > 0 ? 'up' : 'down'; };
export const fmtPct = (v: unknown, dp = 1): string => { const n = num(v); return n == null ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(dp) + '%'; };

// ------------------------------------------------------------ value of a price move
/** Typical contract size per 1.0 lot (fallback when the EA doesn't send it). */
export function contractSize(sym: string): number {
  const s = String(sym || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6);
  if (/^XAU/.test(s)) return 100;
  if (/^XAG/.test(s)) return 5000;
  if (/^(XPT|XPD)/.test(s)) return 100;
  if (/^(BTC|ETH|SOL|LTC|XRP|BNB|ADA|DOGE)/.test(s)) return 1;
  if (/^[A-Z]{6}$/.test(s)) return 100000;
  return 1;
}
/** Quote currency of a symbol ("XAUUSDbrex." → USD, "EURJPY" → JPY); null when unknown. */
export const quoteCurrency = (sym: string): string | null => { const s = String(sym || '').toUpperCase().replace(/[^A-Z]/g, ''); return s.length >= 6 ? s.slice(3, 6) : null; };

/**
 * Account money for a 1.0 price move on 1.0 lot of this position's symbol. In order of trust:
 *  1. EA tick value / tick size (the broker's own numbers, already in the account currency)
 *  2. derived from the position's live profit: profit ÷ (distance × lots)
 *  3. contract size × quote→account rate (`quoteRate`, 1 for ???USD symbols on a USD/USC account)
 */
export function valuePerUnit(p: MoneyPosition, quoteRate?: number | null): number | null {
  const tv = num(p.tv), tsz = num(p.tsz);
  if (tv && tsz && tv > 0 && tsz > 0) return tv / tsz;
  const price = num(p.price), profit = num(p.profit), vol = num(p.vol), open = num(p.open);
  if (price != null && profit != null && vol && open != null) {
    const d = (price - open) * dir(p) * vol;
    if (Math.abs(price - open) > 1e-9 && Math.abs(profit) > 0.004) { const v = profit / d; if (isFinite(v) && v > 0) return v; }
  }
  const cs = num(p.cs) || contractSize(p.s);
  const rate = quoteRate != null ? quoteRate : quoteCurrency(p.s) === 'USD' ? 1 : null;
  return rate == null ? null : cs * rate;
}
/** P/L of the position if the price were `price` (account currency, swap not included). */
export function pnlAt(p: MoneyPosition, price: number, vpu: number | null = valuePerUnit(p)): number | null {
  const open = num(p.open), vol = num(p.vol);
  if (vpu == null || open == null || !vol || !(price > 0)) return null;
  return (price - open) * dir(p) * vol * vpu;
}
/** Money at the stop loss (usually negative); null when there is no SL. */
export const riskAtSL = (p: MoneyPosition, vpu: number | null = valuePerUnit(p)): number | null => (num(p.sl) ? pnlAt(p, p.sl as number, vpu) : null);
/** Money at the take profit; null when there is no TP. */
export const rewardAtTP = (p: MoneyPosition, vpu: number | null = valuePerUnit(p)): number | null => (num(p.tp) ? pnlAt(p, p.tp as number, vpu) : null);
/** Floating P/L as MT5 counts it (profit + swap). */
export const floating = (p: MoneyPosition): number => (num(p.profit) || 0) + (num(p.swap) || 0);
/** Price distance in broker points ("points" = 10^-digits). */
export function points(a: number, b: number, digits?: number): number | null {
  if (!(a > 0) || !(b > 0)) return null;
  const dg = digits != null && isFinite(digits) ? digits : decimals(a);
  return Math.round(Math.abs(a - b) * 10 ** dg);
}
const decimals = (x: number): number => { const s = String(x); const i = s.indexOf('.'); return i < 0 ? 0 : Math.min(8, s.length - i - 1); };

// ------------------------------------------------------------ several positions on one symbol
export interface Aggregate { n: number; lots: number; netLots: number; side: 'buy' | 'sell' | 'flat'; be: number | null; floating: number }
/** Totals for one symbol; `be` = break-even price of all positions together (works for hedged buy+sell). */
export function aggregate(list: MoneyPosition[]): Aggregate {
  const lots = list.reduce((s, p) => s + (num(p.vol) || 0), 0);
  const net = list.reduce((s, p) => s + dir(p) * (num(p.vol) || 0), 0);
  const w = list.reduce((s, p) => s + dir(p) * (num(p.vol) || 0) * (num(p.open) || 0), 0);
  const fl = list.reduce((s, p) => s + floating(p), 0);
  const r = (x: number) => Math.round(x * 100) / 100;
  return { n: list.length, lots: r(lots), netLots: r(Math.abs(net)), side: Math.abs(net) < 1e-9 ? 'flat' : net > 0 ? 'buy' : 'sell', be: Math.abs(net) < 1e-9 ? null : w / net, floating: fl };
}

// ------------------------------------------------------------ account totals
export interface AccountTotals {
  currency: string; balance: number | null; equity: number | null; floating: number;
  margin: number | null; free: number | null; marginLevel: number | null;
  /** broker credit / bonus (0 when none or EA < 1.06). Part of equity, NOT of balance; every % of balance keeps using balance only */
  credit: number;
  /** sum of money at SL over positions that have one (negative = loss) */
  risk: number; riskPct: number | null;
  /** sum of money at TP over positions that have one */
  reward: number;
  noSL: number; noTP: number; unknownValue: number;
}
/** Broker credit / bonus of an account: a finite number, else 0 (old EA, missing field). */
export const creditOf = (a: { credit?: unknown } | null | undefined): number => num(a && a.credit) || 0;
/** Equity without credit = the user's own money (floating P/L included). */
export const realEquity = (a: MoneyAccount | null | undefined): number | null => { const e = num(a && a.equity); return e == null ? null : e - creditOf(a); };
export function accountTotals(acct: MoneyAccount | null | undefined, positions: MoneyPosition[], rate?: (p: MoneyPosition) => number | null): AccountTotals {
  const a = acct || {};
  const bal = num(a.balance), eq = num(a.equity), mg = num(a.margin), fr = num(a.free);
  let risk = 0, reward = 0, noSL = 0, noTP = 0, unknownValue = 0, fl = 0;
  for (const p of positions || []) {
    fl += floating(p);
    const v = valuePerUnit(p, rate ? rate(p) : undefined);
    if (v == null) unknownValue++;
    const rs = riskAtSL(p, v), rw = rewardAtTP(p, v);
    if (!num(p.sl)) noSL++; else if (rs != null) risk += rs;
    if (!num(p.tp)) noTP++; else if (rw != null) reward += rw;
  }
  return {
    currency: a.currency || 'USD', balance: bal, equity: eq, floating: fl, credit: creditOf(a),
    margin: mg, free: fr, marginLevel: mg && eq != null ? (eq / mg) * 100 : null,
    risk, riskPct: bal ? (risk / bal) * 100 : null, reward, noSL, noTP, unknownValue,
  };
}

/** Realized P/L of deals in [from, to): closing deals' profit + commission + swap, plus opening commissions. Deposits/withdrawals excluded. */
export function realized(deals: { side: string; entry: string; profit: number; commission: number; swap: number; time: number }[], from = -Infinity, to = Infinity): number {
  let s = 0;
  for (const d of deals || []) {
    if (d.side === 'balance' || d.time < from || d.time >= to) continue;
    if (d.entry === 'in') s += num(d.commission) || 0;
    else s += (num(d.profit) || 0) + (num(d.commission) || 0) + (num(d.swap) || 0);
  }
  return s;
}

// ------------------------------------------------------------ several accounts ("all accounts" view)
export interface AccountMoney { id?: string; currency?: string | null; balance?: number | null; equity?: number | null; floating?: number | null; margin?: number | null; free?: number | null; credit?: number | null; positions?: number }
export interface CurrencyTotal {
  /** USD also holds the cent (USC) accounts converted ÷ 100; every other currency stays on its own */
  currency: string; balance: number; equity: number; floating: number; margin: number; free: number;
  /** only present when some account has credit / bonus (so totals of ordinary accounts keep their shape) */
  credit?: number;
  accounts: number; positions: number;
  /** how many of `accounts` were USC accounts converted to USD */
  fromCent: number;
}
/** Totals over several MT5 accounts, one line per currency. Cent accounts (USC) are converted to USD (1 USD = 100 USC,
 *  exact); other currencies are NOT converted (no invented FX rates) — they get their own line. USD first. */
export function combineAccounts(list: AccountMoney[]): CurrencyTotal[] {
  const by = new Map<string, CurrencyTotal>();
  for (const a of list || []) {
    const raw = String(a.currency || '').trim().toUpperCase(); if (!raw) continue;
    const cent = isCentCurrency(raw), cur = cent ? 'USD' : raw, k = cent ? 1 / CENT : 1;
    let t = by.get(cur);
    if (!t) { t = { currency: cur, balance: 0, equity: 0, floating: 0, margin: 0, free: 0, accounts: 0, positions: 0, fromCent: 0 }; by.set(cur, t); }
    t.balance += (num(a.balance) || 0) * k; t.equity += (num(a.equity) ?? num(a.balance) ?? 0) * k; t.floating += (num(a.floating) || 0) * k;
    t.margin += (num(a.margin) || 0) * k; t.free += (num(a.free) || 0) * k; if (num(a.credit)) t.credit = (t.credit || 0) + (num(a.credit) as number) * k;
    t.accounts++; t.positions += a.positions || 0; if (cent) t.fromCent++;
  }
  const r2 = (x: number): number => Math.round(x * 100) / 100;
  return [...by.values()].map((t) => ({ ...t, balance: r2(t.balance), equity: r2(t.equity), floating: r2(t.floating), margin: r2(t.margin), free: r2(t.free), ...(t.credit ? { credit: r2(t.credit) } : {}) }))
    .sort((a, b) => (a.currency === 'USD' ? -1 : b.currency === 'USD' ? 1 : a.currency.localeCompare(b.currency)));
}
