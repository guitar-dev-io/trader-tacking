import { def } from '../pt';
import { ui } from '../ui/registry';
import { view } from '../state';
import { toast } from '../ui/toast';
import { ICON } from './icons';
import { $, S, TC, TZ, esc, store, tf, mk } from './app-core';
import { chart } from '../chart/chart';
import { loadChart, onChartMsg, onQuotesMsg, renderConnect, renderWatchlist, setAllData } from './app-data';
import { el, lToX, timeToLogical, txt } from '../ui/overlay';
import { pages } from '../pages/registry';
import { calendarEvents, calendarFeatures } from './calendar-source';
import type { CalEvent } from './calendar-source';
import type { ChartMsg } from '../main/types';
import { HAS_VCG } from '../platform/flags';

def({ UPDATE: [() => UPDATE], NEWS: [() => NEWS] });   // tests/devtools
// Extras: Demo data source (Binance public market data), local candle cache, news markers (opt-in), update checker.

// ---------------------------------------------------------------- helpers
const fetchJSON = (url: string): Promise<any> => (vcg.fetchJSON ? vcg.fetchJSON(url) : fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }));
// a saved source this build can't use: VCG on the desktop app (no WebTrader source there any more → MT5, with a
// one-time notice from src/app/accounts.ts), MT5 or VCG in a plain browser (→ Demo)
if (S.source !== 'demo' && !(S.source === 'vcg' && HAS_VCG && vcg.capabilities?.vcg) && !(S.source === 'mt5' && vcg.capabilities?.mt5)) {
  S.source = S.source === 'vcg' && vcg.capabilities?.mt5 ? 'mt5' : 'demo'; store.set('source', S.source);
}

// ---------------------------------------------------------------- Demo data source (for practice without a broker login)
const DEMO = (() => {
  const MAP: Record<string, any> = { XAUUSD: 'PAXGUSDT', BTCUSD: 'BTCUSDT', ETHUSD: 'ETHUSDT', EURUSD: 'EURUSDT', GBPUSD: 'GBPUSDT', SOLUSD: 'SOLUSDT', XRPUSD: 'XRPUSDT', BNBUSD: 'BNBUSDT' };
  const IV: Record<string, any> = { 0: '1m', 1: '5m', 2: '15m', 3: '1h', 4: '4h', 5: '1d', 6: '1w' };
  const REST = 'https://data-api.binance.vision/api/v3/klines';
  const WSS = 'wss://data-stream.binance.vision/stream?streams=';
  const map = (s: string) => MAP[s] || (/USD$/.test(s) ? s.replace(/USD$/, 'USDT') : s);
  const digitsOf = (s: string) => (/JPY/.test(s) ? 3 : /^[A-Z]{6}$/.test(s) && !/^(XAU|XAG|BTC|ETH|SOL|XRP|BNB)/.test(s) ? 5 : 2);
  let ws: WebSocket|null = null, wsKey = '', cur: any = null, retry: ReturnType<typeof setTimeout> | undefined = undefined;

  async function requestChart(o: { slot?: string; symbol: string; candleType: string | number; limit?: number; to?: string; inclusive?: boolean }, handler?: (m: any) => void) {
    if (o.slot === 'mtf') handler = (m: any) => ui.mtf?.onMsg({ ...m, slot: 'mtf' });
    const extra = o.slot && o.slot !== 'main';          // MTF / dashboard widgets: never replace the main request
    const dash = pages.dash; if (extra && !handler && dash) handler = (m: any) => dash.onMsg({ ...m, slot: o.slot });
    handler = handler || onChartMsg;
    if (!extra) cur = o;
    try {
      const url = `${REST}?symbol=${map(o.symbol)}&interval=${IV[o.candleType]}&limit=${Math.min(1000, o.limit || 1000)}&endTime=${Date.parse(o.to ?? "")}`;
      const rows = await fetchJSON(url);
      if (!extra && cur !== o && o.inclusive) return;
      const candles = rows.map((r: any[]) => ({ timeSeconds: r[0] / 1000, open: +r[1], high: +r[2], low: +r[3], close: +r[4] }));
      handler({ type: 'chart', data: { symbol: o.symbol, history: { candles } } });
      vcg.log('info', `Demo: ได้ ${candles.length} แท่ง ${o.symbol} (${map(o.symbol)})`, null, 'demo');
    } catch (e: any) {
      handler({ type: 'chartError', data: { message: 'Demo (Binance): ' + e.message } });
      vcg.log('error', 'Demo โหลดกราฟไม่สำเร็จ: ' + e.message, null, 'demo');
    }
    connect();
  }
  function connect() {
    if (S.source !== 'demo') return stop();
    const syms = [...new Set([...S.symbols, S.symbol])];
    const streams = syms.map((s) => map(s).toLowerCase() + '@ticker');
    streams.push(map(S.symbol).toLowerCase() + '@kline_' + IV[S.tf]);
    const mtfType = ui.mtf ? ui.mtf.activeType() : null;
    if (mtfType != null && mtfType !== S.tf) streams.push(map(S.symbol).toLowerCase() + '@kline_' + IV[mtfType]);
    const key = streams.join('/');
    if (ws && wsKey === key && ws.readyState <= 1) return;
    stop(); wsKey = key;
    ws = new WebSocket(WSS + key);
    ws.onopen = () => { vcg.log('info', 'Demo: เชื่อมต่อ Binance stream แล้ว', null, 'demo'); setConn(true); };
    ws.onclose = () => { setConn(false); if (S.source === 'demo') { clearTimeout(retry); retry = setTimeout(connect, 3000); } };
    ws.onerror = () => vcg.log('warn', 'Demo: stream error', null, 'demo');
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch (_: any) { return; }
      const d = m.data; if (!d) return;
      if (d.e === '24hrTicker') {
        const sym = syms.find((s) => map(s) === d.s); if (!sym) return;
        const dg = digitsOf(sym), bid = +d.b, ask = +d.a;
        onQuotesMsg([{ symbol: sym, time: new Date(d.E).toISOString(), bid, ask: ask > bid ? ask : bid, digits: dg, spread: +(ask - bid).toFixed(dg), change: +d.p, changePct: +(+d.P).toFixed(3) }]);
      } else if (d.e === 'kline' && map(S.symbol) === d.s) {
        const k = d.k, msg = { type: 'chart', data: { updates: { candles: [{ timeSeconds: k.t / 1000, open: +k.o, high: +k.h, low: +k.l, close: +k.c }] } } };
        if (k.i === IV[S.tf]) onChartMsg(msg);
        if (ui.mtf && ui.mtf.activeType() != null && k.i === IV[ui.mtf.activeType()!]) ui.mtf.onMsg({ ...msg, slot: 'mtf' });
      }
    };
  }
  function stop() { if (ws) { ws.onclose = null; try { ws.close(); } catch (_: any) {} ws = null; } clearTimeout(retry); }
  function setConn(ok?: boolean) { if (S.source !== 'demo') return; $('conn').classList.toggle('ok', ok); $('conn-text').textContent = ok ? 'Demo (Binance)' : 'Demo: กำลังเชื่อมต่อ…'; }
  return { requestChart, connect, stop, map };
})();

