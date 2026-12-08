// Trading from the app (close / cancel / set SL+TP / open, one or many). Everything that sends goes through request():
// it validates with the same core the main process uses, shows the confirmation window (nothing is sent without a click on
// "ยืนยัน" or Enter) and then shows one result line per order. The chart's one-click Buy/Sell (OneClick.svelte, opt-in)
// skips only the window: the same checks run and a blocked order still opens it with the reason. Trading is OFF by default:
// the switches live in the main process (trade-settings) and Settings → การเชื่อมต่อ; the main process refuses a send that
// the window should not have made, so this file is convenience and clarity, not the gate. Pure rules: src/core/mt5-trade.ts.
import { mount } from 'svelte';
import { get } from 'svelte/store';
import { def } from '../pt';
import { S } from '../state';
import { toast } from '../ui/toast';
import { ui } from '../ui/registry';
import { tradeCfg, tradeSel, tradeModal, tradeRules } from '../ui/trade/trade-store';
import type { ConfirmRow } from '../ui/trade/trade-store';
import TradeConfirm from '../ui/trade/TradeConfirm.svelte';
import { MAX_BATCH, MAX_LOTS, TERMS_VERSION, bindToSnapshot, checkExposure, itemKey, summarise, validateBatch } from '../core/mt5-trade';
import type { TradeItem } from '../core/mt5-trade';
import type { PendingOrder, Position } from '../core/mt5-protocol';
/** the account the positions table shows: who would receive the orders */
export interface TradeCtx { acc: string; name: string; demo: boolean; positions: Position[]; orders: PendingOrder[] }
export interface SltpInput { sl: string | number | null; tp: string | number | null; /** abs = prices, pts = distance from the open price in points */ mode: 'abs' | 'pts' }
/** the word typed once in Settings to allow real accounts (an order itself is confirmed with one click or Enter) */
export const LIVE_WORD = 'LIVE';
const can = (): boolean => typeof vcg !== 'undefined' && !!vcg.mt5Trade && !!vcg.tradeSettings;
let ctx: TradeCtx | null = null, pending: { items: TradeItem[]; acc: string } | null = null, rulesDone: ((ok: boolean) => void) | null = null;
const cfg = () => get(tradeCfg);
const on = (): boolean => can() && !!cfg() && cfg()!.enabled;
async function refresh(): Promise<void> {
  if (!can()) return;
  try { const c = await vcg.tradeSettings(); if (JSON.stringify(c) !== JSON.stringify(cfg())) tradeCfg.set(c); } catch (_: any) { /* old main process: no trading UI */ }
}
function setContext(c: TradeCtx | null): void {
  ctx = c;
  if (!c) return;
  const have = new Set([...c.positions.map((p) => p.ticket), ...c.orders.map((o) => o.ticket)]), s = get(tradeSel), keep = s.filter((t) => have.has(t));
  if (keep.length !== s.length) tradeSel.set(keep);   // a closed position drops out of the selection
}
const side = (s: string): string => (s === 'buy' ? 'Buy' : 'Sell');
const ORD: Record<string, string> = { buy_limit: 'Buy Limit', sell_limit: 'Sell Limit', buy_stop: 'Buy Stop', sell_stop: 'Sell Stop' };
const round = (v: number, dg: number): number => Number(v.toFixed(dg));
const num = (x: number): string => (x > 0 ? String(x) : '—');
/** the selected positions / pending orders of the shown account */
function selected(): { pos: Position[]; ord: PendingOrder[] } {
  const s = new Set(get(tradeSel));
  return { pos: ctx ? ctx.positions.filter((p) => s.has(p.ticket)) : [], ord: ctx ? ctx.orders.filter((o) => s.has(o.ticket)) : [] };
}
/** Validate, then open the confirmation window. Returns false when nothing was opened (trading off, no account). */
function request(title: string, items: TradeItem[], texts: string[], pre?: (string | null)[], instant = false): boolean {
  // a phone paired with the desktop ('host' source) always gets the confirmation window: ⚡ one-click never applies there
  if (S.source === 'host') instant = false;
  if (!can() || !cfg() || !cfg()!.enabled) { toast('การส่งออเดอร์ปิดอยู่ — เปิดที่ ตั้งค่า → การเชื่อมต่อ', 'warn', 5000); return false; }
  if (!ctx) { toast('ยังไม่มีบัญชี MT5 ที่ต้องส่งออเดอร์ไป', 'warn', 4000); return false; }
  const c = cfg()!, snap = { positions: ctx.positions, orders: ctx.orders };
  const bound = bindToSnapshot(items, snap), batch = validateBatch(bound.items), expo = checkExposure(bound.items, snap, c.maxExposure);
  const rows: ConfirmRow[] = bound.items.map((it, i) => ({ key: itemKey(it, i), text: texts[i] || '', error: (pre && pre[i]) || bound.errors[i] || batch.errors[i] || expo[i] || null }));
  let blocked: string | null = batch.ok ? null : batch.error || null;
  if (!blocked && rows.some((r) => r.error)) blocked = `มี ${rows.filter((r) => r.error).length} ออเดอร์ไม่ผ่านการตรวจ — ไม่ส่งอะไรเลย แก้ก่อนแล้วลองใหม่`;
  if (!blocked && !ctx.demo && !c.live) blocked = 'บัญชีนี้เป็นบัญชีจริง — ยังไม่ได้อนุญาตให้ส่งออเดอร์ไปบัญชีจริง (ตั้งค่า → การเชื่อมต่อ)';
  const lots = Math.round(bound.items.reduce((a, it) => a + (it.op === 'open' ? it.vol : it.op === 'close' ? it.vol || it.posVol || 0 : 0), 0) * 100) / 100;
  if (instant && !blocked) { void sendNow(title, bound.items, rows, ctx.acc); return true; }   // one-click: no window
  pending = blocked ? null : { items: bound.items, acc: ctx.acc };
  tradeModal.set({ title, account: ctx.name, demo: ctx.demo, rows, lots, blocked, phrase: null, state: blocked ? 'blocked' : 'confirm', summary: '' });
  return true;
}
/** one-click send (chart Buy/Sell panel): same checks as above already passed; the result is a toast, a failure also opens
 *  the result window so the reason can be read. A second click while one is on its way is ignored (no double order). */
