// Export / import of chart drawings as a portable JSON file.
// The chart works in "chart time" (UTC seconds shifted by the display timezone offset TZ); files store plain UTC
// seconds, so a file exported in Bangkok opens at the same candles in London. time 0 means "any time"
// (e.g. a horizontal line) and is never shifted.

export const FORMAT = 'price-tracker-drawings';
export const VERSION = 1;

export interface IoPoint { time: number; price: number }
/** the drawing fields this module needs; everything else is carried through unchanged */
export interface IoDrawing { id: number | string; type: string; pts: IoPoint[]; [extra: string]: unknown }

export interface DrawingsFile {
  format: typeof FORMAT;
  version: number;
  app: string;
  exportedAt: string;
  /** the symbol that was open when exporting */
  symbol: string;
  timeframe: string;
  /** the exporter's chart offset in seconds (informational: times in the file are already UTC) */
  tzOffset: number;
  /** drawings per symbol, times in UTC seconds */
  symbols: Record<string, IoDrawing[]>;
}

/** kinds this app can draw — imports of anything else are dropped */
export const KINDS = ['trend', 'ray', 'hline', 'vline', 'channel', 'fib', 'fibext', 'rect', 'brush', 'long', 'short', 'text', 'callout', 'arrowUp', 'arrowDown'] as const;

const shift = (d: IoDrawing, by: number): IoDrawing => ({ ...d, pts: d.pts.map((p) => ({ time: p.time ? p.time + by : 0, price: p.price })) });
/** chart time → UTC (drops drawings placed by other features, e.g. Claude/journal markers, unless keepAuto) */
export function toUtc(list: IoDrawing[], tz: number, keepAuto = false): IoDrawing[] {
  return list.filter((d) => keepAuto || (!d.claude && !d.by)).map((d) => shift(d, -tz));
}
/** UTC → chart time */
export function toChart(list: IoDrawing[], tz: number): IoDrawing[] { return list.map((d) => shift(d, tz)); }

export interface ExportOptions { symbols: Record<string, IoDrawing[]>; symbol: string; timeframe: string; tz: number; app: string; now?: Date }
export function makeFile(o: ExportOptions): DrawingsFile {
  const symbols: Record<string, IoDrawing[]> = {};
  for (const [s, list] of Object.entries(o.symbols)) { const u = toUtc(list || [], o.tz); if (u.length) symbols[s] = u; }
  return { format: FORMAT, version: VERSION, app: o.app, exportedAt: (o.now || new Date()).toISOString(), symbol: o.symbol, timeframe: o.timeframe, tzOffset: o.tz, symbols };
}
export const countDrawings = (f: Pick<DrawingsFile, 'symbols'>): number => Object.values(f.symbols).reduce((n, l) => n + l.length, 0);
export const fileName = (f: DrawingsFile): string => {
  const keys = Object.keys(f.symbols), tag = keys.length === 1 ? keys[0] : 'all-symbols';
  return `drawings-${tag.replace(/[^\w.-]+/g, '_')}-${f.exportedAt.slice(0, 10)}.json`;
};

export type ParseResult = { ok: true; file: DrawingsFile; dropped: number } | { ok: false; error: string };
const isNum = (v: unknown): v is number => typeof v === 'number' && isFinite(v);
/** validate a file's text. Unknown drawing kinds and malformed drawings are dropped (counted), not fatal. */
export function parseFile(text: string): ParseResult {
  let j: unknown;
  try { j = JSON.parse(text); } catch (_) { return { ok: false, error: 'ไฟล์ไม่ใช่ JSON' }; }
  const o = j as Partial<DrawingsFile>;
  if (!o || typeof o !== 'object' || o.format !== FORMAT) return { ok: false, error: 'ไม่ใช่ไฟล์เส้นของ Price Tracker' };
  if (!isNum(o.version) || o.version < 1) return { ok: false, error: 'ไฟล์ไม่มีเวอร์ชัน' };
  if (o.version > VERSION) return { ok: false, error: `ไฟล์มาจากแอปเวอร์ชันใหม่กว่า (รูปแบบ v${o.version}) — อัปเดตแอปก่อน` };
  if (!o.symbols || typeof o.symbols !== 'object' || Array.isArray(o.symbols)) return { ok: false, error: 'ไฟล์ไม่มีรายการเส้น' };
  let dropped = 0;
  const symbols: Record<string, IoDrawing[]> = {};
  for (const [s, list] of Object.entries(o.symbols)) {
    if (!Array.isArray(list)) { dropped++; continue; }
    const ok = list.filter((d: IoDrawing) => {
      const good = d && typeof d === 'object' && (KINDS as readonly string[]).includes(d.type) && Array.isArray(d.pts) && d.pts.length > 0
        && d.pts.every((p) => p && isNum(p.time) && isNum(p.price));
      if (!good) dropped++;
      return good;
    });
    if (ok.length) symbols[s] = ok;
  }
  return { ok: true, dropped, file: { format: FORMAT, version: o.version, app: String(o.app || ''), exportedAt: String(o.exportedAt || ''), symbol: String(o.symbol || ''), timeframe: String(o.timeframe || ''), tzOffset: isNum(o.tzOffset) ? o.tzOffset : 0, symbols } };
}

/** identity of a drawing for de-duplication: everything except its id */
const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v);
const sig = (d: IoDrawing): string => { const { id: _id, ...rest } = d; return JSON.stringify(canon(rest)); };
/** merge incoming drawings into existing ones: new ids, exact duplicates (same kind/points/style) skipped */
export function merge(existing: IoDrawing[], incoming: IoDrawing[], newId: () => number | string): { list: IoDrawing[]; added: number; skipped: number } {
  const seen = new Set(existing.map(sig)); const list = existing.slice(); let added = 0, skipped = 0;
  for (const d of incoming) {
    const s = sig(d); if (seen.has(s)) { skipped++; continue; }
    seen.add(s); list.push({ ...d, id: newId() }); added++;
  }
  return { list, added, skipped };
}
/** pick which drawings of a file go onto `symbol`: its own entry, else (on request) the file's main symbol / the only one */
export function forSymbol(f: DrawingsFile, symbol: string, anyway = false): IoDrawing[] | null {
  const k = Object.keys(f.symbols).find((s) => s.toUpperCase() === symbol.toUpperCase());
  if (k) return f.symbols[k];
  if (!anyway) return null;
  return f.symbols[f.symbol] || Object.values(f.symbols)[0] || [];
}