function setSource(src: string) {
  if (src === S.source || (src === 'vcg' && !HAS_VCG)) return;
  S.source = src; store.set('source', src); S.quotes = {};
  if (src !== 'demo' && vcg.setSource) vcg.setSource(src);
  if (src === 'mt5') toast('ใช้ราคาจาก MT5 — ต้องเปิด MT5 และลาก EA PriceTrackerBridge ลงกราฟ (ดูวิธีที่ การตั้งค่า → แหล่งราคา)', 'info', 10000);
  if (src === 'demo') { DEMO.connect(); toast('ใช้ข้อมูล Demo จาก Binance สำหรับฝึก — XAUUSD ใช้ PAXG แทนทองคำ ราคาใกล้เคียงแต่ไม่เท่ากับโบรกเกอร์', 'info', 9000); }
  else DEMO.stop();
  renderWatchlist(); renderSourceSel(); loadChart();
  if (typeof renderConnect === 'function') renderConnect();
}
function renderSourceSel() {
  // the plain <select> is kept for the phone "more" page; on desktop the source pill menu (SRC_UI) switches sources
  if (!$('src-sel')) {
    ($('src-sel-home') || $('add-form')).insertAdjacentHTML('beforeend', `<div class="row src-row"><span class="muted">แหล่งข้อมูล</span>
      <select id="src-sel" style="flex:1">${HAS_VCG ? '<option value="vcg">VCG (ราคาจริง)</option>' : ''}<option value="mt5">MT5 — โบรกเกอร์ใดก็ได้ (EA)</option><option value="demo">Demo — Binance (ฝึก)</option></select></div>`);
    $('src-sel').onchange = () => setSource($('src-sel').value);
  }
  $('src-sel').value = S.source;
  if (HAS_VCG) $('src-sel').querySelector('[value=vcg]').disabled = !vcg.capabilities?.vcg;
  const o5 = $('src-sel').querySelector('[value=mt5]'); o5.disabled = !vcg.capabilities?.mt5; o5.hidden = !vcg.capabilities?.mt5;
  ui.srcPill?.render();
}
renderSourceSel();
if (S.source === 'mt5' && !vcg.capabilities?.mt5) { S.source = HAS_VCG && vcg.capabilities?.vcg ? 'vcg' : 'demo'; store.set('source', S.source); }
// desktop: the main process remembers the source (MT5) — adopt it on start (Demo is a window-only choice)
if (vcg.capabilities?.mt5 && S.source !== 'demo') vcg.getSettings().then((c) => {
  if (c.source && c.source !== S.source && (HAS_VCG || c.source !== 'vcg')) { S.source = c.source; store.set('source', c.source); renderSourceSel(); loadChart(); }
});
if (S.source === 'demo') setTimeout(() => DEMO.connect(), 500);
vcg.onStatus(() => { if (S.source === 'demo') DEMO.connect(); });

