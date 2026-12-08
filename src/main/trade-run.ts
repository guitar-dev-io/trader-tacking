// The gate between the window's "send these orders" request and the MT5 links. Pure of Electron so tests/unit can run it
// with fake bridges: the renderer is never trusted — every request is validated again here, refused unless the user switched
// trading on, and refused for a real-money account unless "live" is on too.
import log from './logger';
import { TERMS_VERSION, bindToSnapshot, checkExposure, itemKey, validateBatch } from '../core/mt5-trade';
import type { TradeItem } from '../core/mt5-trade';
import type { Bridge } from './mt5';
import type { TradeAccountResult, TradeReply, TradeRequest } from './ipc';
import type { TradingSettings } from './types';
export interface TradeDeps {
  trading: TradingSettings;
  /** accounts that are enabled in the app (id + nickname) */
  accounts: { id: string; nickname: string }[];
  bridgeOf(id: string): Bridge | undefined;
}
const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e));
/** Normalise the untrusted payload: only the fields of the known item shapes survive, numbers stay numbers. */
export function cleanItems(raw: unknown): TradeItem[] {
  if (!Array.isArray(raw)) return [];
  const n = (v: unknown): number => (typeof v === 'number' ? v : NaN);
  return raw.map((r): TradeItem => {
    const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>, key = typeof o.key === 'string' ? { key: o.key.slice(0, 60) } : {};
    switch (o.op) {
      case 'close': return { op: 'close', ticket: n(o.ticket), vol: o.vol == null ? 0 : n(o.vol), ...key };
      case 'cancel': return { op: 'cancel', ticket: n(o.ticket), ...key };
      case 'modify': return { op: 'modify', ticket: n(o.ticket), side: o.side as 'buy', ref: n(o.ref), sl: n(o.sl), tp: n(o.tp), ...key };
      case 'open': return { op: 'open', symbol: String(o.symbol ?? ''), side: o.side as 'buy', type: o.type as 'market', vol: n(o.vol), price: o.price == null ? 0 : n(o.price), sl: o.sl == null ? 0 : n(o.sl), tp: o.tp == null ? 0 : n(o.tp), ...(typeof o.comment === 'string' ? { comment: o.comment } : {}), ...(o.ref != null ? { ref: n(o.ref) } : {}), ...key };
      default: return { op: 'bad' } as unknown as TradeItem;   // validateItem rejects it
    }
  });
}
export async function runTrade(req: TradeRequest | undefined, deps: TradeDeps): Promise<TradeReply> {
  const ids = Array.isArray(req?.accounts) ? [...new Set(req.accounts.filter((a): a is string => typeof a === 'string' && !!a))] : [];
  const refuse = (a: { id: string; nickname: string }, error: string, demo?: boolean): TradeAccountResult => ({ id: a.id, nickname: a.nickname, ok: false, error, results: [], ...(demo != null ? { demo } : {}) });
  if (!ids.length) throw new Error('ต้องระบุบัญชีที่จะส่งออเดอร์');
  const items = cleanItems(req?.items);
  const accounts = await Promise.all(ids.map(async (id): Promise<TradeAccountResult> => {
    const a = deps.accounts.find((x) => x.id === id) || { id, nickname: id };
    if (!deps.accounts.some((x) => x.id === id)) return refuse(a, 'ไม่พบบัญชีนี้หรือปิดใช้งานอยู่');
    // 1. the master switch: off = nothing is ever sent
    if (!deps.trading.enabled) return refuse(a, 'ยังไม่ได้เปิดใช้การส่งออเดอร์ (ตั้งค่า → การเชื่อมต่อ)');
    if (deps.trading.terms !== TERMS_VERSION) return refuse(a, 'ยังไม่ได้ยอมรับข้อกำหนดการส่งออเดอร์');
    const b = deps.bridgeOf(id);
    if (!b) return refuse(a, 'ไม่ได้เชื่อมต่อ');
    const snap = b.getPositions();
    // 2. real money: only when the account says it is a demo account, or the user also switched "live" on. Unknown = real.
    const demo = snap?.acct?.demo === true;
    if (!demo && !deps.trading.live) return refuse(a, snap ? 'บัญชีจริง: ต้องเปิด "อนุญาตบัญชีจริง" ก่อน' : 'ยังไม่รู้ว่าเป็นบัญชีทดลองหรือจริง: รอข้อมูลบัญชีจาก EA หรือเปิด "อนุญาตบัญชีจริง"', demo);
    // 3. what the account really has beats what the window says about its tickets
    const bound = bindToSnapshot(items, snap);
    const check = validateBatch(bound.items);
    const exposure = checkExposure(bound.items, snap, deps.trading.maxExposure);
    const itemErrs = bound.items.map((_, i) => bound.errors[i] || check.errors[i] || exposure[i] || null), firstBad = itemErrs.find(Boolean);
    if (!check.ok || firstBad) {
      const batchLevel = !check.ok && !check.errors.some(Boolean) && check.error;   // too many / none at all: say that, not a per-order detail
      return { ...refuse(a, batchLevel || firstBad || check.error || 'ออเดอร์ไม่ถูกต้อง', demo), results: bound.items.map((it, i) => ({ key: itemKey(it, i), ok: false, error: itemErrs[i] || 'ไม่ได้ส่ง: ทั้งชุดถูกปฏิเสธ' })) };
    }
    try {
      const results = await b.trade(bound.items);
      log.info('trade', `ส่งออเดอร์ ${results.length} รายการ → สำเร็จ ${results.filter((r) => r.ok).length}${demo ? ' (บัญชีทดลอง)' : ' (บัญชีจริง)'} [${id}]`);
      return { id: a.id, nickname: a.nickname, ok: results.every((r) => r.ok), demo, results };
    } catch (e) { return refuse(a, msg(e), demo); }
  }));
  return { accounts };
}

/** Orders from a paired phone (src/main/remote.ts → hooks.trade): refused outright unless the user allowed phone orders on this
 *  computer (Settings → มือถือ, off by default); otherwise exactly the same gate as the window (runTrade above) with this
 *  computer's own switches. Throws (→ the phone shows the reason) when phone orders are off: nothing reaches a bridge. */
export async function runPhoneTrade(req: unknown, deps: TradeDeps & { allowPhone: boolean; device?: string }): Promise<TradeReply> {
  if (!deps.allowPhone) { log.warn('remote', `ปฏิเสธออเดอร์จากมือถือ${deps.device ? ' (' + deps.device + ')' : ''}: ยังไม่ได้อนุญาตให้มือถือส่งออเดอร์`); throw new Error('คอมยังไม่อนุญาตให้มือถือส่งออเดอร์ (ตั้งค่า → มือถือ บนคอม)'); }
  log.info('remote', `ออเดอร์จากมือถือ${deps.device ? ' (' + deps.device + ')' : ''}`);
  return runTrade(req as TradeRequest | undefined, deps);
}
