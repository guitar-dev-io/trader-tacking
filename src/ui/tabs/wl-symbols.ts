// Watchlist names vs broker (MT5) names, for display only. The watchlist keeps generic upper-case names
// (XAUUSD); MT5 names are case-sensitive and often carry a suffix (XAUUSDbrex.). The main process maps each
// watchlist name to its MT5 name (src/main/mt5.ts resolve) — the same rule is repeated here so the renderer can
// tell that "XAUUSD" and "XAUUSDBREX." are one broker symbol (one row, no duplicate add) and show one name everywhere.

/** the MT5 name a watchlist name resolves to (same rule as resolve() in src/main/mt5.ts); the name itself without a list */
export function brokerOf(sym: string, list: readonly string[]): string {
  const s = String(sym || '');
  if (!list.length || list.includes(s)) return s;
  const up = s.toUpperCase(), ci = list.find((x) => x.toUpperCase() === up);
  if (ci) return ci;
  const base = up.replace(/[^A-Z0-9]/g, '');
  const pre = list.filter((x) => x.toUpperCase().replace(/[^A-Z0-9]/g, '').startsWith(base)).sort((a, b) => a.length - b.length);
  return pre[0] || s;
}
const key = (sym: string, list: readonly string[]): string => brokerOf(sym, list).toUpperCase();

/** the watchlist entry that already points at the same broker symbol as `sym` (null when none) */
export function sameAs(sym: string, symbols: readonly string[], list: readonly string[]): string | null {
  const k = key(sym, list);
  return symbols.find((x) => key(x, list) === k) || null;
}

export interface WlGroup { name: string; broker: string; members: string[] }
/** watchlist rows: entries that resolve to one broker symbol become one row (the first entry names it) */
export function groupSymbols(symbols: readonly string[], list: readonly string[]): WlGroup[] {
  const out: WlGroup[] = [], by = new Map<string, WlGroup>();
  for (const s of symbols) {
    const k = key(s, list), g = by.get(k);
    if (g) g.members.push(s);
    else { const n = { name: s, broker: brokerOf(s, list), members: [s] }; by.set(k, n); out.push(n); }
  }
  return out;
}

/** one display everywhere: the watchlist name for this broker symbol (plus the broker name when it differs) */
export function symLabel(sym: string, symbols: readonly string[], list: readonly string[]): { name: string; broker: string } {
  const b = brokerOf(sym, list), w = sameAs(sym, symbols, list);
  const name = w || (b !== sym && b.toUpperCase() === sym.toUpperCase() ? b : sym);
  return { name, broker: b !== name ? b : '' };
}