// ---------------------------------------------------------------- candle cache (IndexedDB)
const CACHE = (() => {
  let dbp: Promise<IDBDatabase> | null = null;
  const db = () => dbp || (dbp = new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('price-tracker', 1); r.onupgradeneeded = () => r.result.createObjectStore('candles'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
  const key = () => `${S.source}|${S.symbol}|${S.tf}`;
  async function get(k: string): Promise<{ saved: number; candles: any[] } | null> { const d = await db(); return new Promise((res) => { const q = d.transaction('candles').objectStore('candles').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); }
  async function put(k: string, v: { saved: number; candles: any[] }) { const d = await db(); return new Promise((res) => { const t = d.transaction('candles', 'readwrite'); t.objectStore('candles').put(v, k); t.oncomplete = res; t.onerror = res; }); }
  return {
    async restore() {
      try {
        const k = key(), c = await get(k);
        if (!c || !S.pendingHistory || k !== key()) return;
        S.candles = c.candles.map((x: { time: number; }) => ({ ...x, time: x.time + TZ }));
        setAllData(); $('loading').classList.add('hidden');
        chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, S.candles.length - 150), to: S.candles.length + 10 });
        vcg.log('info', `แสดงกราฟจากแคช (${S.candles.length} แท่ง) ระหว่างรอข้อมูลใหม่`, null, 'cache');
      } catch (_: any) {}
    },
    async peek() { return get(key()); },
    save() {
      if (S.replay || S.pendingHistory || !S.candles.length) return;
      put(key(), { saved: Date.now(), candles: S.candles.slice(-3000).map((x: { time: number; open: any; high: any; low: any; close: any; }) => ({ time: x.time - TZ, open: x.open, high: x.high, low: x.low, close: x.close })) }).catch(() => {});
    },
  };
})();

