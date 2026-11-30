// Send the drawings of the open symbol to MT5 (phase 1: app → MT5 only). Off by default (Settings → การเชื่อมต่อ).
// Every 1.5 s it compares what would be sent with what was sent last; only a change goes out, so dragging a line or
// undo/redo/import/Claude all end in one message per symbol. The mapping itself is pure: src/core/mt5-drawings.ts.
// Chart objects only: the EA never receives anything that could trade.
import { S, store } from '../state';
import { def } from '../pt';
import { ui } from '../ui/registry';
import { drawings } from '../chart/drawings';
import { TZ } from './app-core';
import { accountsNow, hasAccounts } from './accounts';
import { DEFAULT_DRAW_PREFS, mapDrawings, normalizeDrawPrefs, signature, skippedText } from '../core/mt5-drawings';
import type { DrawPrefs } from '../core/mt5-drawings';
import type { DrawResult } from '../main/ipc';
export interface DrawStatus { at: number; text: string; ok: boolean }
let prefs: DrawPrefs = normalizeDrawPrefs(store.get('mt5draw', DEFAULT_DRAW_PREFS));
let lastSig = '', last: DrawStatus | null = null, busy = false;
const can = (): boolean => typeof vcg !== 'undefined' && !!vcg.mt5Draw && S.source === 'mt5';
/** which accounts would receive it right now (connected, EA with drawing support, matching the choice) */
const targets = (): string[] => accountsNow().list.filter((a) => a.enabled && a.state === 'connected' && (!prefs.acc || a.id === prefs.acc)).map((a) => a.id);
function summary(r: DrawResult, skipped: string): { text: string; ok: boolean } {
  const ok = r.accounts.filter((a) => a.ok), bad = r.accounts.filter((a) => !a.ok);
  const parts: string[] = [];
  for (const a of ok) parts.push(`${a.nickname}: ${a.unchanged ? 'ไม่มีอะไรเปลี่ยน' : `ส่ง ${a.sent} ชิ้น · เปิดกราฟ ${S.symbol} อยู่ ${a.charts} กราฟ${a.charts === 0 ? ' (เปิดกราฟ symbol นี้ใน MT5 แล้วกด "ส่งตอนนี้")' : ''}`}`);
  for (const a of bad) parts.push(`${a.nickname}: ${a.error}`);
  if (skipped) parts.push('ไม่ส่ง (ไม่มีวัตถุเทียบเท่าใน MT5): ' + skipped);
  return { text: parts.join(' · ') || 'ไม่มีบัญชีที่เชื่อมต่อ', ok: ok.length > 0 && bad.length === 0 };
}
async function push(force = false): Promise<void> {
  if (busy || !can() || !prefs.on) return;
  const m = mapDrawings(drawings as any[], { tz: typeof TZ === 'number' ? TZ : 0 });
  const sig = signature(S.symbol, m.objs) + '|' + prefs.acc + '|' + targets().join(',');
  if (!force && sig === lastSig) return;
  busy = true;
  try {
    const r = await vcg.mt5Draw({ op: 'sync', symbol: S.symbol, objs: m.objs, account: prefs.acc || undefined, force });
    lastSig = sig; last = { at: Date.now(), ...summary(r, skippedText(m.skipped)) };
  } catch (e: any) { last = { at: Date.now(), ok: false, text: 'ส่งไม่สำเร็จ: ' + (e && e.message) }; }
  finally { busy = false; }
}
/** remove everything the app created on MT5 (one symbol or all) */
async function clearAll(symbol?: string): Promise<DrawStatus> {
  if (!can()) return { at: Date.now(), ok: false, text: 'ใช้ได้เมื่อเชื่อมต่อ MT5 (แอปเดสก์ท็อป)' };
  try {
    const r = await vcg.mt5Draw({ op: 'clear', symbol, account: prefs.acc || undefined });
    lastSig = '';
    const ok = r.accounts.filter((a) => a.ok), bad = r.accounts.filter((a) => !a.ok);
    last = { at: Date.now(), ok: ok.length > 0 && bad.length === 0,
      text: [...ok.map((a) => `${a.nickname}: ลบ ${a.del} ชิ้นจาก ${a.charts} กราฟ`), ...bad.map((a) => `${a.nickname}: ${a.error}`)].join(' · ') || 'ไม่มีบัญชีที่เชื่อมต่อ' };
  } catch (e: any) { last = { at: Date.now(), ok: false, text: 'ลบไม่สำเร็จ: ' + (e && e.message) }; }
  return last;
}
setInterval(() => { void push(); }, 1500);
ui.mt5draw = {
  prefs: () => ({ ...prefs }),
  set(p) {
    const was = prefs.on; prefs = normalizeDrawPrefs(p); store.set('mt5draw', prefs); lastSig = '';
    if (prefs.on && !was) void push();
  },
  sendNow: async () => { await push(true); return last; },
  clear: clearAll,
  status: () => last,
  /** accounts that could receive drawings now: id → has an EA that can draw */
  accounts: () => accountsNow().list.filter((a) => a.enabled).map((a) => ({ id: a.id, nickname: a.nickname, ready: a.state === 'connected' && (a.eaBuild || 0) >= 106 })),
  available: () => hasAccounts() && typeof vcg !== 'undefined' && !!vcg.mt5Draw,
};
def({ MT5DRAW: [() => ({ push, prefs: () => prefs })] });
