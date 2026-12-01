// Reference prices while MT5 is closed (opt-in: "แสดงราคาอ้างอิงเมื่อ MT5 ปิด", off by default).
// When the main chart's MT5 source is disconnected (MT5 closed, EA gone, or the chart's own account is down), a
// crypto symbol's chart falls back to Binance public market data (the same public REST/stream endpoints the Demo
// source uses) — clearly badged on the chart, the header price and the dashboard chart widgets as
// "ราคาอ้างอิง (Binance) — ไม่ใช่ราคาโบรกเกอร์".
//  • crypto only (BTCUSD, ETHUSD …, any broker suffix). Gold and forex: no free public source whose terms clearly
//    allow showing it in the app without an API key → no reference price, the chart says so ("ไม่มีราคาอ้างอิง…").
//  • chart-only: reference prices never reach S.quotes, so positions / money / risk rules / price alerts keep the last
//    MT5 data (marked stale in the positions panel); while reference candles are on screen the bar alerts, signal and
//    bounce notifications, the chart push to the main process (API / Claude) and the candle cache are skipped.
//  • MT5 back → reference off and the broker candles are reloaded (loadChart).
import { def } from '../pt';
import { ui } from '../ui/registry';
import { connStatus, view } from '../state';
import { $, S, fmt, store, tf } from './app-core';
import { main } from '../chart/chart';
import { loadChart, onChartMsg, switchSymbol, updateHeader } from './app-data';
import { onChartEvent } from '../chart/hooks';
import { pages } from '../pages/registry';

export const REF_BADGE = 'ราคาอ้างอิง (Binance) — ไม่ใช่ราคาโบรกเกอร์';
export const REF_NONE = 'ไม่มีราคาอ้างอิงสำหรับ symbol นี้';
export const REF_LABEL = 'แสดงราคาอ้างอิงเมื่อ MT5 ปิด';
const KEY = 'refWhenClosed', GRACE_MS = 5000;
const REST = 'https://data-api.binance.vision/api/v3/klines';
const WSS = 'wss://data-stream.binance.vision/stream?streams=';
const IV: Record<number, string> = { 0: '1m', 1: '5m', 2: '15m', 3: '1h', 4: '4h', 5: '1d', 6: '1w' };
// crypto bases Binance lists against USDT (a broker's XXXUSD ↔ Binance XXXUSDT); longest first so BCH ≠ BC…
const CRYPTO = ['PEPE', 'SHIB', 'DOGE', 'AVAX', 'LINK', 'ATOM', 'NEAR', 'BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'ADA', 'LTC', 'DOT', 'TRX', 'BCH', 'XLM',
  'UNI', 'ETC', 'FIL', 'APT', 'ARB', 'TON', 'SUI', 'POL', 'OP'].sort((a, b) => b.length - a.length);

/** Binance symbol for a broker's crypto symbol (BTCUSD, BTCUSD.m, BTCUSDm, ETHUSDT…), or null (gold, forex, indices…) */
export function refSymbol(sym: unknown): string | null {
  const s = String(sym || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  for (const b of CRYPTO) if (s.startsWith(b) && s.slice(b.length).startsWith('USD')) return b + 'USDT';
  return null;
}

const fetchJSON = (url: string): Promise<any> => (vcg.fetchJSON ? vcg.fetchJSON(url) : fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }));
const listeners: (() => void)[] = [];
let enabled: boolean = !!store.get(KEY, false);
let downSince: number | null = null, active = false;
let ws: WebSocket | null = null, wsKey = '', retry: ReturnType<typeof setTimeout> | undefined, lastTick = 0, lastPx: number | null = null;
const css = document.createElement('style'); css.id = 'ref-feed-css';
css.textContent = `.ref-badge { position: absolute; top: 34px; left: 50%; transform: translateX(-50%); z-index: 6; max-width: calc(100% - 140px); padding: 4px 12px; border-radius: 8px;
  border: 1px solid var(--warn, #f59e0b); background: color-mix(in srgb, var(--warn, #f59e0b) 20%, var(--panel, #1e222d)); color: var(--text, #d1d4dc); font-size: 12px; font-weight: 600; text-align: center; }
.ref-badge.none { border-color: var(--line, #444); background: var(--panel, #1e222d); font-weight: 500; }
.ref-badge[hidden], .ref-pill[hidden] { display: none; }
.ref-pill { display: inline-block; margin: 0 4px; padding: 1px 7px; border-radius: 6px; border: 1px solid var(--warn, #f59e0b); color: var(--warn, #f59e0b); font-size: 11px; font-weight: 600; vertical-align: middle; }
.wd-ref { position: absolute; left: 6px; top: 4px; z-index: 3; padding: 1px 6px; border-radius: 5px; border: 1px solid var(--warn, #f59e0b); background: var(--panel, #1e222d); color: var(--warn, #f59e0b); font-size: 10.5px; font-weight: 600; pointer-events: none; }
.pos-stale { margin: 4px 0 6px; padding: 5px 8px; border-radius: 6px; border: 1px solid var(--warn, #f59e0b); color: var(--text-2, var(--text)); font-size: 12px; }`;
document.head.appendChild(css);
S.refShown = false;      // reference candles are on the main chart right now (read by the alert / signal / cache guards)

