// Trade actions (app → MT5 EA ≥ 1.10, cap 'trade'): close / cancel / change SL-TP / open, one or many at once.
// Pure: no Electron, no sockets. The renderer validates before it shows the confirmation, the main process validates again
// (never trust the window) and the EA checks a third time with its own limits — this file is the single definition of the rules.
//
// Wire format (app → EA, one line per order, fields split by "|"; text fields are %-escaped like the drawing lines):
//   TRADE|rid|CLOSE|ticket|vol                              close a position (vol 0 = all, else a partial close)
//   TRADE|rid|CANCEL|ticket                                 delete a pending order
//   TRADE|rid|MODIFY|ticket|sl|tp                           change SL / TP of a position or a pending order (0 = clear)
//   TRADE|rid|OPEN|sym|side|type|vol|price|sl|tp|comment    market / limit / stop order (price 0 for market)
// EA → app: {"t":"trade","id":rid,"ok":bool,"ticket":N,"code":retcode,"msg":"…"} — exactly one reply per line.
import { enc } from './mt5-drawings';
import type { PendingOrder, Position } from './mt5-protocol';
/** EA hello capability: the EA understands TRADE (build ≥ 110) */
export const TRADE_CAP = 'trade';
/** hard limits chosen by the user: lots per order and orders per bulk call */
export const MAX_LOTS = 10;
export const MAX_BATCH = 20;
export const LOT_STEP = 0.01;
/** MT5 allows 31 characters in an order comment */
export const MAX_COMMENT = 31;
/** Version of the rules the user must accept before trading can be switched on. Raise it when the text changes: everyone has to accept again. */
export const TERMS_VERSION = 1;
/** The rules screen (one paragraph per entry). Shown before the enable switch; the main process refuses to send anything until the current version is accepted. */
export const TRADE_TERMS: readonly string[] = [
  'แอปนี้เป็นเพียงเครื่องมือสำหรับส่งคำสั่งตามการตัดสินใจของคุณเองไปยังบัญชี MT5 ของคุณ',
  'แอปไม่ให้คำแนะนำการลงทุน ไม่ให้สัญญาณซื้อขาย และไม่ได้สั่งออเดอร์เองโดยที่คุณไม่ได้ยืนยัน',
  'คุณเป็นผู้รับผิดชอบเพียงผู้เดียวต่อทุกออเดอร์ที่ส่งและผลขาดทุนที่เกิดขึ้น รวมถึงความผิดพลาดจากการตั้งค่า ราคาที่ล่าช้า การขยับของราคา (slippage) หรือการเชื่อมต่อขัดข้อง',
  'ค่าเริ่มต้นคือปิดการส่งออเดอร์และใช้ได้กับบัญชีทดลองเท่านั้น ควรทดลองกับบัญชีเดโมก่อนเสมอ',
];
/** the short version of the rules: next to the order ticket and in the README */
export const TRADE_NOTICE = 'เครื่องมือส่งคำสั่งตามการตัดสินใจของคุณเท่านั้น ไม่ใช่คำแนะนำหรือสัญญาณ — คุณรับผิดชอบทุกออเดอร์และผลขาดทุนเอง';
export type Side = 'buy' | 'sell';
export type OpenType = 'market' | 'limit' | 'stop';
/** `key` ties a result back to its row in the UI; defaults to the ticket (or "#<index>" for new orders). */
interface Base { key?: string }
export interface CloseItem extends Base { op: 'close'; ticket: number; /** lots to close; 0 / absent = the whole position */ vol?: number; /** the position's volume when known: a partial close cannot exceed it */ posVol?: number }
export interface CancelItem extends Base { op: 'cancel'; ticket: number }
/** `ref` = the price SL / TP are compared with: the current price of a position, the order price of a pending order. `side` is that order's direction. */
export interface ModifyItem extends Base { op: 'modify'; ticket: number; side: Side; ref: number; sl: number; tp: number }
/** `ref` = current market price on the order's side (ask for buy, bid for sell); lets limit / stop be checked against the market. */
export interface OpenItem extends Base { op: 'open'; symbol: string; side: Side; type: OpenType; vol: number; /** 0 for market */ price: number; sl: number; tp: number; comment?: string; ref?: number }
export type TradeItem = CloseItem | CancelItem | ModifyItem | OpenItem;
export interface TradeResult { key: string; ok: boolean; ticket?: number; error?: string; /** no reply from the EA: the order may or may not have been executed */ unknown?: boolean }
export interface BatchCheck { ok: boolean; /** batch-level problem (empty, too many, duplicate ticket) */ error?: string; /** per item: null = fine, else the reason */ errors: (string | null)[] }
export const supportsTrade = (caps: readonly string[] | null | undefined): boolean => !!caps && caps.includes(TRADE_CAP);
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const isSide = (s: unknown): s is Side => s === 'buy' || s === 'sell';
/** lots are a multiple of 0.01 (compared in hundredths: 0.07 * 100 is 7.000000000000001) */
const onStep = (v: number): boolean => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
export const itemKey = (it: TradeItem, i: number): string => (typeof it.key === 'string' && it.key ? it.key : 'ticket' in it ? String(it.ticket) : '#' + i);
function checkVol(v: unknown, what = 'ปริมาณ'): string | null {
  if (!finite(v) || v <= 0) return `${what}ต้องมากกว่า 0`;
  if (v > MAX_LOTS) return `${what}เกิน ${MAX_LOTS} lot ต่อออเดอร์`;
  if (!onStep(v)) return `${what}ต้องเป็นหน่วยละ ${LOT_STEP} lot`;
  return null;
}
const checkTicket = (t: unknown): string | null => (!Number.isInteger(t) || (t as number) <= 0 ? 'หมายเลข ticket ไม่ถูกต้อง' : null);
/** SL / TP of one order against its reference price; 0 = no SL / TP. BUY: SL < ref < TP, SELL: TP < ref < SL. */
export function checkSltp(side: Side, ref: number, sl: number, tp: number): string | null {
  if (!finite(sl) || !finite(tp) || sl < 0 || tp < 0) return 'SL/TP ต้องเป็นราคาที่มากกว่าหรือเท่ากับ 0 (0 = ไม่ตั้ง)';
  if (!finite(ref) || ref <= 0) return 'ไม่มีราคาอ้างอิงสำหรับตรวจ SL/TP';
  if (side === 'buy') {
    if (sl > 0 && sl >= ref) return 'ออเดอร์ซื้อ: SL ต้องต่ำกว่าราคา';
    if (tp > 0 && tp <= ref) return 'ออเดอร์ซื้อ: TP ต้องสูงกว่าราคา';
  } else {
    if (sl > 0 && sl <= ref) return 'ออเดอร์ขาย: SL ต้องสูงกว่าราคา';
    if (tp > 0 && tp >= ref) return 'ออเดอร์ขาย: TP ต้องต่ำกว่าราคา';
  }
  return null;
}
/** The reason one order cannot be sent, or null. Checks only what the item itself carries (no account state). */
export function validateItem(it: TradeItem): string | null {
  if (!it || typeof it !== 'object') return 'ข้อมูลออเดอร์ไม่ถูกต้อง';
  switch (it.op) {
    case 'close': {
      const t = checkTicket(it.ticket); if (t) return t;
      if (it.vol == null || it.vol === 0) return finite(it.posVol) && it.posVol > MAX_LOTS ? `position เกิน ${MAX_LOTS} lot: ปิดทีละส่วน (ระบุปริมาณไม่เกิน ${MAX_LOTS} lot)` : null;
      const v = checkVol(it.vol, 'ปริมาณที่ปิด'); if (v) return v;
      if (finite(it.posVol) && it.vol > it.posVol + 1e-9) return 'ปิดได้ไม่เกินขนาดของ position';
      return null;
    }
    case 'cancel': return checkTicket(it.ticket);
    case 'modify': {
      const t = checkTicket(it.ticket); if (t) return t;
      if (!isSide(it.side)) return 'ทิศทางไม่ถูกต้อง';
      return checkSltp(it.side, it.ref, it.sl, it.tp);
    }
    case 'open': {
      if (typeof it.symbol !== 'string' || !/^[^\s|%\u0000-\u001f]{1,40}$/.test(it.symbol)) return 'ชื่อ symbol ไม่ถูกต้อง';
      if (!isSide(it.side)) return 'ทิศทางไม่ถูกต้อง';
      if (it.type !== 'market' && it.type !== 'limit' && it.type !== 'stop') return 'ชนิดออเดอร์ไม่ถูกต้อง';
      const v = checkVol(it.vol); if (v) return v;
      if (it.comment != null && typeof it.comment !== 'string') return 'คอมเมนต์ไม่ถูกต้อง';
      const ref = finite(it.ref) && it.ref > 0 ? it.ref : 0;
      let entry = ref;
      if (it.type !== 'market') {   // a market order's price field is ignored (toWire sends 0)
        if (!finite(it.price) || it.price <= 0) return 'ต้องระบุราคาของออเดอร์ที่รอ';
        entry = it.price;
        // limit buys below / stop buys above the market (and the mirror for sells): the broker rejects the wrong side
        if (ref) {
          const below = (it.side === 'buy') === (it.type === 'limit');   // buy limit and sell stop wait below the market
          if (below && it.price >= ref) return it.side === 'buy' ? 'Buy Limit ต้องตั้งต่ำกว่าราคาตลาด' : 'Sell Stop ต้องตั้งต่ำกว่าราคาตลาด';
          if (!below && it.price <= ref) return it.side === 'buy' ? 'Buy Stop ต้องตั้งสูงกว่าราคาตลาด' : 'Sell Limit ต้องตั้งสูงกว่าราคาตลาด';
        }
      }
      if (!finite(it.sl) || !finite(it.tp) || it.sl < 0 || it.tp < 0) return 'SL/TP ต้องเป็นราคาที่มากกว่าหรือเท่ากับ 0 (0 = ไม่ตั้ง)';
      // market order without a reference price: only the EA can compare SL / TP with the live price
      if ((it.sl > 0 || it.tp > 0) && entry > 0) return checkSltp(it.side, entry, it.sl, it.tp);
      return null;
    }
    default: return 'ชนิดคำสั่งไม่ถูกต้อง';
  }
}
/** Validate a whole bulk call: 1..MAX_BATCH orders, every order valid, no ticket used twice. */
export function validateBatch(items: readonly TradeItem[]): BatchCheck {
  if (!Array.isArray(items) || !items.length) return { ok: false, error: 'ไม่มีออเดอร์ที่จะส่ง', errors: [] };
  if (items.length > MAX_BATCH) return { ok: false, error: `ส่งได้ไม่เกิน ${MAX_BATCH} ออเดอร์ต่อครั้ง`, errors: items.map(() => null) };
  const seen = new Set<number>(), errors = items.map((it): string | null => {
    const e = validateItem(it); if (e) return e;
    if ('ticket' in it) { if (seen.has(it.ticket)) return 'ticket ซ้ำในรายการเดียวกัน'; seen.add(it.ticket); }
    return null;
  });
  const bad = errors.filter(Boolean).length;
  return bad ? { ok: false, error: `${bad} ออเดอร์ไม่ผ่านการตรวจ`, errors } : { ok: true, errors };
}
const num = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(8).replace(/0+$/, '').replace(/\.$/, ''));
/** a comment that fits one wire field: no control characters, at most 31 characters, "|" and "%" escaped */
const comment = (s: string | undefined): string => enc(String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, MAX_COMMENT));
/** One order → the TRADE line. Call validateItem first; this only formats (and escapes) — it never repairs a bad item. */
export function toWire(rid: number | string, it: TradeItem): string {
  const head = `TRADE|${rid}|`;
  switch (it.op) {
    case 'close': return `${head}CLOSE|${it.ticket}|${num(it.vol || 0)}`;
    case 'cancel': return `${head}CANCEL|${it.ticket}`;
    case 'modify': return `${head}MODIFY|${it.ticket}|${num(it.sl)}|${num(it.tp)}`;
    case 'open': return `${head}OPEN|${enc(it.symbol)}|${it.side}|${it.type}|${num(it.vol)}|${num(it.type === 'market' ? 0 : it.price)}|${num(it.sl)}|${num(it.tp)}|${comment(it.comment)}`;
  }
}
export interface TradeSummary { total: number; ok: number; failed: number; /** replies that never came: check the order list in MT5 */ unknown: number }
export function summarise(results: readonly TradeResult[]): TradeSummary {
  const ok = results.filter((r) => r.ok).length, unknown = results.filter((r) => !r.ok && r.unknown).length;
  return { total: results.length, ok, failed: results.length - ok - unknown, unknown };
}
/** order type of the positions snapshot ("buy_limit", "sell_stop", …) → its direction */
const sideOfOrder = (type: string): Side | null => (/^buy/.test(type) ? 'buy' : /^sell/.test(type) ? 'sell' : null);
/**
 * Replace what the window claims about existing tickets with what the account really has (the latest positions snapshot):
 * a close cannot exceed the position, SL / TP are checked against the position's current price (or the pending order's price)
 * on the position's real side. Unknown tickets get an error. No snapshot → items pass through (the EA re-checks anyway).
 */
