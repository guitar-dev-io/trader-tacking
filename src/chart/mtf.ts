import * as LightweightCharts from 'lightweight-charts';
// Multi-timeframe (top-down) view — see the comment below.
import { def } from '../pt';
import { view } from '../state';
import { ICON } from '../app/icons';
import { AN } from '../legacy/core';
import { $, DOWN, S, TC, TFS, THEME, TZ, UP, digits, fmt, store, tf, mk } from '../app/app-core';
import { chart, chartThemeOptions, main } from './chart';
import { dedupe, onQuotes, switchSymbol, toCandle, valid } from '../app/app-data';
import { onChartEvent } from './hooks';
import { ui } from '../ui/registry';
import { el, label, lToX, txt, yOf } from '../ui/overlay';
import { xOfT } from './draw';
import { DEMO } from '../app/extras';
import type { Candle } from '../core/types';
import { hub, linkChart, chipInfo } from './link';
import { LINK_COLORS, defaultOverlayTfs, htfOverlay, nextGroup, normGroup, type HtfOverlay, type LinkGroup } from '../core/mtf-link';
import { acquire, release, type Feed } from '../pages/dashboard/feeds';
import { chartAccount } from '../app/accounts';
import { POPX_INLINE, MTF_ROW, MTF_PANE, MTF_HEAD, MTF_CHART_WRAP, MTF_TREND, MTF_BADGE, MTF_BTN, HTF_BTN, LINK_BTN, withState } from '../ui/chrome/shell';

type Tf = { label: string; type: number; sec: number };
type Analysis = ReturnType<typeof AN.analyze>;
export interface MtfConfig { on: boolean; tf: 'auto' | number; zones: boolean; levels: boolean; /** faded HTF zones/structure on the main chart (no pane needed) */ overlay: boolean }

