import { def } from '../pt';
import { ui } from '../ui/registry';
import { view } from '../state';
import { toast } from '../ui/toast';
import { AN, BOUNCE } from '../legacy/core';
import { S, TFS, TZ, drawings, fmt, saveDrawings, store, tf } from './app-core';
import { chart } from '../chart/chart';
import { indicatorValues } from '../chart/ind-chart';
import { PERF } from './app-analysis';
import { runBounce } from './app-bounce';
import { loadChart, switchSymbol } from './app-data';
import { renderTfs } from './app';
import { redraw, uid } from '../chart/draw';
import { setDrawings } from '../chart/drawings';
import { computePlan, isCentAcct, renderPlanner, savePlan } from './planner';
import { CACHE, NEWS } from './extras';
import { HEADLINES } from './news';
import type { PatternKey, Pivot, Signal } from '../core/analysis';
import type { Dir } from '../core/types';
import type { BounceResult } from '../core/bounce';
import type { Pool } from '../core/bounce';
import type { Drawing } from '../chart/types';
// Commands the local API (and the Claude MCP server on top of it) can run inside the app window.
// Read: view, candles, analysis, bounce · Act on the chart: open_chart, draw, clear_drawings · Calculator: plan.
// Times in and out are UTC unix seconds (the chart itself is shifted by the display timezone TZ).
(function () {
  if (!vcg.onApiCmd) return;   // desktop only
  const tfOf = (x: string|number) => TFS.find((t) => t.label.toLowerCase() === String(x).toLowerCase() || t.type === +x);
  const utc = (t: number) => t - TZ;
  const toChart = (t: string|number|null) => {
    if (t == null || t === '') return null;
    const s = typeof t === 'number' ? (t > 1e12 ? t / 1000 : t) : Date.parse(t) / 1000;
    return isFinite(s) ? Math.round(s) + TZ : null;
  };
  const sleep = (ms?: number) => new Promise((r) => setTimeout(r, ms));
  const bar = (c: { time: any; open: any; high: any; low: any; close: any; }) => c && { time: utc(c.time), iso: new Date(utc(c.time) * 1000).toISOString(), open: c.open, high: c.high, low: c.low, close: c.close };

  function viewInfo() {
    const c = S.candles, q = S.quotes[S.symbol];
    let range = null;
    try { const r = chart.timeScale().getVisibleRange(); if (r) range = { from: utc(r.from), to: utc(r.to) }; } catch (_: any) {}
    return {
      symbol: S.symbol, timeframe: tf().label, source: S.source, bars: c.length, lastBar: bar(c[c.length - 1]),
      quote: q ? { bid: q.bid, ask: q.ask, time: q.time, changePct: q.changePct } : null,
      visibleRange: range, timezoneOffsetSec: TZ,
      drawings: drawings.length, claudeDrawings: drawings.filter((d) => d.by === 'claude').length,
      overlays: Object.keys(S.an).filter((k) => S.an[k] === true),
    };
  }
  async function openChart({ symbol, timeframe }: { symbol?: string; timeframe?: string | number }) {
    const want = symbol ? String(symbol).toUpperCase() : S.symbol, t = timeframe != null ? tfOf(timeframe) : null;
    if (timeframe != null && !t) throw new Error('timeframe ต้องเป็นหนึ่งใน ' + TFS.map((x) => x.label).join(', '));
    const before = S.candles.length && S.candles[S.candles.length - 1].time;
    if (want !== S.symbol) { if (!(S.symbols || []).includes(want)) vcg.addSymbol(want); switchSymbol(want); }
    if (t && t.type !== S.tf) { S.tf = t.type; store.set('tf', t.type); renderTfs(); loadChart(); }
    for (let i = 0; i < 60; i++) {   // wait up to ~15 s for the new candles
      await sleep(250);
      const last = S.candles.length && S.candles[S.candles.length - 1].time;
      if (S.symbol === want && S.candles.length > 20 && (!t || S.tf === t.type) && (last !== before || i > 8)) break;
    }
    return viewInfo();
  }
  function candles({ limit = 200 } = {}) {
    const n = Math.max(1, Math.min(2000, +limit || 200));
    return { symbol: S.symbol, timeframe: tf().label, note: 'แท่งสุดท้ายคือแท่งที่ยังไม่ปิด' + (S.refShown ? ' · ราคาอ้างอิง (Binance) — ไม่ใช่ราคาโบรกเกอร์ (MT5 ปิดอยู่)' : ''), candles: S.candles.slice(-n).map(bar) };
  }
  function analysis() {
    const A = S.A; if (!A) return { note: 'ยังไม่มีข้อมูลกราฟพอสำหรับวิเคราะห์' };
    const sig = (s: Signal | null | undefined) => s && { side: s.dir === 1 ? 'BUY' : 'SELL', time: utc(s.time), setup: s.setup, pattern: AN.PAT[s.pattern] && AN.PAT[s.pattern].name,
      entry: s.entry, sl: s.sl, tp1: s.tp1, tp2: s.tp2, reasons: s.reasons, result: s.r1 && s.r1.res };
    return {
      symbol: S.symbol, timeframe: tf().label, bars: A.n, atr: A.atr[A.n - 1],
      trend: A.lastTrend === 1 ? 'up' : A.lastTrend === -1 ? 'down' : 'sideways',
      lastStructureEvent: A.lastEvent && { type: A.lastEvent.type, dir: A.lastEvent.dir, price: A.lastEvent.price, time: S.candles[A.lastEvent.idx] && utc(S.candles[A.lastEvent.idx].time) },
      swings: A.swings.slice(-12).map((s: { label: any; price: any; time: any; }) => ({ label: s.label, price: s.price, time: utc(s.time) })),
      zones: A.zones.slice(0, 10).map((z: { kind: any; top: any; bottom: any; touches: any; }) => ({ kind: z.kind, top: z.top, bottom: z.bottom, touches: z.touches })),
      lastSignals: A.signals.slice(-5).map(sig),
      stats: A.stats && { all: A.stats.all, bySetup: A.stats.bySetup },
      indicatorsOnChart: (indicatorValues().onChart as unknown[]) || [],   // values: get_indicator
    };
  }
  function bounce() {
    if (typeof runBounce === 'function' && !S.B) runBounce();
    const B = S.B; if (!B) return { note: 'ยังไม่มีข้อมูลพอ (ต้องการอย่างน้อย 60 แท่ง)' };
    const z = (x: { lo: number; hi: number; stars: any; status: any; types: any; entry: any; sl: any; tp1: any; tp2: any; rr1: number; distAtr: number; why: any[]; stat: any; }) => ({ zone: [Math.min(x.lo, x.hi), Math.max(x.lo, x.hi)], stars: x.stars, status: x.status, types: x.types,
      entry: x.entry, sl: x.sl, tp1: x.tp1, tp2: x.tp2, rr1: +x.rr1.toFixed(2), distanceAtr: +Math.abs(x.distAtr).toFixed(2),
      reasons: x.why.map((w: { neg: any; txt: string|number; }) => (w.neg ? '(-) ' : '') + w.txt), history: x.stat });
    return { symbol: S.symbol, timeframe: tf().label, price: B.price, atr: B.atr, buy: B.buy.map(z), sell: B.sell.map(z),
      liquidity: { above: B.liq.highs.slice(0, 5).map((p: Pool) => ({ price: p.price, kind: BOUNCE.poolName(p, false), strength: p.strength })),
        below: B.liq.lows.slice(0, 5).map((p: Pool) => ({ price: p.price, kind: BOUNCE.poolName(p, false), strength: p.strength })),
        recentSweeps: B.liq.sweeps.map((s: { side: any; price: any; j: number; }) => ({ side: s.side, price: s.price, barsAgo: S.A ? S.A.n - 1 - s.j : null })) },
      statsByZoneType: B.stats };
  }
  const TYPES = ['hline', 'trend', 'ray', 'rect', 'text', 'callout', 'arrowUp', 'arrowDown', 'fib', 'fibext', 'long', 'short'];
  function draw(a: { type: any; points?: { time?: any; price: string | number }[]; color?: string; text?: string; fontSize?: string | number; bg?: boolean; bold?: boolean; border?: boolean; offsetX?: string | number; offsetY?: string | number; reverse?: boolean | null; label?: string }) {
    const type = a.type; if (!TYPES.includes(type)) throw new Error('type ต้องเป็นหนึ่งใน ' + TYPES.join(', '));
    const c = S.candles; if (!c.length) throw new Error('ยังไม่มีกราฟ');
    const last = c[c.length - 1].time, span = tf().sec;
    const pts = (a.points || []).map((p, i: number) => ({ time: toChart(p.time) ?? (last - (((a.points!.length - 1 - i) * 30) * span)), price: +p.price }));
    const need = ({ hline: 1, text: 1, callout: 1, arrowUp: 1, arrowDown: 1, fibext: 3 } as Record<string, number>)[type] || 2;
    if (pts.length < need || pts.some((p: { price: number; }) => !isFinite(p.price))) throw new Error(`${type} ต้องมี ${need} จุด {time?, price}`);
    const d: Drawing = { id: uid(), type, pts: pts.slice(0, need === 1 ? 1 : need), color: a.color || (({ rect: '#2962ff', hline: '#f6c343' } as Record<string, string>)[type] || '#ab47bc'), by: 'claude' };
    if (a.text) d.text = String(a.text).slice(0, 500);
    if (type === 'text' || type === 'callout') {   // optional style: fontSize 12-24, bg (bool), bold, border
      d.size = Math.max(10, Math.min(28, +(a.fontSize ?? 0) || 14)); d.bg = a.bg !== false; d.bold = !!a.bold; d.border = a.border ?? (type === 'callout');
      if (type === 'callout') d.off = { dx: +(a.offsetX ?? 0) || 24, dy: +(a.offsetY ?? 0) || -56 };
    }
    if (type === 'fib' && a.reverse != null) d.reverse = !!a.reverse;
    if ((type === 'text' || type === 'callout') && !d.text) throw new Error(type + ' ต้องมีข้อความ');
    drawings.push(d); saveDrawings(); view.dirty = true;
    if (a.label && type !== 'text' && type !== 'callout') { d.label = String(a.label).slice(0, 200); saveDrawings(); }   // caption drawn on the shape
    toast('Claude วาด ' + type + (a.label ? ': ' + a.label : ''), 'info', 2500);
    return { ok: true, id: d.id, claudeDrawings: drawings.filter((x) => x.by === 'claude').length };
  }
  function clearDrawings({ all }: { all?: boolean } = {}) {
    const before = drawings.length;
    setDrawings(all ? [] : drawings.filter((d) => d.by !== 'claude'));
    saveDrawings(); view.dirty = true;
    return { removed: before - drawings.length };
  }
  function plan(a: { side: any; entry: any; sl: any; tp1: number|null; tp2: number|null; balance: null; riskPct: null; adds: any; spacing: number|null; mode: string; account: string; }) {
    const p = S.plan;
    const set = (k: string, v: string|number|null) => { if (v != null && v !== '') p[k] = typeof v === 'number' ? fmt(v) : String(v); };
    if (a.side) p.side = String(a.side).toLowerCase() === 'sell' ? 'sell' : 'buy';
    set('entry', a.entry); set('sl', a.sl); p.tp1 = a.tp1 != null ? fmt(a.tp1) : ''; p.tp2 = a.tp2 != null ? fmt(a.tp2) : '';
    if (a.balance != null) p.balance = String(a.balance);
    if (a.riskPct != null) { p.risk = String(a.riskPct); p.riskMode = 'pct'; }
    p.adds = String(a.adds || 0);            // each call is a fresh calculation: no scale-in unless asked
    p.spacing = a.spacing != null ? fmt(a.spacing) : '';
    if (a.mode) p.mode = a.mode === 'pyramid' ? 'pyramid' : 'avg';
    if (a.account) p.account = a.account === 'cent' ? 'cent' : a.account === 'auto' ? 'auto' : 'std';   // cent: balance in USC, lots in cent lots
    savePlan(); renderPlanner(); view.dirty = true;
    const r = computePlan();
    return { input: { side: p.side, entry: p.entry, sl: p.sl, tp1: p.tp1, tp2: p.tp2, balance: p.balance, risk: p.risk, riskMode: p.riskMode, account: p.account },
      account: isCentAcct() ? { type: 'cent', currency: 'USC', lotUnit: 'cent lot (1.00 = 0.01 standard lot)', usdPerUsc: 0.01 } : { type: 'standard', currency: 'USD', lotUnit: 'lot' },
      valuePerPricePer1Lot: r.v, pointSize: 10 ** -((S.quotes[S.symbol] || {}).digits || 2), totalLot: r.totalLot, avgEntry: r.avg, riskBudget: r.risk, maxLossAtSL: r.maxLoss,
      rows: (r.rows || []).map((x) => ({ price: x.price, lot: x.lot, cumLot: x.cumLot, avg: x.avg, lossAtSL: x.slLoss, profitTP1: x.tp1, profitTP2: x.tp2 })),
      warnings: r.warn, error: r.error || r.err || null };
  }
  async function perf() {
    const n = S.candles.length, closed = S.candles.slice(0, -1);
    const time = (f: (...a: any[]) => unknown, k = 3) => { const t = []; for (let i = 0; i < k; i++) { const a = performance.now(); f(); t.push(performance.now() - a); } return Math.round(Math.min(...t)); };
    const out: Record<string, unknown> = { symbol: S.symbol, timeframe: tf().label, bars: n, lastRun: { ...PERF } };
    if (closed.length >= 60) {
      let A: { atr: (number|null)[]; patterns: PatternKey[][]; pivots: Pivot[]; trendAt: (Dir|0)[]; }|null|undefined = null;
      out.analyzeMs = time(() => { A = AN.analyze(closed, { swingLen: S.an.swingLen, digits: 2 }); });
      out.bounceMs = time(() => BOUNCE.find(closed, A, {}));
      out.redrawMs = time(() => { view.dirty = true; redraw(); }, 5);
    }
    if (typeof CACHE !== 'undefined') { const a = performance.now(); await CACHE.peek(); out.cacheReadMs = Math.round(performance.now() - a); }
    const fr = await new Promise((res) => { let k = 0; const a = performance.now(); const f = () => (++k < 30 ? requestAnimationFrame(f) : res(Math.round((performance.now() - a) / 30 * 10) / 10)); requestAnimationFrame(f); });
    out.frameMs = fr;
    const mem = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    out.memoryMB = mem ? Math.round(mem.usedJSHeapSize / 1e6) : null;
    out.cpuCores = navigator.hardwareConcurrency;
    return out;
  }
  const CMDS: Record<string, any> = {
    perf,
    news: (a: any) => (typeof HEADLINES !== 'undefined' ? { symbol: S.symbol, headlines: HEADLINES.list(a || {}), calendar: typeof NEWS !== 'undefined' && NEWS.upcoming ? NEWS.upcoming(10) : [] } : { headlines: [] }),
    // read-only: the user's smart-alert rules and the recently fired alerts (smart-alerts.ts)
    alerts: (a: any) => {
      if (!ui.alerts) return { rules: [], history: [] };
      const L = ui.alerts.list(), n = Math.min(100, Math.max(1, Number(a && a.limit) || 20));
      const iso = (ms?: number) => (ms ? new Date(ms).toISOString() : null);
      return {
        note: 'Read-only. Alerts only notify the user; nothing is traded.',
        rules: L.rules.filter((r: any) => !(a && a.activeOnly) || r.enabled).map((r: any) => ({ id: r.id, kind: r.kind, symbol: r.symbol, tf: r.tf || null, enabled: r.enabled, once: r.once, cooldownMin: r.cooldownMin, description: r.description, lastFired: iso(r.state.lastFire), done: !!r.state.done })),
        history: L.history.slice(0, n).map((h: any) => ({ time: iso(h.time), symbol: h.symbol, tf: h.tf || null, kind: h.kind, price: h.price, title: h.title, reason: h.reason, barTimeUtc: h.barTime || null, quietHours: !!h.quiet })),
        delivery: { sound: L.cfg.sound, os: L.cfg.os, telegramWebhook: L.cfg.push, quietHours: L.cfg.quiet },
        newsCalendar: L.news || null,   // pre-news rules and chart markers run only when the user opted in
      };
    },
    // read-only: values of an indicator on the open chart (an instance on the chart by id, or any library indicator by type + params)
    indicator: (a: any) => indicatorValues(a || {}),
    view: viewInfo, open_chart: openChart, candles, analysis, bounce, draw, clear_drawings: clearDrawings, plan,
    chart_rect: () => { const r = document.getElementById('chart-wrap')!.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; },
  };
  vcg.onApiCmd(async ({ id, name, args }) => {
    try {
      const f = CMDS[name]; if (!f) throw new Error('ไม่รู้จักคำสั่ง ' + name + ' (มี: ' + Object.keys(CMDS).join(', ') + ')');
      vcg.apiResult({ id, data: await f(args || {}) });
    } catch (e: any) { vcg.apiResult({ id, error: e.message || String(e) }); }
  });
})();