let sending = false;
async function sendNow(title: string, items: TradeItem[], rows: ConfirmRow[], acc: string): Promise<void> {
  if (sending) { toast('กำลังส่งออเดอร์ก่อนหน้า — รอสักครู่', 'warn', 2500); return; }
  sending = true;
  let out = rows, ok = 0, failed = 0, unknown = 0, why = '';
  try {
    const r = await vcg.mt5Trade({ items, accounts: [acc] });
    const a = r.accounts[0], by = new Map((a ? a.results : []).map((x) => [x.key, x]));
    out = rows.map((row) => { const x = by.get(row.key); return { ...row, result: x ? { ok: x.ok, error: x.error, unknown: x.unknown, ticket: x.ticket } : { ok: false, error: (a && a.error) || 'ไม่มีผลตอบกลับ' } }; });
  } catch (e: any) { out = rows.map((row) => ({ ...row, result: { ok: false, error: (e && e.message) || 'ส่งไม่สำเร็จ' } })); }
  finally { sending = false; }
  for (const x of out) { if (x.result?.ok) ok++; else if (x.result?.unknown) unknown++; else { failed++; why = why || x.result?.error || ''; } }
  if (!failed && !unknown) { toast(`${title}: สำเร็จ${out.length > 1 ? ' ' + ok + ' ออเดอร์' : ''}${out[0]?.result?.ticket ? ' #' + out[0].result.ticket : ''}`, 'ok', 3500); return; }
  const c = ctx, summary = `สำเร็จ ${ok} · ไม่สำเร็จ ${failed}${unknown ? ` · ไม่ทราบผล ${unknown} (ตรวจในรายการออเดอร์ของ MT5)` : ''}`;
  toast(`${title}: ${failed ? 'ไม่สำเร็จ — ' + why : 'ไม่ทราบผล ตรวจใน MT5'}`, 'error', 6000);
  tradeModal.set({ title, account: c ? c.name : acc, demo: !!(c && c.demo), rows: out, lots: 0, blocked: null, phrase: null, state: 'done', summary });
}
/** "ยืนยัน": send the one batch the window showed. Ignored while a send is running (no double submit). */
async function confirm(phrase: string): Promise<void> {
  const m = get(tradeModal);
  if (!m || m.state !== 'confirm' || !pending) return;
  if (m.phrase && phrase.trim() !== m.phrase) return;
  const { items, acc } = pending; pending = null;
  tradeModal.set({ ...m, state: 'sending' });
  let rows = m.rows, summary = '';
  try {
    const r = await vcg.mt5Trade({ items, accounts: [acc] });
    const a = r.accounts[0], by = new Map((a ? a.results : []).map((x) => [x.key, x]));
    rows = m.rows.map((row) => { const x = by.get(row.key); return { ...row, result: x ? { ok: x.ok, error: x.error, unknown: x.unknown, ticket: x.ticket } : { ok: false, error: (a && a.error) || 'ไม่มีผลตอบกลับ' } }; });
    const s = summarise(rows.map((x) => ({ key: x.key, ok: !!(x.result && x.result.ok), unknown: !!(x.result && x.result.unknown) })));
    summary = `สำเร็จ ${s.ok} · ไม่สำเร็จ ${s.failed}${s.unknown ? ` · ไม่ทราบผล ${s.unknown} (ตรวจในรายการออเดอร์ของ MT5)` : ''}`;
  } catch (e: any) {
    rows = m.rows.map((row) => ({ ...row, result: { ok: false, error: (e && e.message) || 'ส่งไม่สำเร็จ' } }));
    summary = 'ส่งไม่สำเร็จ: ' + ((e && e.message) || '');
  }
  tradeModal.set({ ...m, rows, state: 'done', summary });
  tradeSel.set([]);
}
const cancel = (): void => { pending = null; tradeModal.set(null); };
// ------------------------------------------------------------ actions
function closeItems(pos: Position[], ord: PendingOrder[]): { items: TradeItem[]; texts: string[] } {
  return {
    items: [...pos.map((p): TradeItem => ({ op: 'close', ticket: p.ticket, vol: p.vol, posVol: p.vol })), ...ord.map((o): TradeItem => ({ op: 'cancel', ticket: o.ticket }))],
    texts: [...pos.map((p) => `ปิด ${p.s} ${side(p.side)} ${p.vol} lot (#${p.ticket})`), ...ord.map((o) => `ยกเลิก ${o.s} ${ORD[o.type] || o.type} ${o.vol} lot (#${o.ticket})`)],
  };
}
function closeSelected(instant = false): boolean {
  const { pos, ord } = selected();
  if (!pos.length && !ord.length) { toast('ยังไม่ได้เลือกออเดอร์', 'warn', 3000); return false; }
  const c = closeItems(pos, ord);
  return request('ปิดที่เลือก', c.items, c.texts, undefined, instant);
}
/** every open position of the shown account (pending orders stay) */
function closeAll(): boolean {
  if (!ctx || !ctx.positions.length) { toast('ไม่มี position ที่เปิดอยู่', 'warn', 3000); return false; }
  const c = closeItems(ctx.positions, []);
  return request('ปิดทุก position', c.items, c.texts);
}
/** SL / TP of the selection; a blank box keeps what the order has, 0 removes it */
function setSltp(inp: SltpInput, instant = false): boolean {
  const { pos, ord } = selected();
  if (!pos.length && !ord.length) { toast('ยังไม่ได้เลือกออเดอร์', 'warn', 3000); return false; }
  const rd = (s: string | number | null): number | null | undefined => { if (s == null) return null; const t = String(s).trim(); if (!t) return null; const n = Number(t); return Number.isFinite(n) && n >= 0 ? n : undefined; };
  const sl = rd(inp.sl), tp = rd(inp.tp);
  if (sl === undefined || tp === undefined) { toast('SL/TP ต้องเป็นตัวเลขที่ไม่ติดลบ', 'warn', 4000); return false; }
  if (sl === null && tp === null) { toast('กรอก SL หรือ TP อย่างน้อยหนึ่งช่อง (0 = ลบ)', 'warn', 4000); return false; }
  const items: TradeItem[] = [], texts: string[] = [];
  const one = (x: Position | PendingOrder, sd: 'buy' | 'sell', ref: number, from: number, name: string) => {
    const dg = (x as { dg?: number }).dg ?? 5, pt = Math.pow(10, -dg);
    const at = (v: number | null, old: number, against: boolean): number => {
      if (v === null) return old;
      if (inp.mode === 'abs' || v === 0) return v;
      const d = v * pt * ((sd === 'buy') === against ? -1 : 1);   // SL sits against the trade, TP in its direction
      return round(from + d, dg);
    };
    const nsl = at(sl, x.sl, true), ntp = at(tp, x.tp, false);
    items.push({ op: 'modify', ticket: x.ticket, side: sd, ref, sl: nsl, tp: ntp });
    texts.push(`${name} · SL ${num(x.sl)} → ${num(nsl)} · TP ${num(x.tp)} → ${num(ntp)}`);
  };
  for (const p of pos) one(p, p.side, p.price, p.open, `${p.s} ${side(p.side)} ${p.vol} (#${p.ticket})`);
  for (const o of ord) one(o, /^sell/.test(o.type) ? 'sell' : 'buy', o.price, o.price, `${o.s} ${ORD[o.type] || o.type} ${o.vol} (#${o.ticket})`);
  return request('ตั้ง SL/TP ที่เลือก', items, texts, undefined, instant);
}
/** the order ticket: its orders (one or a ladder) go through the same confirmation */
function open(items: TradeItem[], texts: string[], instant = false): boolean { return request(items.length > 1 ? `เปิด ${items.length} ออเดอร์` : 'เปิดออเดอร์', items, texts, undefined, instant); }
// ------------------------------------------------------------ switches (Settings)
/** the rules screen: resolves true only when the user accepts */
function askTerms(): Promise<boolean> { tradeRules.set(true); return new Promise((res) => { rulesDone = res; }); }
function answerTerms(ok: boolean): void { tradeRules.set(false); const d = rulesDone; rulesDone = null; if (d) d(ok); }
async function setEnabled(v: boolean): Promise<string> {
  if (!can()) return '';
  try {
    if (v && (!cfg() || cfg()!.terms < TERMS_VERSION)) {
      if (!(await askTerms())) { await refresh(); return 'ยังไม่ได้ยอมรับข้อกำหนด — การส่งออเดอร์ยังปิดอยู่'; }
      tradeCfg.set(await vcg.tradeSettings({ acceptTerms: true, enabled: true }));
    } else tradeCfg.set(await vcg.tradeSettings({ enabled: v }));
    return cfg() && cfg()!.enabled === v ? '' : 'เปิดไม่สำเร็จ';
  } catch (e: any) { return (e && e.message) || 'ตั้งค่าไม่สำเร็จ'; }
}
async function setLive(v: boolean, phrase: string): Promise<string> {
  if (!can()) return '';
  if (v && phrase.trim() !== LIVE_WORD) return `พิมพ์ ${LIVE_WORD} เพื่อยืนยัน`;
  try { tradeCfg.set(await vcg.tradeSettings({ live: v })); return v && !cfg()!.live ? 'เปิดบัญชีจริงไม่สำเร็จ (ต้องเปิดการส่งออเดอร์ก่อน)' : ''; }
  catch (e: any) { return (e && e.message) || 'ตั้งค่าไม่สำเร็จ'; }
}
async function setMax(n: number): Promise<void> { if (can()) { try { tradeCfg.set(await vcg.tradeSettings({ maxExposure: Math.max(0, Number(n) || 0) })); } catch (_: any) { /* keep the old value */ } } }
const api = {
  available: can, enabled: on, refresh, setContext, ctx: (): TradeCtx | null => ctx, request, confirm, cancel,
  closeSelected, closeAll, setSltp, open, askTerms, answerTerms, setEnabled, setLive, setMax, limits: { MAX_LOTS, MAX_BATCH },
};
export type TradingApi = typeof api;
ui.trading = api;
if (can()) { void refresh(); setInterval(() => { void refresh(); }, 10000); }
// one confirmation window for the whole app, created on first use
let mounted = false;
const ensureWindow = (v: unknown): void => { if (v && !mounted) { mounted = true; mount(TradeConfirm, { target: document.body }); } };
tradeModal.subscribe(ensureWindow); tradeRules.subscribe(ensureWindow);
def({ TRADING: [() => api] });   // tests: PT.TRADING.request(…), PT.TRADING.closeSelected()
export { api as TRADING };