/** the MT5 link that feeds the main chart: its own account when the chart picked one (multi-account), else the primary */
function chartLinkUp(): boolean | null {
  const st = connStatus || {};
  const acc = S.chartAcc && Array.isArray(st.accounts) ? st.accounts.find((a: { id?: string }) => a && a.id === S.chartAcc) : null;
  if (acc) return !!acc.connected;
  if (!st.mt5) return null;                                     // no status yet (app start): don't guess
  return !!st.mt5.connected;
}
/** reference mode is on: the opt-in is on, MT5 is the source and the chart's MT5 link is down (for GRACE_MS) */
export function refActive(): boolean { return active; }
/** the reference feed serves this symbol now (loadChart / dashboard feeds route their requests here) */
export function refHandles(sym: unknown): boolean { return active && refSymbol(sym) != null; }

// ------------------------------------------------------------ chart data (same shapes as the MT5 chart messages)
async function requestChart(o: { slot?: string; symbol: string; candleType: string | number; limit?: number; to?: string }, handler?: (m: any) => void): Promise<void> {
  const extra = o.slot && o.slot !== 'main', bs = refSymbol(o.symbol);
  const h = handler || (extra ? (m: any) => { if (pages.dash) pages.dash.onMsg({ ...m, slot: o.slot }); } : onChartMsg);
  if (!bs) { h({ type: 'chartError', data: { message: REF_NONE } }); return; }
  try {
    const end = Date.parse(o.to ?? '') || Date.now();
    const rows = await fetchJSON(`${REST}?symbol=${bs}&interval=${IV[+o.candleType] || '1h'}&limit=${Math.min(1000, o.limit || 1000)}&endTime=${end}`);
    if (!extra && (!active || o.symbol !== S.symbol)) return;    // MT5 came back / another symbol meanwhile
    const candles = (Array.isArray(rows) ? rows : []).map((r: any[]) => ({ timeSeconds: r[0] / 1000, open: +r[1], high: +r[2], low: +r[3], close: +r[4] }));
    if (!extra) { S.refShown = true; mark(); }
    h({ type: 'chart', data: { symbol: o.symbol, history: { candles } } });
    vcg.log('info', `ราคาอ้างอิง: ${candles.length} แท่ง ${o.symbol} (Binance ${bs}) — MT5 ไม่ได้เชื่อมต่อ`, null, 'ref');
  } catch (e) {
    h({ type: 'chartError', data: { message: 'ราคาอ้างอิง (Binance): ' + (e as Error).message } });
    vcg.log('warn', 'โหลดราคาอ้างอิงไม่สำเร็จ: ' + (e as Error).message, null, 'ref');
  }
  if (!extra) connect();
}

// live bars + last price of the open symbol (Binance public stream)
function connect(): void {
  const bs = active ? refSymbol(S.symbol) : null;
  if (!bs || !S.refShown) { stop(); return; }
  const key = `${bs.toLowerCase()}@kline_${IV[tf().type]}/${bs.toLowerCase()}@miniTicker`;
  if (ws && wsKey === key && ws.readyState <= 1) return;
  stop(); wsKey = key;
  try { ws = new WebSocket(WSS + key); } catch (_) { ws = null; return; }
  ws.onclose = () => { if (active && S.refShown) { clearTimeout(retry); retry = setTimeout(connect, 5000); } };
  ws.onmessage = (e) => {
    let m: any; try { m = JSON.parse(e.data); } catch (_) { return; }
    const d = m && m.data; if (!d || !active || !S.refShown || refSymbol(S.symbol) !== d.s) return;
    if (d.e === 'kline' && d.k && d.k.i === IV[tf().type]) {
      const k = d.k;
      onChartMsg({ type: 'chart', data: { symbol: S.symbol, updates: { candles: [{ timeSeconds: k.t / 1000, open: +k.o, high: +k.h, low: +k.l, close: +k.c }] } } });
      setPrice(+k.c);
    } else if (d.e === '24hrMiniTicker') setPrice(+d.c);
  };
}
function stop(): void { clearTimeout(retry); if (ws) { ws.onclose = null; try { ws.close(); } catch (_) { /* closed */ } ws = null; } wsKey = ''; }
function setPrice(px: number): void {
  if (!isFinite(px)) return;
  lastPx = px; lastTick = Date.now();
  const q = S.quotes[S.symbol], fresh = q && q.time && Date.now() - Date.parse(q.time) < 30000;
  if (!fresh) { const b = $('cur-bid'); if (b) b.textContent = fmt(px); $('cur-chg').textContent = ''; }
  mark();
}