export function bindToSnapshot(items: readonly TradeItem[], snap: { positions: readonly Position[]; orders: readonly PendingOrder[] } | null): { items: TradeItem[]; errors: (string | null)[] } {
  const errors: (string | null)[] = items.map(() => null);
  if (!snap) return { items: [...items], errors };
  const pos = new Map(snap.positions.map((p) => [p.ticket, p])), ord = new Map(snap.orders.map((o) => [o.ticket, o]));
  const out = items.map((it, i): TradeItem => {
    if (!it || typeof it !== 'object') return it;
    if (it.op === 'close') {
      const p = pos.get(it.ticket);
      if (!p) { errors[i] = 'ไม่พบ position นี้ในบัญชี (อาจถูกปิดไปแล้ว)'; return it; }
      return { ...it, posVol: p.vol };
    }
    if (it.op === 'cancel') { if (!ord.has(it.ticket)) errors[i] = 'ไม่พบออเดอร์ที่รอนี้ในบัญชี'; return it; }
    if (it.op === 'modify') {
      const p = pos.get(it.ticket), o = ord.get(it.ticket), side = p ? p.side : o ? sideOfOrder(o.type) : null;
      if (!side) { errors[i] = 'ไม่พบ ticket นี้ในบัญชี'; return it; }
      return { ...it, side, ref: p ? p.price : (o as PendingOrder).price };
    }
    return it;
  });
  return { items: out, errors };
}
/** Lots already open (positions + pending orders) plus the lots of every new order in `items` must stay within `max` (0 = no limit).
 *  Returns one reason per item (null = fine): the new orders that would cross the line, counted in the order given. */
export function checkExposure(items: readonly TradeItem[], snap: { positions: readonly Position[]; orders: readonly PendingOrder[] } | null, max: number): (string | null)[] {
  const out: (string | null)[] = items.map(() => null);
  if (!(max > 0)) return out;
  let total = snap ? snap.positions.reduce((a, p) => a + p.vol, 0) + snap.orders.reduce((a, o) => a + o.vol, 0) : 0;
  items.forEach((it, i) => {
    if (it && it.op === 'open' && finite(it.vol)) {
      total += it.vol;
      if (total > max + 1e-9) out[i] = `รวมแล้วเกินวงเงินรวมที่ตั้งไว้ ${max} lot (เปิดอยู่ + ออเดอร์นี้ = ${Math.round(total * 100) / 100} lot)`;
    }
  });
  return out;
}
