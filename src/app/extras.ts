import { def } from '../pt';
import { NEWS_TIP } from '../ui/chrome/pages-ui';
import { PANEL, PANEL_H, STAT } from '../ui/chrome/panel';
import { ui } from '../ui/registry';
import { view } from '../state';
import { SRC_ROW } from '../ui/chrome/shell';
import { toast } from '../ui/toast';
import { ICON } from './icons';
import { $, S, TC, TZ, esc, store, tf, mk } from './app-core';
import { chart } from '../chart/chart';
import { beep, desktopNotify, loadChart, onChartMsg, onQuotesMsg, renderConnect, renderWatchlist, setAllData } from './app-data';
import { el, lToX, timeToLogical, txt } from '../ui/overlay';
import { pages } from '../pages/registry';
import { calendarFeatures, calendarSource } from './calendar-source';
import type { CalEvent } from './calendar-source';
import type { ChartMsg } from '../main/types';
import { HAS_VCG, HAS_REMOTE } from '../platform/flags';
import { pruneKeys } from '../core/offline-sync';

def({ UPDATE: [() => UPDATE], NEWS: [() => NEWS] });   // tests/devtools
// Extras: Demo data source (Binance public market data), local candle cache, economic calendar, update checker.

// ---------------------------------------------------------------- helpers
const fetchJSON = (url: string): Promise<any> => (vcg.fetchJSON ? vcg.fetchJSON(url) : fetch(url).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }));
// a saved source this build can't use: VCG on the desktop app (no WebTrader source there any more → MT5, with a
// one-time notice from src/app/accounts.ts), MT5 or VCG in a plain browser (→ Demo)
if (S.source !== 'demo' && !(S.source === 'vcg' && HAS_VCG && vcg.capabilities?.vcg) && !(S.source === 'mt5' && vcg.capabilities?.mt5) && !(S.source === 'host' && HAS_REMOTE && vcg.capabilities?.remote)) {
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
  if (src === S.source || (src === 'vcg' && !HAS_VCG) || (src === 'host' && !HAS_REMOTE)) return;
  S.source = src; store.set('source', src); S.quotes = {};
  if ((src !== 'demo' || HAS_REMOTE) && vcg.setSource) vcg.setSource(src);   // web / Android: leaving 'host' for Demo stops the phone link
  if (src === 'mt5') toast('ใช้ราคาจาก MT5 — ต้องเปิด MT5 และลาก EA PriceTrackerBridge ลงกราฟ (ดูวิธีที่ การตั้งค่า → แหล่งราคา)', 'info', 10000);
  if (src === 'demo') { DEMO.connect(); toast('ใช้ข้อมูล Demo จาก Binance สำหรับฝึก — XAUUSD ใช้ PAXG แทนทองคำ ราคาใกล้เคียงแต่ไม่เท่ากับโบรกเกอร์', 'info', 9000); }
  else DEMO.stop();
  renderWatchlist(); renderSourceSel(); loadChart();
  if (typeof renderConnect === 'function') renderConnect();
}
function renderSourceSel() {
  // the plain <select> is kept for the phone "more" page; on desktop the source pill menu (SRC_UI) switches sources
  if (!$('src-sel')) {
    ($('src-sel-home') || $('add-form')).insertAdjacentHTML('beforeend', `<div class="${SRC_ROW}"><span class="muted">แหล่งข้อมูล</span>
      <select id="src-sel" style="flex:1">${HAS_VCG ? '<option value="vcg">VCG (ราคาจริง)</option>' : ''}${HAS_REMOTE ? '<option value="host">เครื่องหลัก — MT5 บนคอม (จับคู่)</option>' : ''}<option value="mt5">MT5 — โบรกเกอร์ใดก็ได้ (EA)</option><option value="demo">Demo — Binance (ฝึก)</option></select></div>`);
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
if (HAS_REMOTE && S.source === 'host' && vcg.setSource) vcg.setSource('host');   // resume the link to the paired desktop
if (!HAS_REMOTE && S.source === 'host') { S.source = 'demo'; store.set('source', 'demo'); }
// opened from the desktop's QR (http://<computer>:8788/app/#pair=…): pair once, switch to the desktop source, and drop the
// one-time code from the address bar / history right away
if (HAS_REMOTE && /[#&]pair=/.test(location.hash) && vcg.remotePair) {
  const link = location.hash;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (_: any) { location.hash = ''; }
  setSource('host');
  vcg.remotePair(link).then((r: { ok: boolean; error?: string }) => {
    if (r.ok) toast('จับคู่กับคอมแล้ว — ใช้บัญชี MT5 เดียวกัน', 'ok', 6000);
    else toast('จับคู่ไม่สำเร็จ: ' + (r.error || ''), 'error', 9000);
    if (typeof renderConnect === 'function') renderConnect();
  });
}
if (S.source === 'demo') setTimeout(() => DEMO.connect(), 500);
vcg.onStatus(() => { if (S.source === 'demo') DEMO.connect(); });

// ---------------------------------------------------------------- candle cache (IndexedDB)
const CACHE = (() => {
  // The connection is opened once and reused. Chromium can close it under us (storage pressure, a backing-store
  // error, another context upgrading the version); a closed handle then throws "The database connection is closing"
  // on every transaction() for the rest of the session. So: forget the handle when it closes, and if a transaction
  // still hits a closed one, drop it and retry once on a fresh connection.
  let dbp: Promise<IDBDatabase> | null = null;
  const forget = (d?: IDBDatabase) => { if (d) { try { d.close(); } catch (_: any) { /* already closed */ } } dbp = null; };
  const db = () => dbp || (dbp = new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open('price-tracker', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('candles');
    r.onsuccess = () => { const d = r.result; d.onclose = () => { if (dbp) dbp = null; }; d.onversionchange = () => forget(d); res(d); };
    r.onerror = () => { dbp = null; rej(r.error); };
  }));
  const isClosed = (e: any) => !!e && (e.name === 'InvalidStateError' || /connection is clos/i.test(String(e.message)));
  /** run fn with an open connection; one retry on a fresh connection if the cached one turned out to be closed */
  async function withDb<T>(fn: (d: IDBDatabase) => Promise<T>): Promise<T> {
    const d = await db();
    try { return await fn(d); } catch (e: any) {
      if (!isClosed(e)) throw e;
      forget(d);
      return fn(await db());
    }
  }
  const key = () => `${S.source}|${S.symbol}|${S.tf}`;
  function get(k: string): Promise<{ saved: number; candles: any[] } | null> { return withDb((d) => new Promise((res) => { const q = d.transaction('candles').objectStore('candles').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); })); }
  function put(k: string, v: { saved: number; candles: any[] }) { return withDb((d) => new Promise((res) => { const t = d.transaction('candles', 'readwrite'); t.objectStore('candles').put(v, k); t.oncomplete = res; t.onerror = res; })); }
  function list(): Promise<{ key: string; saved: number }[]> {
    return withDb((d) => new Promise((res) => {
      const out: { key: string; saved: number }[] = [];
      const q = d.transaction('candles').objectStore('candles').openCursor();
      q.onsuccess = () => { const c = q.result; if (c) { out.push({ key: String(c.key), saved: (c.value && c.value.saved) || 0 }); c.continue(); } else res(out); };
      q.onerror = () => res(out);
    }));
  }
  async function prune() {
    const del = pruneKeys(await list(), 60); if (!del.length) return;
    await withDb(async (d) => { const t = d.transaction('candles', 'readwrite'); del.forEach((k) => t.objectStore('candles').delete(k)); });
  }
  return {
    list,
    /** offline sync (app/offline-sync.ts): cache another symbol at the current timeframe */
    async putFor(source: string, symbol: string, tfType: number, candles: { time: number; open: number; high: number; low: number; close: number }[]) {
      if (!candles.length) return;
      await put(`${source}|${symbol}|${tfType}`, { saved: Date.now(), candles: candles.slice(-500).map((x) => ({ time: x.time - TZ, open: x.open, high: x.high, low: x.low, close: x.close })) });
      prune().catch(() => {});
    },
    async savedAt(symbol: string, tfType: number) { const c = await get(`${S.source}|${symbol}|${tfType}`); return c ? c.saved : 0; },
    async restore() {
      try {
        const k = key(), c = await get(k);
        if (!c || !S.pendingHistory || k !== key()) return;
        S.cachedAt = c.saved;
        S.candles = c.candles.map((x: { time: number; }) => ({ ...x, time: x.time + TZ }));
        setAllData(); $('loading').classList.add('hidden');
        chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, S.candles.length - 150), to: S.candles.length + 10 });
        vcg.log('info', `แสดงกราฟจากแคช (${S.candles.length} แท่ง) ระหว่างรอข้อมูลใหม่`, null, 'cache');
      } catch (_: any) {}
    },
    async peek() { return get(key()); },
    save() {
      if (S.replay || S.pendingHistory || !S.candles.length) return;
      put(key(), { saved: Date.now(), candles: S.candles.slice(-3000).map((x: { time: number; open: any; high: any; low: any; close: any; }) => ({ time: x.time - TZ, open: x.open, high: x.high, low: x.low, close: x.close })) }).then(prune).catch(() => {});
    },
  };
})();