// ------------------------------------------------------------ badges: chart, header price label, chart price axis
function badgeEl(id: string, host: HTMLElement | null, cls: string): HTMLElement | null {
  if (!host) return null;
  let b = document.getElementById(id);
  if (!b) { b = document.createElement('div'); b.id = id; b.className = cls; b.setAttribute('role', 'status'); host.appendChild(b); }
  return b;
}
function mark(): void {
  const none = active && !refSymbol(S.symbol), on = active && S.refShown && !none;
  const cb = badgeEl('ref-badge', $('chart'), 'ref-badge');
  if (cb) {
    cb.hidden = !(on || none);
    cb.classList.toggle('none', none);
    cb.textContent = none ? `MT5 ไม่ได้เชื่อมต่อ · ${REF_NONE} — กราฟคือข้อมูลล่าสุดจาก MT5` : REF_BADGE;
    cb.title = none ? 'ราคาอ้างอิงมีเฉพาะคริปโต (Binance) — ทองคำและ forex ไม่มีแหล่งสาธารณะฟรีที่อนุญาตให้แสดงในแอปได้ชัดเจน' : 'แสดงเพราะ MT5 ปิดอยู่ (ตั้งค่า → แหล่งราคา) · ออเดอร์ เงิน ความเสี่ยง และการแจ้งเตือนยังใช้ข้อมูลล่าสุดจาก MT5 · กลับเป็นราคาโบรกเกอร์เองเมื่อ MT5 เชื่อมต่อ';
  }
  const title = $('sym-title') as HTMLElement | null;
  let hb = document.getElementById('ref-price-badge');
  if (!hb && title) { hb = document.createElement('span'); hb.id = 'ref-price-badge'; hb.className = 'ref-pill'; title.insertBefore(hb, $('cur-chg')); }
  if (hb) { hb.hidden = !on; hb.textContent = REF_BADGE; }
  if (main) { try { main.applyOptions({ title: on ? 'อ้างอิง Binance' : '' }); } catch (_) { /* series being rebuilt */ } }
  view.dirty = true;
}

// ------------------------------------------------------------ on / off
function evaluate(): void {
  const up = chartLinkUp();
  const want = enabled && S.source === 'mt5' && !S.replay && up === false;
  if (!want) downSince = null;
  else if (downSince == null) downSince = Date.now();
  const next = want && downSince != null && Date.now() - downSince >= GRACE_MS;
  if (next === active) { if (active) { mark(); connect(); } return; }
  active = next;
  if (active) {
    vcg.log('info', `MT5 ไม่ได้เชื่อมต่อ — ${refSymbol(S.symbol) ? 'แสดงราคาอ้างอิงจาก Binance บนกราฟ' : REF_NONE + ' (' + S.symbol + ')'}`, null, 'ref');
    if (refSymbol(S.symbol)) loadChart();                         // routed to requestChart above (app-data.ts)
    mark();
  } else {
    const was = S.refShown;
    S.refShown = false; stop(); lastPx = null; mark();
    vcg.log('info', was ? 'MT5 กลับมาแล้ว — กลับไปใช้ราคาโบรกเกอร์ โหลดแท่งเทียนจาก MT5 ใหม่' : 'ปิดราคาอ้างอิง', null, 'ref');
    if (was) { loadChart(); updateHeader(); }
  }
  listeners.forEach((f) => f());
}
vcg.onStatus(() => setTimeout(evaluate, 0));
setInterval(evaluate, 1000);
// a new symbol / timeframe while in reference mode: badge + stream follow; a symbol without a reference keeps the
// MT5 request (nothing to show until MT5 is back) and says so
onChartEvent('load', () => { if (!active) return; if (!refSymbol(S.symbol)) S.refShown = false; stop(); mark(); });
onChartEvent('loaded', () => { if (active) { mark(); connect(); } });

export function refEnabled(): boolean { return enabled; }
export function setRefEnabled(v: boolean): void {
  enabled = !!v; store.set(KEY, enabled);
  vcg.log('info', `${REF_LABEL}: ${enabled ? 'เปิด' : 'ปิด'}`, null, 'ref');
  evaluate();
}
export function onRefChange(f: () => void): () => void { listeners.push(f); return () => { const i = listeners.indexOf(f); if (i >= 0) listeners.splice(i, 1); }; }

ui.ref = { requestChart, handles: refHandles, active: refActive, enabled: refEnabled, set: setRefEnabled };
def({ REF: [() => ({ active: refActive, shown: () => !!S.refShown, enabled: refEnabled, set: setRefEnabled, symbol: refSymbol, handles: refHandles, evaluate, price: () => lastPx, lastTick: () => lastTick, go: (s: string) => switchSymbol(s) })] });   // tests/devtools
