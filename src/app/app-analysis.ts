import { def } from '../pt';
import { view } from '../state';
import { AN } from '../legacy/core';
import { ui } from '../ui/registry';
import type { Signal } from '../core/analysis';
import { $, AN_VIEW_KEYS, S, TZ, digits, fmt, store, tf } from './app-core';
import { closeMenus } from '../chart/chart';
import { mount, flushSync } from 'svelte';
import Analysis from '../ui/tabs/Analysis.svelte';
import { analysisTick } from '../ui/tabs/analysis-view';
import * as BT from '../core/backtest-stats';
import { resolveCosts } from '../ui/backtest/costs';
import { TREND, withState, ITEM, ITEM_CHK, GROUP } from '../ui/chrome/shell';

// Price Tracker renderer · structure analysis: menu, run/render, signal notifications
// ---------------------------------------------------------------- analysis menu
const AN_ITEMS = [
  ['bounce', 'จุดเด้ง / จุดเข้าซื้อ-ขาย (โซนรอเข้า)'],
  ['liquidity', 'จุด SL เม่า / สภาพคล่อง ($$$) + การกวาด'],
  ['autofib', 'Fibo อัตโนมัติ ขาล่าสุด (61.8 / 161.8 / 261.8)'],
  ['swing', 'Swing + HH/HL/LH/LL'], ['legs', 'จำนวนแท่งในแต่ละขา'], ['structure', 'โครงสร้าง BOS / CHoCH'],
  ['zones', 'แนวรับ / แนวต้าน (โซน)'], ['patterns', 'แพทเทิร์นแท่งเทียน'], ['td', 'นับแท่ง TD Sequential 1–9'],
  ['signals', 'สัญญาณ Entry / SL / TP'], ['history', 'สัญญาณย้อนหลัง + ผลลัพธ์'],
  ['learnOnly', 'โหมดเรียนรู้: เฉพาะ setup ที่สถิติผ่าน'], ['notify', 'แจ้งเตือนเมื่อมีสัญญาณใหม่'],
];
function openAnalysisMenu() {
  const menu = $('an-menu');
  if (!menu.classList.contains('hidden')) return closeMenus();
  closeMenus();
  menu.innerHTML = `<div class="${ITEM}" style="gap:6px;justify-content:flex-start"><button id="an-all">แสดงทั้งหมด</button><button id="an-none">ซ่อนทั้งหมด</button></div><div class="${GROUP}">แสดงบนกราฟ</div>` +
    AN_ITEMS.map(([k, t]) => `<label class="${ITEM_CHK}"><input type="checkbox" data-k="${k}" ${S.an[k] ? 'checked' : ''}> ${t}</label>`).join('') +
    `<div class="${ITEM}"><span>Swing length (แท่ง)</span><input type="number" id="an-len" min="2" max="30" value="${S.an.swingLen}"></div>`;
  menu.classList.remove('hidden');
  menu.querySelectorAll('input[data-k]').forEach((i) => (i.onchange = () => { S.an[i.dataset.k] = i.checked; store.set('an', S.an); runAnalysis(); }));
  const setAll = (v: boolean) => { AN_VIEW_KEYS.forEach((k) => { S.an[k] = v && k !== 'td'; }); store.set('an', S.an); runAnalysis(); closeMenus(); openAnalysisMenu(); };
  $('an-all').onclick = (e) => { e.stopPropagation(); setAll(true); };
  $('an-none').onclick = (e) => { e.stopPropagation(); setAll(false); };
  $('an-len').onchange = () => { S.an.swingLen = Math.max(2, Math.min(30, +$('an-len').value || 5)); store.set('an', S.an); runAnalysis(); };
}
$('an-btn').onclick = (e) => { e.stopPropagation(); openAnalysisMenu(); };

// ---------------------------------------------------------------- analysis
const SETUP_TH: Record<string, string> = { pullback: 'ย่อตามเทรนด์', choch: 'กลับตัวหลัง CHoCH', sr: 'เด้งแนวรับ/ต้าน' };
const pct = (v: number|null) => (v == null ? '—' : (v * 100).toFixed(0) + '%');
const rr = (v: number|null) => (v == null ? '—' : (v >= 0 ? '+' : '') + v.toFixed(2) + 'R');