// ---------------------------------------------------------------- economic calendar: chart markers (opt-in)
// The events come from calendar-source.ts (the only place that knows the feed) and only while the user opted in to
// the calendar features (chart markers + pre-news smart alerts). Nothing else in the app reads the feed: the news
// tab opens Forex Factory's own calendar website, and the analysis-tab news panel and the old 15-minute "high-impact
// news" toast are gone (smart-alerts.ts delivers the opt-in pre-news warnings).
export type { CalEvent };
const NEWS = (() => {
  const ccyOf = (sym: string) => (/^XAU|^XAG/.test(sym) ? ['USD'] : /^[A-Z]{6}$/.test(sym) ? [sym.slice(0, 3), sym.slice(3)] : ['USD']);
  const refresh = (force?: boolean) => calendarEvents.refresh(force);
  const relevant = () => calendarEvents.list().filter((e) => ccyOf(S.symbol).includes(e.ccy) && (e.impact === 'High' || e.impact === 'Medium'));
  const hhmm = (t: number) => { const d = new Date((t + TZ) * 1000); return `${['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'][d.getUTCDay()]} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
  /** symbol switch (app-data.ts): the markers follow the open symbol's currencies */
  function render() { view.dirty = true; }
  // vertical markers on the chart (toggle in chart settings)
  let marks: { x: number; e: CalEvent }[] = [];
  function draw(W: number, H: any) {
    marks = [];
    if (!calendarFeatures.on() || !S.candles.length) return;   // opt-in (calendar-source.ts: provider terms)
    const light = TC().bg === '#ffffff';
    const first = S.candles[0].time - TZ, last = S.candles[S.candles.length - 1].time - TZ + tf().sec * 30;
    for (const e of relevant()) {
      if (e.t < first || e.t > last) continue;
      const l = timeToLogical(e.t + TZ); const x = l == null ? null : lToX(chart.timeScale(), l);
      if (x == null || x < 0 || x > W) continue;
      const col = e.impact === 'High' ? (light ? '#d32f2f' : '#ef5350') : (light ? '#e65100' : '#ff9800');
      marks.push({ x, e });
      el('line', { class: 'news-mark', 'data-t': e.t, x1: x, y1: 0, x2: x, y2: H, stroke: col, 'stroke-dasharray': '2 4', 'stroke-opacity': 0.7 });
      txt(x + 3, 12, (e.impact === 'High' ? '● ' : '○ ') + e.title.slice(0, 22), col, 'start', 9.5, 600);
    }
  }
  // hover tooltip for the markers: time, title, forecast / previous (theme colours via CSS .news-tip)
  let tip: HTMLDivElement | null = null;
  chart.subscribeCrosshairMove((p: any) => {
    const x = p && p.point ? p.point.x : null;
    const hit = x == null ? null : marks.reduce<{ x: number; e: CalEvent } | null>((b, m) => (Math.abs(m.x - x) <= 6 && (!b || Math.abs(m.x - x) < Math.abs(b.x - x)) ? m : b), null);
    if (!hit) { if (tip) tip.hidden = true; return; }
    if (!tip) { tip = document.createElement('div'); tip.className = 'news-tip'; tip.setAttribute('role', 'tooltip'); $('chart').appendChild(tip); }
    const e = hit.e;
    tip.innerHTML = `<b>${esc(hhmm(e.t))}</b> · <i class="imp ${e.impact === 'High' ? 'hi' : 'md'}"></i>${esc(e.ccy)}<div>${esc(e.title)}</div>` +
      `<div class="muted">คาดการณ์ ${esc(e.forecast || '—')} · ครั้งก่อน ${esc(e.previous || '—')}</div>`;
    tip.style.left = `${Math.min(hit.x + 8, ($('chart').clientWidth || 400) - 220)}px`; tip.style.top = `${(p.point.y || 0) + 12}px`; tip.hidden = false;
  });
  return { refresh, render, draw, ccys: () => ccyOf(S.symbol), loadedAt: calendarEvents.loadedAt, events: relevant, marks: () => marks.map((m) => ({ x: m.x, t: m.e.t, title: m.e.title })) };
})();

// ---------------------------------------------------------------- update checker (GitHub Releases)
const UPDATE = (() => {
  const REPO = 'guitar-dev-io/trader-tacking';
  const cmp = (a: string, b: string) => { const pa = a.replace(/^v/, '').split('.').map(Number), pb = b.replace(/^v/, '').split('.').map(Number); for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); } return 0; };
  async function check(manual: boolean) {
    try {
      const cur = (await vcg.getSettings()).version || window.APP_VERSION;
      const r = await fetchJSON(`https://api.github.com/repos/${REPO}/releases/latest`);
      if (cur && r.tag_name && cmp(r.tag_name, cur) > 0) {
        const t = mk('div'); t.className = 'toast ok'; t.style.pointerEvents = 'auto';
        t.innerHTML = `${ICON.html('sparkles', 16, 'toast-ic')}มีเวอร์ชันใหม่ ${esc(r.tag_name)} (ตอนนี้ ${esc(cur)}) <a href="${esc(r.html_url)}" target="_blank" style="color:var(--link, #82aaff)">ดาวน์โหลด</a> <button style="margin-left:6px" aria-label="ปิด">${ICON.svg('x', 14)}</button>`;
        t.querySelector('button').onclick = () => t.remove();
        $('toasts').appendChild(t);
        vcg.log('info', `มีเวอร์ชันใหม่ ${r.tag_name}`, null, 'update');
      } else if (manual) toast(`ใช้เวอร์ชันล่าสุดแล้ว (${cur})`, 'ok');
    } catch (e: any) { if (manual) toast('ตรวจสอบอัปเดตไม่ได้: ' + e.message, 'warn'); }
  }
  if (store.get('autoUpdateCheck', true)) { setTimeout(() => check(false), 8000); setInterval(() => check(false), 6 * 3600e3); }
  return { check };
})();
ui.update = UPDATE;
ui.demo = DEMO; ui.cache = CACHE; ui.news = NEWS; ui.setSource = (src: string) => setSource(src);
export { CACHE, DEMO, NEWS, setSource };