// ---------------------------------------------------------------- economic calendar
// events come from the provider in calendar-source.ts (the only place that knows the feed URL); cached in news.cache
export type { CalEvent };
const NEWS = (() => {
  let events: { at: number; list: CalEvent[] } = store.get('news.cache', { at: 0, list: [] });
  const warned = new Set<string>(store.get('news.warned', []));
  const ccyOf = (sym: string) => (/^XAU|^XAG/.test(sym) ? ['USD'] : /^[A-Z]{6}$/.test(sym) ? [sym.slice(0, 3), sym.slice(3)] : ['USD']);
  async function refresh(force?: boolean) {
    // provider terms (calendar-source.ts): nothing is fetched or shown in the app unless the user opted in;
    // otherwise the panel links to the provider's own website
    if (!calendarFeatures.on()) { events = { at: 0, list: [] }; store.set('news.cache', events); return render(); }
    if (!force && Date.now() - events.at < 3600e3 && events.list.length) return render();
    try {
      events = { at: Date.now(), list: await calendarSource().fetch(fetchJSON) };
      store.set('news.cache', events); vcg.log('info', `โหลดปฏิทินข่าว ${events.list.length} รายการ`, null, 'news');
    } catch (e: any) { vcg.log('warn', 'โหลดปฏิทินข่าวไม่สำเร็จ: ' + e.message, null, 'news'); }
    render();
  }
  const relevant = () => events.list.filter((e) => ccyOf(S.symbol).includes(e.ccy) && (e.impact === 'High' || e.impact === 'Medium'));
  const hhmm = (t: number) => { const d = new Date((t + TZ) * 1000); return `${['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'][d.getUTCDay()]} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
  function render() {
    let box = $('an-news');
    if (!box) { $('an-trend').insertAdjacentHTML('beforebegin', `<div class="${PANEL}" id="an-news"></div>`); box = $('an-news'); }
    if (!calendarFeatures.on()) {
      box.innerHTML = `<div class="${PANEL_H}">ข่าวสำคัญสัปดาห์นี้ (${ccyOf(S.symbol).join('/')})</div><p class="muted">ดูปฏิทินเศรษฐกิจบนเว็บ ${esc(calendarSource().name)} โดยตรง หรือเปิดใช้ปฏิทินในแอปที่ ตั้งค่ากราฟ</p>` +
        `<button class="btn" data-open-cal>${ICON.html('calendar-days', 14)} เปิดปฏิทิน ${esc(calendarSource().name)}</button>`;
      const b = box.querySelector<HTMLButtonElement>('[data-open-cal]');
      if (b) b.onclick = () => { const u = 'https://www.forexfactory.com/calendar'; if (vcg.openSite) vcg.openSite(u); else window.open(u, '_blank', 'noopener'); };
      view.dirty = true; return;
    }
    const now = Date.now() / 1000;
    const list = relevant().filter((e) => e.t > now - 3 * 3600).slice(0, 12);
    box.innerHTML = `<div class="${PANEL_H}">ข่าวสำคัญสัปดาห์นี้ (${ccyOf(S.symbol).join('/')})</div>` + (list.length ? `<table class="${STAT}"><tbody>${list.map((e) => {
      const soon = e.t - now < 1800 && e.t > now, past = e.t < now;
      return `<tr style="${past ? 'opacity:.45' : soon ? 'background:#5c4a1233' : ''}"><td><i class="imp ${e.impact === 'High' ? 'hi' : 'md'}"></i>${hhmm(e.t)}</td><td style="text-align:left">${esc(e.ccy)} ${esc(e.title)}</td><td class="muted">${esc(e.forecast || '')}</td></tr>`;
    }).join('')}</tbody></table>` : '<p class="muted">ไม่มีข่าวแรงที่เกี่ยวข้อง หรือยังโหลดไม่ได้</p>') + `<p class="muted">ข้อมูลจาก ${esc(calendarSource().name)} · <i class="imp hi"></i>= ผลกระทบสูง · เวลาตาม timezone กราฟ</p>`;
    view.dirty = true;
  }
  function check() {
    if (ui.alerts?.ownsNews?.()) return; // smart alerts (smart-alerts.ts) deliver the pre-news warnings at 15/5 min
    const now = Date.now() / 1000;
    for (const e of relevant()) {
      if (e.impact !== 'High' || e.t - now > 900 || e.t < now) continue;
      const k = e.t + e.title; if (warned.has(k)) continue;
      warned.add(k); store.set('news.warned', [...warned].slice(-100));
      const msg = `ข่าวแรงใน ${Math.round((e.t - now) / 60)} นาที: ${e.ccy} ${e.title}`;
      toast(msg, 'warn', 15000); desktopNotify('📰 ข่าวเศรษฐกิจ', msg); beep();
    }
  }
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
    if (!tip) { tip = document.createElement('div'); tip.className = NEWS_TIP; tip.setAttribute('role', 'tooltip'); $('chart').appendChild(tip); }
    const e = hit.e;
    tip.innerHTML = `<b>${esc(hhmm(e.t))}</b> · <i class="imp ${e.impact === 'High' ? 'hi' : 'md'}"></i>${esc(e.ccy)}<div>${esc(e.title)}</div>` +
      `<div class="muted">คาดการณ์ ${esc(e.forecast || '—')} · ครั้งก่อน ${esc(e.previous || '—')}</div>`;
    tip.style.left = `${Math.min(hit.x + 8, ($('chart').clientWidth || 400) - 220)}px`; tip.style.top = `${(p.point.y || 0) + 12}px`; tip.hidden = false;
  });
  refresh(); setInterval(() => refresh(), 3600e3); setInterval(check, 30000);
  calendarFeatures.onChange(() => refresh(true));
  // next relevant events for the news tab
  function upcoming(n = 4) {
    const now = Date.now() / 1000;
    return relevant().filter((e) => e.t > now - 600).slice(0, n).map((e) => ({ ...e, when: hhmm(e.t) }));
  }
  // whole week for the news page: all events, or only those for the open symbol's currencies
  const week = (onlyRelevant?: boolean) => (onlyRelevant ? relevant() : events.list).map((e) => ({ ...e, when: hhmm(e.t) }));
  return { refresh, render, draw, upcoming, week, ccys: () => ccyOf(S.symbol), loadedAt: () => events.at, events: relevant, marks: () => marks.map((m) => ({ x: m.x, t: m.e.t, title: m.e.title })) };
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
        const can = typeof vcg.appUpdate === 'function';
        t.innerHTML = `${ICON.html('sparkles', 16, 'toast-ic')}<span class="upd-msg">มีเวอร์ชันใหม่ ${esc(r.tag_name)} (ตอนนี้ ${esc(cur)})</span> ${can ? '<button class="upd-go" style="margin-left:6px;color:var(--link, #82aaff)">อัปเดตเลย</button>' : ''} <a href="${esc(r.html_url)}" target="_blank" style="color:var(--link, #82aaff)">ดูรายละเอียด</a> <button class="upd-x" style="margin-left:6px" aria-label="ปิด">${ICON.svg('x', 14)}</button>`;
        t.querySelector('.upd-x').onclick = () => t.remove();
        const go = t.querySelector('.upd-go') as unknown as HTMLButtonElement | null, msg = t.querySelector('.upd-msg') as unknown as HTMLElement;
        if (go) go.onclick = async () => {
          go.disabled = true; msg.textContent = 'กำลังเตรียมอัปเดต…';
          vcg.onAppUpdate?.((d: { pct: number; msg: string }) => { msg.textContent = `${d.msg} ${d.pct ? d.pct + '%' : ''}`; });
          try {
            const res = await vcg.appUpdate();
            msg.textContent = res.msg;
            if (!res.ok) { go.disabled = false; if (res.url) window.open(res.url, '_blank'); }
          } catch (e: any) { msg.textContent = 'อัปเดตไม่สำเร็จ: ' + (e.message || e); go.disabled = false; }
        };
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
