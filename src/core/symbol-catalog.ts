// The broker's symbol list (EA ≥ 1.09, SYMS) and the search the symbol picker uses. Pure: no main / renderer imports.
/** One symbol the MT5 account offers: name (case-sensitive, as the broker spells it), description, MT5 path (e.g. Metals\XAUUSD) */
export interface CatalogEntry { s: string; d?: string; p?: string }
/** `broker` = full list from the EA, `marketwatch` = old EA: only the Market Watch names, `none` = not connected */
export interface SymbolCatalog { from: 'broker' | 'marketwatch' | 'none'; list: CatalogEntry[] }

const cut = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Parse the EA's rows [[name, description, path], ...]; rows without a name are dropped. */
export function fromWire(list: unknown): CatalogEntry[] {
  if (!Array.isArray(list)) return [];
  const out: CatalogEntry[] = [];
  for (const row of list) {
    if (!Array.isArray(row)) continue;
    const s = cut(row[0], 64);
    if (!s) continue;
    const d = cut(row[1], 128), p = cut(row[2], 160);
    out.push({ s, ...(d ? { d } : {}), ...(p ? { p } : {}) });
  }
  return out;
}

/** First folder of the MT5 path (Metals\XAGUSD → Metals); '' when the path has no folder. */
export function groupOf(e: CatalogEntry): string {
  const parts = (e.p || '').split(/[/\\]/).filter(Boolean);
  return parts.length >= 2 ? parts[0] : '';
}

const OIL = ['OIL', 'WTI', 'BRENT', 'XTI', 'XBR', 'CRUDE'], USD = ['USDX', 'DXY', 'DOLLAR INDEX', 'USD'], SILVER = ['XAG', 'SILVER'], GOLD = ['XAU', 'GOLD'];
/** search words (lower-case, Thai or English) → the terms brokers use in names / descriptions */
export const ALIASES: Record<string, string[]> = {
  'น้ำมัน': OIL, oil: OIL,
  'ดอลลาร์': USD, 'ดอลล่าร์': USD, dollar: USD,
  'เงิน': SILVER, silver: SILVER,
  'ทอง': GOLD, 'ทองคำ': GOLD, gold: GOLD,
};
/** quick-pick buttons for the symbol picker */
export const QUICK: { label: string; q: string }[] = [
  { label: 'น้ำมัน', q: 'น้ำมัน' }, { label: 'ดอลลาร์', q: 'ดอลลาร์' }, { label: 'เงิน (Silver)', q: 'เงิน' }, { label: 'ทองคำ', q: 'ทอง' },
];

/** Search the catalog: exact name > name prefix > name (without a lower-case broker suffix) contains > description / path contains. Empty query → first `limit` in broker order. */
export function searchCatalog(list: CatalogEntry[], query: string, limit = 50): CatalogEntry[] {
  const q = (query || '').trim();
  if (!q) return list.slice(0, limit);
  const terms = (ALIASES[q.toLowerCase()] || [q]).map((t) => t.toUpperCase());
  const hits: { e: CatalogEntry; score: number; i: number }[] = [];
  list.forEach((e, i) => {
    // "contains" ignores a lower-case broker suffix (USDXbrex. would otherwise contain XBR = Brent), in the name and
    // in the path's last segment (Indices\USDXbrex. ends in the full symbol name)
    const strip = (v: string) => v.replace(/[a-z][a-z0-9._#-]*$/, '') || v;
    const name = e.s.toUpperCase(), base = strip(e.s).toUpperCase();
    const d = (e.d || '').toUpperCase(), p = (e.p || '').replace(/[^/\\]+$/, strip).toUpperCase();
    let score = 0;
    for (const t of terms) {
      const long = t.length >= 3;
      const sc = name === t ? 100 : name.startsWith(t) ? 80 : long && base.includes(t) ? 60 : long && (d.includes(t) || p.includes(t)) ? 40 : 0;
      if (sc > score) score = sc;
    }
    if (score > 0) hits.push({ e, score, i });
  });
  hits.sort((a, b) => b.score - a.score || a.e.s.length - b.e.s.length || a.i - b.i);
  return hits.slice(0, limit).map((h) => h.e);
}