// Multi-timeframe (top-down) view: a higher-timeframe chart beside the main chart, its structure and zones
// drawn onto the main chart, a band showing what the main chart is looking at, and both trends in the header.
export const MTF = (() => {
  const AUTO: Record<number, number> = { 0: 2, 1: 3, 2: 4, 3: 4, 4: 5, 5: 6, 6: 6 };   // 1m→15m, 5m→1H, 15m→4H, 1H→4H, 4H→1D, 1D→1W
  const cfg: MtfConfig = { on: false, tf: 'auto', zones: true, levels: true, overlay: false, ...store.get('mtf', {}) };
  const save = () => store.set('mtf', cfg);
  const activeType = (): number | null => (cfg.on ? (cfg.tf === 'auto' ? AUTO[S.tf] : +cfg.tf) : null);
  const tfo = (): Tf => TFS.find((t) => t.type === activeType()) || TFS[4];
  // `bars` = the HTF bars shown (during Bar Replay: without the future). (was `view`, which shadowed the redraw flag)
  let candles: Candle[] = [], bars: Candle[] = [], A: Analysis | null = null, pending = false, hoverT: number | null = null, mdirty = true, err = '';

  // ---------------- layout
  const row = mk('div'); row.id = 'chart-row'; row.className = MTF_ROW;
  $('chart-wrap').before(row); row.appendChild($('chart-wrap'));
  const pane = mk('div'); pane.id = 'mtf-pane'; pane.className = MTF_PANE + ' hidden';
  pane.innerHTML = `<div class="${MTF_HEAD}"><b id="mtf-title"></b><span id="mtf-trend" class="${MTF_TREND}"></span><span class="grow"></span>
    <select id="mtf-tf" title="Timeframe ใหญ่"><option value="auto">อัตโนมัติ</option>${TFS.map((t: Tf) => `<option value="${t.type}">${t.label}</option>`).join('')}</select>
    <label class="chk" title="วาดโซนของ TF ใหญ่ลงบนกราฟหลัก"><input type="checkbox" id="mtf-zones"> โซน</label>
    <label class="chk" title="เส้น Swing High/Low ล่าสุดของ TF ใหญ่บนกราฟหลัก"><input type="checkbox" id="mtf-levels"> สวิง</label>
    <button id="mtf-x" class="${POPX_INLINE}" title="ปิด" aria-label="ปิด">${ICON.svg('x', 16)}</button></div>
    <div id="mtf-chart-wrap" class="${MTF_CHART_WRAP}"><div id="mtf-chart"></div><div id="mtf-msg" class="hidden"></div></div>`;
  row.appendChild(pane);
  $('an-btn').closest('.dropdown').insertAdjacentHTML('afterend', `<button id="mtf-btn" class="${MTF_BTN}" title="ดูหลาย Timeframe (top-down)"><i>${ICON.svg('layers', 16)}</i>MTF</button>`);
  $('trend-badge').insertAdjacentHTML('afterend', '<span id="mtf-badge"></span>');
  $('mtf-btn').insertAdjacentHTML('afterend', `<button id="htf-btn" class="${HTF_BTN}" title="โซน/โครงสร้างของ TF ใหญ่ (เช่น 4H + 1D บนกราฟ 15m) แสดงจาง ๆ บนกราฟนี้ พร้อมป้าย TF"><i>${ICON.svg('layers', 16)}</i>HTF</button>`
    + `<button id="link-btn" class="${LINK_BTN}"><i>${ICON.svg('link', 16)}</i><b id="link-g"></b></button>`);

  const mch: any = LightweightCharts.createChart($('mtf-chart'), {
    autoSize: true,
    ...chartThemeOptions(10),
    crosshair: { ...chartThemeOptions(10).crosshair, mode: LightweightCharts.CrosshairMode.Normal },
    timeScale: { borderColor: TC().border, timeVisible: true, secondsVisible: false, rightOffset: 6 },
  });
  THEME.onChange(() => mch.applyOptions(chartThemeOptions(10)));
  let ms: any = null;
  function buildSeries(): void {
    if (ms) mch.removeSeries(ms);
    ms = mch.addSeries(LightweightCharts.CandlestickSeries, { upColor: UP, downColor: DOWN, borderVisible: false, wickUpColor: UP, wickDownColor: DOWN,
      priceFormat: { type: 'price', precision: digits(), minMove: 1 / 10 ** digits() }, priceLineVisible: true });
    ms.setData(bars);
  }
  buildSeries();
  const NS = 'http://www.w3.org/2000/svg';
  const msvg = document.createElementNS(NS, 'svg');
  msvg.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:3;overflow:hidden';
  $('mtf-chart-wrap').appendChild(msvg);
  const mel = (tag: string, a: Record<string, string | number>) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, String(a[k])); msvg.appendChild(e); return e; };
  const mtxt = (x: number, y: number, s: string, c: string, anchor = 'middle', size = 10, w = 600) => { const t = mel('text', { x, y, fill: c, 'font-size': size, 'font-weight': w, 'text-anchor': anchor, 'font-family': '-apple-system, sans-serif' }); t.textContent = s; };

  // ---------------- data
  function load(): void {
    if (!cfg.on) return;
    candles = []; bars = []; A = null; pending = true; err = ''; ms.setData([]); showMsg('กำลังโหลด ' + tfo().label + '…');
    $('mtf-title').textContent = `${S.symbol} · ${tfo().label}`;
    const req = { symbol: S.symbol, candleType: activeType()!, to: new Date().toISOString(), inclusive: true, limit: 600, slot: 'mtf', account: chartAccount() };   // same MT5 account as the main chart
    if (S.source === 'demo') DEMO.requestChart(req); else vcg.requestChart(req);
    if (S.source === 'demo') DEMO.connect();
  }
  function onMsg(m: any): void {
    if (!cfg.on || !m) return;
    if (m.type === 'chartAuthRenew') return showMsg('ต่อ token ใหม่…');
    if (m.type === 'chartError') { err = (m.data && m.data.message) || 'error'; return showMsg('โหลดไม่สำเร็จ: ' + err); }
    if (m.type !== 'chart' || !m.data) return;
    const d = m.data, sym = d.symbol || (d.history && d.history.symbol);
    if (sym && sym !== S.symbol) return;
    if (d.history && d.history.candles && pending) {
      const arr: Candle[] = d.history.candles.map(toCandle).filter(valid).sort((a: Candle, b: Candle) => a.time - b.time);
      const q = S.quotes[S.symbol], lastC = arr[arr.length - 1];
      if (q && lastC && Math.abs(lastC.close - q.bid) / q.bid > 0.25) return;   // belongs to a previous symbol
      pending = false; candles = dedupe(arr); showMsg('');
      refresh(true);
    }
    if (d.updates && d.updates.candles && !pending) for (const c of d.updates.candles.map(toCandle).filter(valid)) upsert(c);
  }
  function upsert(c: Candle): void {
    if (!candles.length) return;
    const last = candles[candles.length - 1];
    if (c.time < last.time) return;
    const isNew = c.time > last.time;
    if (isNew) candles.push(c); else candles[candles.length - 1] = c;
    refresh(isNew);
  }
  function onQuote(q: { symbol: string; bid?: number | null; time: string }): void {
    if (!cfg.on || S.replay || q.symbol !== S.symbol || !candles.length || q.bid == null) return;
    const bid = q.bid, t = Math.floor(Date.parse(q.time) / 1000) + TZ, last = candles[candles.length - 1], sec = tfo().sec;
    if (sec <= 14400 && t >= last.time + sec) { candles.push({ time: Math.floor((t - TZ) / sec) * sec + TZ, open: bid, high: bid, low: bid, close: bid }); refresh(true); }
    else { last.close = bid; last.high = Math.max(last.high, bid); last.low = Math.min(last.low, bid); refresh(false); }
  }
  // During Bar Replay: hide future HTF bars and rebuild the current HTF bar from the replayed lower-TF bars (no look-ahead).
  function computeView(): Candle[] {
    if (!S.replay || !S.candles.length) return candles;
    const rt = S.candles[S.candles.length - 1].time;
    const vis = candles.filter((c) => c.time <= rt);
    if (!vis.length) return vis;
    const lastT = vis[vis.length - 1].time, part = (S.candles as Candle[]).filter((c) => c.time >= lastT);
    if (part.length) vis[vis.length - 1] = { time: lastT, open: part[0].open, high: Math.max(...part.map((c) => c.high)), low: Math.min(...part.map((c) => c.low)), close: part[part.length - 1].close };
    return vis;
  }
  let lastLen = 0;
  function refresh(full: boolean): void {
    bars = computeView();
    if (full || bars.length !== lastLen) {
      ms.setData(bars);
      const closed = bars.slice(0, -1);
      A = closed.length >= 50 ? AN.analyze(closed, { swingLen: S.an.swingLen, digits: digits(), rr1: +S.prefs.rr1, rr2: +S.prefs.rr2, slBuf: +S.prefs.slBuf }) : null;
      if (lastLen === 0 && bars.length) mch.timeScale().setVisibleLogicalRange({ from: Math.max(0, bars.length - 90), to: bars.length + 5 });
      lastLen = bars.length;
      renderBadges();
    } else if (bars.length) ms.update(bars[bars.length - 1]);
    mdirty = true; view.dirty = true;
  }
  const replaySync = () => { if (cfg.on) refresh(true); for (const o of ovs) if (o.feed) { o.key = ''; ovCompute(o, o.feed); } };

  // ---------------- header / badges
  function renderBadges(): void {
    const b = $('mtf-badge'), t = $('mtf-trend');
    if (!cfg.on || !A) { b.textContent = ''; b.className = ''; t.textContent = ''; return; }
    const tr = A.lastTrend, txtT = tr === 1 ? '▲ ขาขึ้น' : tr === -1 ? '▼ ขาลง' : '◆ ไซด์เวย์', cls = tr === 1 ? 'up' : tr === -1 ? 'down' : 'flat';
    b.textContent = `${tfo().label} ${tr === 1 ? '▲' : tr === -1 ? '▼' : '◆'}`; b.className = withState(MTF_BADGE, cls); b.title = `เทรนด์ ${tfo().label}: ${txtT}`;
    t.textContent = txtT; t.className = withState(MTF_TREND, cls);
    const lt = S.A ? S.A.lastTrend : 0;
    if (A && S.A && tr && lt && tr !== lt) b.title += ` — สวนกับ ${tf().label} (ระวังการเทรดสวนเทรนด์ใหญ่)`;
  }
  function showMsg(s: string): void { const m = $('mtf-msg'); m.textContent = s; m.classList.toggle('hidden', !s); }

  // ---------------- drawing in the HTF pane
  const idxOf = (t: number): number | null => {   // fractional index of a time inside `bars`
    const c = bars, n = c.length; if (!n) return null;
    const sec = tfo().sec;
    if (t <= c[0].time) return (t - c[0].time) / sec;
    if (t >= c[n - 1].time) return n - 1 + (t - c[n - 1].time) / sec;
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m].time <= t) lo = m; else hi = m; }
    return lo + (t - c[lo].time) / (c[hi].time - c[lo].time);
  };
  const mx = (t: number): number | null => { const l = idxOf(t); return l == null ? null : lToX(mch.timeScale(), l); };
  const my = (p: number): number | null => ms.priceToCoordinate(p);
  function drawPane(): void {
    if (!mdirty || !cfg.on) return; mdirty = false;
    const r = $('mtf-chart').getBoundingClientRect();
    const W = r.width - mch.priceScale('right').width(), H = mch.panes()[0] ? mch.panes()[0].getHeight() : r.height;
    msvg.setAttribute('width', String(Math.max(0, W))); msvg.setAttribute('height', String(Math.max(0, H))); msvg.textContent = '';
    if (!bars.length) return;
    // band = what the main chart is showing
    const vr = chart.timeScale().getVisibleRange();
    if (vr && S.candles.length) {
      const x1 = mx(vr.from), x2 = mx(vr.to);
      if (x1 != null && x2 != null) { mel('rect', { x: Math.max(0, x1), y: 0, width: Math.max(2, Math.min(W, x2) - Math.max(0, x1)), height: H, fill: '#2962ff14', stroke: '#2962ff55' }); mtxt(Math.max(0, x1) + 4, H - 6, `มุมมอง ${tf().label}`, '#82aaff', 'start', 9.5, 500); }
    }
    if (A) {
      for (const z of A.zones) {
        const yt = my(z.top), yb = my(z.bottom), x0 = Math.max(0, mx(bars[z.first].time) ?? 0); if (yt == null || yb == null) continue;
        const col = z.kind === 'support' ? UP : DOWN;
        mel('rect', { x: x0, y: Math.min(yt, yb), width: Math.max(0, W - x0), height: Math.max(2, Math.abs(yb - yt)), fill: col + '1f', stroke: col + '66', 'stroke-dasharray': '2 3' });
      }
      const sw = A.swings.slice(-14);
      if (sw.length > 1) mel('polyline', { points: sw.map((s) => `${mx(bars[s.i].time)},${my(s.price)}`).join(' '), fill: 'none', stroke: TC().muted, 'stroke-width': 1.2, 'stroke-opacity': 0.8 });
      for (const s of sw) {
        const x = mx(bars[s.i].time), y = my(s.price); if (x == null || y == null) continue;
        const good = s.label === 'HH' || s.label === 'HL';
        mtxt(x, s.type === 'H' ? y - 7 : y + 14, s.label, s.label.length === 1 ? '#9aa0ad' : good ? UP : DOWN);
      }
      for (const e of A.events.slice(-6)) {
        const x1 = mx(bars[e.from].time), x2 = mx(bars[e.idx].time), y = my(e.price); if (x1 == null || x2 == null || y == null) continue;
        const col = e.dir === 1 ? UP : DOWN;
        mel('line', { x1, y1: y, x2, y2: y, stroke: col, 'stroke-dasharray': '4 3' }); mtxt((x1 + x2) / 2, e.dir === 1 ? y - 3 : y + 11, e.type, col, 'middle', 9.5);
      }
    }
    if (hoverT != null) { const x = mx(hoverT); if (x != null) mel('line', { x1: x, y1: 0, x2: x, y2: H, stroke: '#ffffff66', 'stroke-dasharray': '3 3' }); }
  }
  (function loop() { drawPane(); requestAnimationFrame(loop); })();
  mch.timeScale().subscribeVisibleLogicalRangeChange(() => { mdirty = true; });
  new ResizeObserver(() => { mdirty = true; }).observe($('mtf-chart'));
  $('mtf-chart-wrap').addEventListener('wheel', () => { mdirty = true; }, { passive: true });
  $('mtf-chart-wrap').addEventListener('pointermove', (e: PointerEvent) => { if (e.buttons) mdirty = true; }, { passive: true });
  chart.timeScale().subscribeVisibleLogicalRangeChange(() => { mdirty = true; });
  chart.subscribeCrosshairMove((p: any) => { const t = p && p.time != null ? p.time : null; if (t !== hoverT) { hoverT = t; mdirty = true; } });
  // click on the HTF chart → move the main chart there
  mch.subscribeClick((p: any) => {
    if (!p || p.time == null || !S.candles.length) return;
    const vr = chart.timeScale().getVisibleRange(); const span = vr ? vr.to - vr.from : tf().sec * 120;
    const t = Math.max(S.candles[0].time + span / 2, p.time + tfo().sec / 2);
    try { chart.timeScale().setVisibleRange({ from: t - span / 2, to: t + span / 2 }); } catch (_: any) {}
  });

  // ---------------- HTF levels drawn on the main chart (called from draw.js redraw)
  function drawOnMain(W: number): void {
    drawOverlay(W);
    if (!cfg.on || !A || !bars.length) return;
    const L = tfo().label, col = '#ce93d8';
    if (cfg.zones) for (const z of A.zones) {
      const yt = yOf(z.top), yb = yOf(z.bottom); if (yt == null || yb == null) continue;
      const x0 = Math.max(0, xOfT(bars[z.first].time) ?? 0), zc = z.kind === 'support' ? UP : DOWN;
      el('rect', { x: x0, y: Math.min(yt, yb), width: Math.max(0, W - x0), height: Math.max(2, Math.abs(yb - yt)), fill: zc + '14', stroke: col, 'stroke-width': 1.2, 'stroke-opacity': 0.7 });
      txt(Math.max(x0, 0) + 6, Math.min(yt, yb) - 3, `${L} ${z.kind === 'support' ? 'แนวรับ' : 'แนวต้าน'} ×${z.touches}`, col, 'start', 10, 600);
    }
    if (cfg.levels) {
      const lastH = [...A.swings].reverse().find((s) => s.type === 'H'), lastL = [...A.swings].reverse().find((s) => s.type === 'L');
      for (const s of [lastH, lastL]) {
        if (!s) continue; const y = yOf(s.price); if (y == null) continue;
        el('line', { x1: 0, y1: y, x2: W, y2: y, stroke: col, 'stroke-width': 1.2, 'stroke-dasharray': '8 4' });
        label(70, y + 4, `${L} ${s.label} ${fmt(s.price)}`, '#6a1b9a', '#fff', 'start');
      }
    }
  }

  // ---------------- HTF overlay: zones / structure of the higher timeframes, faded, on the main chart
  // Data: the dashboard's shared chart feeds (one per symbol + timeframe, src/pages/dashboard/feeds.ts). Only CLOSED
  // HTF bars are analysed, and during Bar Replay only those closed by the replay time (no look-ahead).
  type Ov = { tf: Tf; wid: string; feed: Feed | null; data: HtfOverlay | null; key: string };
  let ovs: Ov[] = [];
  function ovCompute(o: Ov, f: Feed): void {
    const sec = o.tf.sec; let hb: Candle[] = f.candles;
    if (S.replay && S.candles.length) { const rt = S.candles[S.candles.length - 1].time + tf().sec; hb = hb.filter((c) => c.time + sec <= rt); }
    else hb = hb.slice(0, -1);                          // the forming HTF bar is not analysed
    const lastB = hb[hb.length - 1];
    const key = lastB ? `${hb.length}:${lastB.time}:${lastB.close}:${S.an.swingLen}` : '';
    if (key === o.key) return; o.key = key;
    const HA = hb.length >= 50 ? AN.analyze(hb, { swingLen: S.an.swingLen, digits: digits(), rr1: +S.prefs.rr1, rr2: +S.prefs.rr2, slBuf: +S.prefs.slBuf }) : null;
    o.data = HA ? htfOverlay(HA, hb, o.tf.label) : null;
    view.dirty = true;
  }
  function ovTeardown(): void { for (const o of ovs) release(o.wid); ovs = []; }
  function ovSetup(): void {
    ovTeardown();
    if (!cfg.overlay || !S.symbol) return;
    ovs = (defaultOverlayTfs(TFS, tf().sec) as Tf[]).map((t, k) => {
      const o: Ov = { tf: t, wid: 'main-htf' + k, feed: null, data: null, key: '' };
      o.feed = acquire(S.symbol, t.type, o.wid, { update: (f) => ovCompute(o, f) });
      if (o.feed && o.feed.candles.length) ovCompute(o, o.feed);
      return o;
    });
    if (ovs.some((o) => !o.feed)) vcg.log('warn', 'HTF overlay: ช่องโหลดกราฟเต็ม (ใช้ร่วมกับแดชบอร์ด สูงสุด 6) — บาง TF ไม่แสดง', null, 'chart');
  }
  function drawOverlay(W: number): void {
    if (!cfg.overlay) return;
    for (const o of ovs) {
      const D = o.data; if (!D) continue;
      if (cfg.on && o.tf.type === activeType()) continue;          // the MTF pane already draws this timeframe
      for (const z of D.zones) {
        const yt = yOf(z.top), yb = yOf(z.bottom); if (yt == null || yb == null) continue;
        const x0 = Math.max(0, xOfT(z.from) ?? 0), zc = z.kind === 'support' ? UP : DOWN;
        el('rect', { x: x0, y: Math.min(yt, yb), width: Math.max(0, W - x0), height: Math.max(2, Math.abs(yb - yt)), fill: zc + '0f', stroke: zc, 'stroke-opacity': 0.35, 'stroke-dasharray': '4 4', class: 'htf-zone' });
        txt(Math.max(x0, 0) + 6, Math.min(yt, yb) - 3, `HTF ${z.label}`, zc, 'start', 9.5, 600).setAttribute('opacity', '0.7');
      }
      for (const l of D.levels) {
        const y = yOf(l.price); if (y == null) continue;
        const x0 = Math.max(0, xOfT(l.from) ?? 0), c = l.kind === 'event' ? '#ce93d8' : TC().muted;
        el('line', { x1: x0, y1: y, x2: W, y2: y, stroke: c, 'stroke-width': 1, 'stroke-opacity': 0.45, 'stroke-dasharray': '6 5', class: 'htf-level' });
        txt(W - 6, y - 3, `${l.label} ${fmt(l.price)}`, c, 'end', 9.5, 500).setAttribute('opacity', '0.7');
      }
    }
  }
  function setOverlay(v: boolean): void {
    cfg.overlay = v; save(); $('htf-btn').classList.toggle('active', v);
    ovSetup(); view.dirty = true;
  }
  $('htf-btn').onclick = () => setOverlay(!cfg.overlay);
  $('htf-btn').classList.toggle('active', cfg.overlay);

  // ---------------- link group of the main chart (A/B/C): symbol, time range and crosshair follow the group
  let linkG: LinkGroup | null = normGroup(store.get('link.main', null)), lastSym = S.symbol as string;
  let tKey = '', tCache: number[] = [];
  const mainTimes = (): number[] => {
    const c = S.candles as Candle[], k = `${c.length}:${c[0]?.time}:${c[c.length - 1]?.time}`;
    if (k !== tKey) { tKey = k; tCache = c.map((x) => x.time); }
    return tCache;
  };
  linkChart({ id: 'main', group: () => linkG, chart, series: () => main, sec: () => tf().sec, times: mainTimes, offset: () => TZ,
    setSymbol: (sym) => { if (sym && sym !== S.symbol) { lastSym = sym; switchSymbol(sym); } } });
  function renderChip(): void {
    const b = $('link-btn'), info = chipInfo(linkG);
    $('link-g').textContent = info.text; b.title = info.title; b.classList.toggle('active', !!linkG);
    b.style.setProperty('--lk', linkG ? LINK_COLORS[linkG] : '');
    b.dataset.g = linkG || '';
  }
  function setLink(g: LinkGroup | null): void {
    linkG = g; store.set('link.main', g); renderChip();
    if (g) hub.publish('main', { kind: 'symbol', symbol: S.symbol });   // the chart you just linked leads: the group takes its symbol
  }
  $('link-btn').onclick = () => setLink(nextGroup(linkG));
  renderChip();

  // ---------------- toggles
  function setOn(v: boolean): void {
    cfg.on = v; save();
    pane.classList.toggle('hidden', !v); $('mtf-btn').classList.toggle('active', v); document.body.classList.toggle('mtf-on', v);
    if (v) { buildSeries(); load(); } else { candles = []; bars = []; A = null; renderBadges(); }
    view.dirty = true;
    if (S.source === 'demo') DEMO.connect();
  }
  $('mtf-btn').onclick = () => setOn(!cfg.on);
  $('mtf-x').onclick = () => setOn(false);
  $('mtf-tf').value = String(cfg.tf);
  $('mtf-tf').onchange = () => { cfg.tf = $('mtf-tf').value === 'auto' ? 'auto' : +$('mtf-tf').value; save(); load(); };
  $('mtf-zones').checked = cfg.zones; $('mtf-zones').onchange = () => { cfg.zones = $('mtf-zones').checked; save(); view.dirty = true; };
  $('mtf-levels').checked = cfg.levels; $('mtf-levels').onchange = () => { cfg.levels = $('mtf-levels').checked; save(); view.dirty = true; };

  // reload the HTF whenever the main chart reloads (symbol / timeframe / source / timezone change)
  onChartEvent('load', () => {
    if (cfg.on) { buildSeries(); load(); }
    if (cfg.overlay) ovSetup();
    if (S.symbol !== lastSym) { lastSym = S.symbol; hub.publish('main', { kind: 'symbol', symbol: S.symbol }); }   // dropped while a link delivery is running
  });
  onQuotes((list: any[]) => { for (const q of list) onQuote(q); });

  // Phones: a normal single chart (switch timeframe by tapping) — the split view is a desktop feature.
  const isMobile = () => document.body.classList.contains('mobile');
  if (isMobile()) { $('mtf-btn').classList.add('hidden'); $('htf-btn').classList.add('hidden'); $('link-btn').classList.add('hidden'); }
  setTimeout(() => { setOn(cfg.on && !isMobile()); if (cfg.overlay && !isMobile()) ovSetup(); }, 0);
  return { onMsg, drawOnMain, replaySync, activeType, setOn, setOverlay, setLink, link: () => linkG, overlays: () => ovs.map((o) => ({ tf: o.tf.label, n: o.feed ? o.feed.candles.length : 0, zones: o.data ? o.data.zones.length : 0, levels: o.data ? o.data.levels.length : 0 })), get A() { return A; } };
})();

ui.mtf = MTF;
def({ MTF: [() => MTF] });