const PERF = { analyze: 0, bounce: 0, render: 0, n: 0, at: 0 };
function runAnalysis() {
  const closed = S.candles.slice(0, -1); // never analyse the candle that is still forming
  const t0 = performance.now();
  S.A = closed.length >= 50 ? AN.analyze(closed, { swingLen: S.an.swingLen, digits: digits(), rr1: +S.prefs.rr1, rr2: +S.prefs.rr2, slBuf: +S.prefs.slBuf, minSamples: +S.prefs.minSamples, maxBars: +S.prefs.maxBars }) : null;
  const t1 = performance.now();
  ui.bounce?.run();
  const t2 = performance.now();
  renderAnalysis();
  Object.assign(PERF, { analyze: Math.round(t1 - t0), bounce: Math.round(t2 - t1), render: Math.round(performance.now() - t2), n: closed.length, at: Date.now() });
  if (performance.now() - t0 > 400) vcg.log('warn', `วิเคราะห์ช้า: ${Math.round(performance.now() - t0)} ms (${closed.length} แท่ง · โครงสร้าง ${PERF.analyze} · จุดเด้ง ${PERF.bounce} · แสดงผล ${PERF.render} ms)`, null, 'perf');
  // reference prices (ref-feed.ts): analysis on screen only — no push to the API, no signal / bar alerts
  if (!S.refShown) { pushAnalysis(); ui.bounce?.checkNewSignal(); ui.alerts?.onBar(); }
  view.dirty = true;
}
function activeSignal() {
  if (!S.A || !S.A.signals.length) return null;
  const s = S.A.signals[S.A.signals.length - 1];
  return s.r2.res === 'open' && S.A.n - 1 - s.idx <= 10 ? s : null;
}
// panels: src/ui/tabs/Analysis.svelte (mounted below); this keeps the header trend badge and re-renders them
function renderAnalysis() {
  const A = S.A, badge = $('trend-badge');
  if (!A) { badge.textContent = ''; badge.className = TREND; }
  else { const tr = A.lastTrend; badge.textContent = tr === 1 ? '▲ ขาขึ้น' : tr === -1 ? '▼ ขาลง' : '◆ ไซด์เวย์'; badge.className = withState(TREND, tr === 1 ? 'up' : tr === -1 ? 'down' : 'flat'); }
  analysisTick.update((n) => n + 1); flushSync();
}

let pushTimer: ReturnType<typeof setTimeout> | undefined = undefined;
function pushAnalysis() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    const A = S.A;
    vcg.pushAnalysis(A ? {
      symbol: S.symbol, timeframe: tf().label, bars: A.n, trend: A.lastTrend === 1 ? 'up' : A.lastTrend === -1 ? 'down' : 'none',
      lastEvent: A.lastEvent && { ...A.lastEvent, time: S.candles[A.lastEvent.idx]?.time - TZ },
      swings: A.swings.slice(-10).map((s: { label: any; price: any; time: number; legBars: any; }) => ({ label: s.label, price: s.price, time: s.time - TZ, bars: s.legBars })),
      zones: A.zones.map((z: { kind: any; top: any; bottom: any; touches: any; }) => ({ kind: z.kind, top: z.top, bottom: z.bottom, touches: z.touches })),
      activeSignal: sigPayload(activeSignal()),
      lastSignal: sigPayload(A.signals[A.signals.length - 1]),
      stats: { all: A.stats.all, learned: A.stats.learned, bySetup: A.stats.bySetup, byPattern: A.stats.byPattern },
      dataTrust: trustPayload(),
      backtest: BT.summaryPayload(BT.honest(BT.signalTrades(A.signals, S.candles.slice(0, A.n).map((c: { close: number }) => c.close), A.opt.rr2, A.opt.maxBars), A.n, resolveCosts().costs)),
    } : null);
  }, 300);
}
// how live the prices behind this analysis are (src/core/data-trust.ts) — the API / Claude see it too
function trustPayload() {
  const t = ui.trust?.get(); if (!t) return null;
  return { live: t.live, market: t.state, lastTickAgeSec: t.ageSec == null ? null : Math.round(t.ageSec), spread: t.spread.spread, spreadMedian: t.spread.median, spreadWide: t.spread.wide, source: t.source, note: ui.trust!.note() };
}
function sigPayload(s: Signal | null | undefined) {
  if (!s) return null;
  return { symbol: S.symbol, timeframe: tf().label, side: s.dir === 1 ? 'BUY' : 'SELL', time: new Date((s.time - TZ) * 1000).toISOString(),
    setup: s.setup, pattern: AN.PAT[s.pattern].name, entry: s.entry, sl: s.sl, tp1: s.tp1, tp2: s.tp2, structureTarget: s.tpS,
    learned: s.learned, priorStats: s.prior, reasons: s.reasons, resultTP1: s.r1.res, resultTP2: s.r2.res };
}
const anApi = { activeSignal: () => activeSignal(), SETUP_TH, pct, rr };
for (const part of ['trend', 'signal', 'stats'] as const) mount(Analysis, { target: $('an-' + part), props: { part, api: anApi } });
export { PERF, SETUP_TH, activeSignal, openAnalysisMenu, pct, renderAnalysis, rr, runAnalysis, sigPayload };
