// Indicators on the chart: series per output (line / step / dots / histogram / candles), panes (add, remove,
// reorder, resize), the legend with live values (show/hide, settings, remove, pane up/down), the indicator picker
// and the per-instance settings dialog. Values come from the pure library src/core/indicators; user scripts
// (src/chart/custom.ts) run as before.
//
// Recompute policy: everything on a new / closed bar or a settings change; on a live tick (at most once a second)
// only the last bar: causal indicators are recomputed on a tail of the bars and only their last point is sent to
// the chart; path-dependent and cumulative ones (SAR, SuperTrend, OBV, VWAP, pivots…) and scripts run in full.
//
// chart.ts owns the chart: it imports this module and calls initIndicators() once the chart exists (no import
// back, so module evaluation order stays as in src/app.ts).
import { mount, unmount } from 'svelte';
import * as LIB from '../core/indicators/index';
import type { CalcContext, CalcResult, IndicatorDef, OutputDef, Params } from '../core/indicators/index';
import { CUSTOM, type CustomResult } from './custom';
import * as M from './ind-model';
import type { Ind } from './ind-model';
import { CandlestickSeries, DOWN, HistogramSeries, IND_COLORS, LineSeries, LineStyle, S, TC, TZ, UP, esc, fmt, store, tf, tgt, $ } from '../app/app-core';
import { ICON } from '../app/icons';
import { view } from '../state';
import { def } from '../pt';
import IndicatorPicker from '../ui/indicators/IndicatorPicker.svelte';
import IndicatorSettings from '../ui/indicators/IndicatorSettings.svelte';
import type { Candle } from '../core/types';
import { LEGEND_ROW, LEGEND_IND, LEGEND_BADGE } from '../ui/chrome/shell';

export type { Ind } from './ind-model';
/** a user script (store 'scripts') */
export interface Script { id: number; name: string; code: string }
type LwChart = any; type LwSeries = any;
interface Host { chart: LwChart; main: () => LwSeries | null; priceFormat: () => unknown; openScriptEditor: (id?: number | null) => void }
interface IndSeries { ind: Ind; key: string; out?: OutputDef; series: LwSeries; kind: string; custom?: boolean; color?: string | null; offset: number; last?: number | null; len?: number; firstT?: number; lastT?: number; pane: number }
interface Cached { r: CalcResult; sig: string; len: number; t0: number; tN: number }

let H!: Host;
let indSeries: IndSeries[] = [];
const cache = new Map<number, Cached>();
export const customOut = new Map<number, CustomResult>();   // ind.id → last run of a user script
const secondary = new Map<number, { sym: string; candles: Candle[] }>();   // correlation: the other symbol's bars

// path-dependent / cumulative: a tail of the bars would give a different last value → full run on ticks too
const FULL_ON_TICK = new Set(['psar', 'supertrend', 'zigzag', 'fractals', 'obv', 'ad', 'chaikinosc', 'pvt', 'nvi', 'pvi', 'vwap', 'avwap', 'vprofile', 'pivots', 'prevhl', 'sessionhl', 'adr', 'linregch', 'correl', 'klinger', 'candles', 'tdseq']);

// ---------------------------------------------------------------- state / persistence
const scripts = (): Script[] => S.scripts as Script[];
const scriptOf = (ind: Ind): Script | undefined => scripts().find((s) => s.id === ind.scriptId);
const defOf = (ind: Ind): IndicatorDef | undefined => (ind.type === 'custom' ? undefined : LIB.get(ind.type));
export const inds = (): Ind[] => S.inds as Ind[];
/** (re)load the one list shown on every symbol from the store (migrates the old built-in format once) */
function loadList(): void { S.inds = M.loadFor(store); cache.clear(); customOut.clear(); }
export function persist(): void { M.saveFor(store, inds()); }
const PANE_SIZES = 'inds.panes';

export function indName(ind: Ind): string {
  if (ind.type === 'custom') { const sc = scriptOf(ind); return (sc ? sc.name : '(ลบแล้ว)') + (Object.keys(ind.params || {}).length ? ' ' + Object.values(ind.params).join(', ') : ''); }
  const d = defOf(ind); return d ? LIB.label(d, M.paramsOf(ind, d)) : ind.type + ' (ไม่รู้จัก)';
}
function runCustom(ind: Ind): CustomResult {
  const sc = scriptOf(ind);
  if (!sc) return { plots: [], hlines: [], markers: [], inputs: {}, error: 'ไม่พบสคริปต์' };
  const out = CUSTOM.run(sc.code, S.candles, ind.params || {});
  if (out.error && customOut.get(ind.id)?.error !== out.error) vcg.log('error', `indicator "${sc.name}": ${out.error}`, null, 'script');
  ind.params = { ...out.inputs } as Record<string, number>;
  customOut.set(ind.id, out);
  return out;
}

// ---------------------------------------------------------------- computing
function calcCtx(ind: Ind): CalcContext {
  const vr = H.chart.timeScale().getVisibleLogicalRange?.();
  const n = S.candles.length, range: [number, number] | null = vr ? [Math.max(0, Math.floor(vr.from)), Math.min(n - 1, Math.ceil(vr.to))] : null;
  return { tfSec: tf().sec, tzOffset: TZ, secondary: secondary.get(ind.id)?.candles || null, range };
}
function compute(ind: Ind, d: IndicatorDef): CalcResult {
  const c = S.candles as Candle[], ctx = calcCtx(ind), p = M.paramsOf(ind, d);
  const sig = JSON.stringify(p) + '|' + (d.id === 'vprofile' ? String(ctx.range) : '') + '|' + (d.secondary ? secondary.get(ind.id)?.candles.length : '');
  const k = cache.get(ind.id), last = c[c.length - 1];
  // same bars, same params, same last bar → reuse
  if (k && k.sig === sig && k.len === c.length && k.t0 === c[0]?.time && k.tN === (last ? last.time * 1e3 + last.close : 0)) return k.r;
  let r: CalcResult;
  try { r = d.calc(c, p, ctx); } catch (e) { vcg.log('error', `indicator ${d.name}: ${(e as Error).message}`, null, 'chart'); r = { values: {} }; }
  cache.set(ind.id, { r, sig, len: c.length, t0: c[0]?.time, tN: last ? last.time * 1e3 + last.close : 0 });
  return r;
}
/** the last values on a live tick: a tail long enough for the warm-up of the longest input */
function computeTail(ind: Ind, d: IndicatorDef): CalcResult {
  const c = S.candles as Candle[], p = M.paramsOf(ind, d);
  const longest = Math.max(1, ...d.inputs.filter((i) => i.type === 'int').map((i) => +(p[i.key] as number) || 0));
  const n = Math.min(c.length, Math.max(600, longest * 12 + 50));
  return d.calc(c.slice(c.length - n), p, { ...calcCtx(ind), range: null });
}

// ---------------------------------------------------------------- series
const lineStyle = (s?: string) => (s === 'dashed' ? LineStyle.Dashed : s === 'dotted' ? LineStyle.Dotted : LineStyle.Solid);
function paneFormat(d: IndicatorDef): unknown {
  if (d.placement === 'overlay' || d.format === 'price') return H.priceFormat();
  if (d.format === 'volume') return { type: 'volume' };
  const p = typeof d.format === 'number' ? d.format : 2; return { type: 'price', precision: p, minMove: 1 / 10 ** p };
}
function addOutputSeries(ind: Ind, d: IndicatorDef, o: OutputDef, pane: number, p: Params): IndSeries | null {
  const chart = H.chart, color = M.outColor(ind, d, o.key), w = M.outWidth(ind, d, o.key), pf = paneFormat(d), sub = pane > 0;
  let s: LwSeries;
  switch (o.kind) {
    case 'value': return null;
    case 'histogram': s = chart.addSeries(HistogramSeries, { color, priceLineVisible: false, lastValueVisible: false, priceFormat: pf }, pane); break;
    case 'candles': s = chart.addSeries(CandlestickSeries, { upColor: color, downColor: (ind.colors && ind.colors[o.key + '_dn']) || o.color2 || DOWN, borderVisible: false, wickUpColor: color, wickDownColor: o.color2 || DOWN, priceLineVisible: false, lastValueVisible: false, priceFormat: pf }, pane); break;
    case 'dots': s = chart.addSeries(LineSeries, { color, lineVisible: false, pointMarkersVisible: true, pointMarkersRadius: Math.max(1, w), priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, priceFormat: pf }, pane); break;
    default: s = chart.addSeries(LineSeries, { color, lineWidth: w, lineStyle: lineStyle(o.style), lineType: o.kind === 'step' ? 1 : 0, priceLineVisible: false, lastValueVisible: sub, crosshairMarkerVisible: false, priceFormat: pf }, pane);
  }
  return { ind, key: o.key, out: o, series: s, kind: o.kind, offset: LIB.offsetOf(o, p), pane };
}

export function buildIndicators(): void {
  if (!H) return;
  const chart = H.chart;
  indSeries.forEach((x) => chart.removeSeries(x.series)); indSeries = [];
  for (let i = chart.panes().length - 1; i > 0; i--) if (chart.panes()[i].getSeries().length === 0) chart.removePane(i);
  const list = inds();
  // pane groups that will get at least one series, in the user's order
  const drawn = (x: Ind) => { const d = defOf(x); return !x.hidden && !!d && d.placement === 'pane' && d.outputs.some((o) => o.kind !== 'value' && M.outShown(x, d, o.key)); };
  const groups = M.paneOrder(list.filter(drawn));
  let nextPane = groups.length;
  const paneGroup: number[] = [0];   // chart pane index → group (0 = price)
  groups.forEach((g, k) => { paneGroup[k + 1] = g; });
  const firstInPane = new Set<number>();
  for (const ind of list) {
    if (ind.hidden) continue;
    if (ind.type === 'custom') {
      const out = runCustom(ind);
      let sub: number | null = null;
      out.plots.forEach((pl, k) => {
        let p = 0;
        if (pl.pane === 'sub') { if (sub == null) { sub = ++nextPane; paneGroup[sub] = -ind.id; } p = sub; }
        const color = (ind.colors && ind.colors[String(k)]) || pl.color || IND_COLORS[k % IND_COLORS.length];
        const s = pl.type === 'histogram'
          ? chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'price', precision: 4, minMove: 0.0001 } }, p)
          : chart.addSeries(LineSeries, { color, lineWidth: pl.width, priceLineVisible: false, lastValueVisible: p > 0, crosshairMarkerVisible: false,
            priceFormat: p === 0 ? H.priceFormat() : { type: 'price', precision: 2, minMove: 0.01 } }, p);
        indSeries.push({ ind, key: String(k), series: s, kind: pl.type === 'histogram' ? 'histogram' : 'line', custom: true, color: pl.color, offset: 0, pane: p });
        if (pl.pane === 'sub' && out.plots.findIndex((x) => x.pane === 'sub') === k) {
          const hl = Array.isArray(ind.levels) ? ind.levels.map((price) => ({ price, color: '#787b8688' })) : out.hlines;
          hl.forEach((h) => s.createPriceLine({ price: h.price, color: h.color, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false }));
        }
      });
      continue;
    }
    const d = defOf(ind); if (!d) continue;
    const p = M.paramsOf(ind, d), gi = groups.indexOf(ind.pane as number);
    if (d.placement === 'pane' && gi < 0) continue;
    const pane = d.placement === 'overlay' ? 0 : 1 + gi;
    let first: IndSeries | null = null;
    for (const o of d.outputs) {
      if (!M.outShown(ind, d, o.key)) continue;
      const x = addOutputSeries(ind, d, o, pane, p); if (!x) continue;
      indSeries.push(x); if (!first && o.kind !== 'candles') first = x;
    }
    if (first && pane > 0) {
      const lv = M.levelsOf(ind, d);
      lv.forEach((price) => first!.series.createPriceLine({ price, color: TC().text === '#4a4f5c' ? '#787b8699' : '#787b8677', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: !firstInPane.has(pane) && lv.length <= 3 }));
      firstInPane.add(pane);
    }
  }
  // pane heights: the user's (dragging a separator), else the price pane keeps most of the room
  const sizes = store.get<Record<string, number>>(PANE_SIZES, {}) || {}, subs = chart.panes().length - 1;
  chart.panes().forEach((pn: any, i: number) => pn.setStretchFactor(sizes[String(paneGroup[i] ?? i)] || (i === 0 ? Math.max(3, 5 - subs) : 1)));
  paneMap = paneGroup;
  ensureSecondary();
  updateIndicators();
  renderLegend();
}
let paneMap: number[] = [0];
/** remember the pane heights after the user dragged a separator (stretch factors relative to the total) */
function savePaneSizes(): void {
  const panes = H.chart.panes(); if (panes.length < 2) return;
  const hs = panes.map((p: any) => p.getHeight()), tot = hs.reduce((a: number, b: number) => a + b, 0); if (!tot) return;
  const out: Record<string, number> = {};
  hs.forEach((h: number, i: number) => { out[String(paneMap[i] ?? i)] = Math.max(0.05, +(h / tot * 10).toFixed(3)); });
  store.set(PANE_SIZES, out);
}

/** chart time of raw bar index i shifted by `off` bars (future bars extrapolated by the timeframe) */
function timeAt(i: number, off: number): number | null {
  const c = S.candles as Candle[], j = i + off;
  if (j < 0) return null;
  if (j < c.length) return c[j]!.time;
  return c[c.length - 1]!.time + (j - c.length + 1) * tf().sec;
}
function pointsFor(x: IndSeries, r: CalcResult, from = 0): any[] {
  const out: any[] = [], o = x.out, c = S.candles as Candle[];
  if (x.kind === 'candles') {
    const O = r.values[x.key + '_o'], Hh = r.values[x.key + '_h'], L = r.values[x.key + '_l'], C = r.values[x.key + '_c'];
    if (!O || !Hh || !L || !C) return out;
    for (let i = from; i < c.length; i++) if (O[i] != null) out.push({ time: c[i]!.time, open: O[i], high: Hh[i], low: L[i], close: C[i] });
    return out;
  }
  const v = r.values[x.key]; if (!v) return out;
  const cols = r.colors && r.colors[x.key], gaps = !!(o && o.gaps), up = x.ind.colors?.[x.key] || o?.color || UP, dn = o?.color2 || DOWN;
  let started = false;
  for (let i = from; i < v.length; i++) {
    const t = timeAt(i, x.offset); if (t == null) continue;
    const y = v[i];
    if (y == null || !Number.isFinite(y)) { if (gaps && started) out.push({ time: t }); continue; }
    started = true;
    const pt: any = { time: t, value: y };
    if (x.kind === 'histogram') pt.color = (cols && cols[i]) || (y >= 0 ? up : dn);
    else if (cols && cols[i]) pt.color = cols[i];
    out.push(pt);
  }
  return out;
}
const histColor = (data: { time: number; value: number }[]) => data.map((d, i) => ({ ...d, color: d.value >= 0 ? (i && data[i - 1]!.value > d.value ? '#26a69a88' : UP) : (i && data[i - 1]!.value < d.value ? '#ef535088' : DOWN) }));

let indTimer: ReturnType<typeof setTimeout> | null = null, lastIndRun = 0;
export const perf = { full: 0, tick: 0, n: 0 };
export function updateIndicators(throttle?: boolean): void {
  if (!H) return;
  if (throttle) {   // live tick: at most once a second, last bar only
    if (indTimer) return;
    indTimer = setTimeout(() => { indTimer = null; updateLast(); }, Math.max(0, 1000 - (Date.now() - lastIndRun)));
    return;
  }
  if (indTimer) { clearTimeout(indTimer); indTimer = null; }
  lastIndRun = Date.now();
  const t0 = performance.now(), customDone = new Map<Ind, CustomResult>();
  for (const x of indSeries) {
    if (x.custom) {
      if (!customDone.has(x.ind)) customDone.set(x.ind, S.candles.length ? runCustom(x.ind) : { plots: [], hlines: [], markers: [], inputs: {}, error: null });
      const pl = customDone.get(x.ind)!.plots[+x.key]; if (!pl) continue;
      let data: any[] = (S.candles as Candle[]).map((c, i) => { const v = pl.values[i]; return v == null || !isFinite(v) ? null : { time: c.time, value: v }; }).filter((p) => p != null);
      if (x.kind === 'histogram') data = histColor(data);
      setSeries(x, data, false);
      continue;
    }
    const d = defOf(x.ind); if (!d) continue;
    const r = S.candles.length ? compute(x.ind, d) : { values: {} };
    setSeries(x, pointsFor(x, r), !!d.repaints);
  }
  // hidden or value-only instances still feed the legend / Claude: compute them too (cheap, cached)
  for (const ind of inds()) { const d = defOf(ind); if (d && S.candles.length && !indSeries.some((x) => x.ind === ind)) compute(ind, d); }
  perf.full = Math.round(performance.now() - t0); perf.n = indSeries.length;
  view.dirty = true;
}
/** live tick: recompute only what the last bar changes and send only the last point */
function updateLast(): void {
  lastIndRun = Date.now();
  const t0 = performance.now(), c = S.candles as Candle[]; if (!c.length) return;
  if (indSeries.some((x) => x.custom)) { updateIndicators(); return; }   // user scripts have no tail rule → full update (as before)
  const byInd = new Map<Ind, IndSeries[]>();
  for (const x of indSeries) { const a = byInd.get(x.ind) || []; a.push(x); byInd.set(x.ind, a); }
  for (const [ind, xs] of byInd) {
    const d = defOf(ind); if (!d) continue;
    if (d.repaints || FULL_ON_TICK.has(d.id)) { const r = compute(ind, d); for (const x of xs) setSeries(x, pointsFor(x, r), !!d.repaints); continue; }
    let r: CalcResult; try { r = computeTail(ind, d); } catch (_) { continue; }
    const any = Object.values(r.values)[0]; if (!any) continue;
    const i = any.length - 1, shift = c.length - any.length;
    patchCache(ind, r, i);
    for (const x of xs) {
      const pt = pointsForTail(x, r, i, shift); if (!pt) continue;
      if (x.lastT !== pt.time) { setSeries(x, pointsFor(x, compute(ind, d)), false); continue; }
      try { x.series.update(pt); x.last = pt.value ?? pt.close ?? null; } catch (_) { /* not the newest point */ }
    }
  }
  perf.tick = Math.round(performance.now() - t0);
  renderLegend(lastParam);
  view.dirty = true;
}
/** put the tail's last values into the cached full result (legend / Claude read it); the next full run recomputes */
function patchCache(ind: Ind, r: CalcResult, i: number): void {
  const k = cache.get(ind.id), n = S.candles.length; if (!k || k.len !== n) return;
  for (const [key, v] of Object.entries(r.values)) { const a = k.r.values[key]; if (a && a.length === n) a[n - 1] = v[i] ?? null; }
  if (r.colors && k.r.colors) for (const [key, v] of Object.entries(r.colors)) { const a = k.r.colors[key]; if (a && a.length === n) a[n - 1] = v[i] ?? null; }
  k.tN = -1;
}
function pointsForTail(x: IndSeries, r: CalcResult, i: number, shift: number): any | null {
  const t = timeAt(i + shift, x.offset); if (t == null) return null;
  if (x.kind === 'candles') { const g = (s: string) => r.values[x.key + '_' + s]?.[i]; return g('o') == null ? null : { time: t, open: g('o'), high: g('h'), low: g('l'), close: g('c') }; }
  const y = r.values[x.key]?.[i]; if (y == null || !Number.isFinite(y)) return null;
  const cols = r.colors && r.colors[x.key], o = x.out;
  const pt: any = { time: t, value: y };
  if (x.kind === 'histogram') pt.color = (cols && cols[i]) || (y >= 0 ? x.ind.colors?.[x.key] || o?.color || UP : o?.color2 || DOWN);
  else if (cols && cols[i]) pt.color = cols[i];
  return pt;
}
// Only the newest points change on a tick / new bar of a causal indicator → update() them instead of re-sending.
function setSeries(x: IndSeries, data: any[], repaints: boolean): void {
  const last = data[data.length - 1], prev = data[data.length - 2];
  x.last = last ? (last.value ?? last.close ?? null) : null;
  const t0 = data[0] && data[0].time, tl = last && last.time;
  if (!repaints && x.len != null && x.firstT === t0 && last) {
    try {
      if (x.len === data.length && x.lastT === tl) { x.series.update(last); return; }
      if (x.len + 1 === data.length && prev && x.lastT === prev.time) { x.series.update(prev); x.series.update(last); x.len = data.length; x.lastT = tl; return; }
    } catch (_) { /* fall back to a full send */ }
  }
  x.series.setData(data);
  x.len = data.length; x.firstT = t0; x.lastT = tl;
}

// ---------------------------------------------------------------- correlation: bars of the other symbol
function ensureSecondary(): void {
  const want = inds().filter((i) => !i.hidden && defOf(i)?.secondary);
  for (const [id] of secondary) if (!want.some((i) => i.id === id)) { secondary.delete(id); void import('../pages/dashboard/feeds').then((F) => F.release('ind-' + id)); }
  for (const ind of want) {
    const sym = String(ind.params.symbol || '').toUpperCase(); if (!sym) continue;
    const cur = secondary.get(ind.id); if (cur && cur.sym === sym) continue;
    secondary.set(ind.id, { sym, candles: [] });
    void import('../pages/dashboard/feeds').then((F) => {
      F.release('ind-' + ind.id);
      const f = F.acquire(sym, S.tf, 'ind-' + ind.id, { update: (feed) => { const s = secondary.get(ind.id); if (!s || s.sym !== sym) return; s.candles = feed.candles as Candle[]; cache.delete(ind.id); updateIndicators(); renderLegend(); } });
      if (!f) vcg.log('warn', `Correlation: ไม่มีช่องโหลดกราฟว่างสำหรับ ${sym}`, null, 'chart');
      else if (f.candles.length) { const s = secondary.get(ind.id); if (s) s.candles = f.candles as Candle[]; }
    }).catch(() => {});
  }
}

// ---------------------------------------------------------------- overlay data (markers, volume profile) for analysis-overlay.ts
export interface IndOverlay { markers: { index: number; text: string; position: 'above' | 'below'; color: string }[]; profiles: { p: NonNullable<CalcResult['profile']>; color: string }[] }
export function indOverlay(): IndOverlay {
  const o: IndOverlay = { markers: [], profiles: [] };
  for (const ind of inds()) {
    if (ind.hidden) continue;
    if (ind.type === 'custom') { const r = customOut.get(ind.id); if (r) o.markers.push(...r.markers); continue; }
    const k = cache.get(ind.id); if (!k) continue;
    if (k.r.markers) o.markers.push(...k.r.markers);
    if (k.r.profile) o.profiles.push({ p: k.r.profile, color: (ind.colors && ind.colors.poc) || '#42a5f5' });
  }
  return o;
}

// ---------------------------------------------------------------- legend
let lastParam: any = null, legendTimer: number | null = null;
// a live feed re-renders the legend on every tick: while a button is held down there it waits (a row replaced between
// mousedown and mouseup never gets its click, so ✕ / eye / ⚙ did nothing on a busy chart)
let legendHeld = false, legendPending = false;
const vfmt = (d: IndicatorDef | undefined, v: number): string => {
  if (!d || d.placement === 'overlay' || d.format === 'price') return fmt(v);
  if (d.format === 'volume') return Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : Math.abs(v) >= 1e4 ? (v / 1e3).toFixed(1) + 'K' : v.toFixed(0);
  return v.toFixed(typeof d.format === 'number' ? Math.min(d.format, 4) : 2);
};
function legendValues(ind: Ind, d: IndicatorDef | undefined, param: any): string {
  if (ind.type === 'custom') {
    return indSeries.filter((x) => x.ind === ind).map((x) => {
      const p = param && param.seriesData ? param.seriesData.get(x.series) : null, v = p ? p.value : x.last;
      const isMain = customOut.get(ind.id)?.plots[+x.key]?.pane === 'main';
      return `<span style="color:${x.kind === 'histogram' ? '#9aa0ad' : x.color || TC().fg}">${v == null ? '—' : isMain ? fmt(v) : v.toFixed(2)}</span>`;
    }).join(' ');
  }
  if (!d) return '';
  const k = cache.get(ind.id); if (!k) return '';
  // crosshair → that bar; else the last bar
  let idx = S.candles.length - 1;
  if (param && param.logical != null && Number.isFinite(param.logical)) idx = Math.max(0, Math.min(S.candles.length - 1, Math.round(param.logical)));
  return d.outputs.filter((o) => o.kind !== 'candles' && M.outShown(ind, d, o.key)).map((o) => {
    const off = LIB.offsetOf(o, M.paramsOf(ind, d)), v = k.r.values[o.key]?.[idx - off];
    const c = o.kind === 'histogram' && v != null ? (v >= 0 ? M.outColor(ind, d, o.key) : o.color2 || DOWN) : M.outColor(ind, d, o.key);
    return `<span style="color:${c}" title="${esc(o.label)}">${v == null || !Number.isFinite(v) ? '—' : vfmt(d, v)}</span>`;
  }).join(' ');
}
export function renderLegend(param?: any): void {
  if (param !== undefined) lastParam = param;
  if (legendHeld) { legendPending = true; return; }
  const el = $('legend'), main = H?.main();
  let bar: { open: number; high: number; low: number; close: number } | null = null;
  if (param && param.time != null && main) {
    const dd = param.seriesData.get(main);
    if (dd) bar = dd.open != null ? dd : { open: dd.value, high: dd.value, low: dd.value, close: dd.value };
  }
  if (!bar && S.candles.length) bar = S.candles[S.candles.length - 1];
  let html = '';
  if (bar) {
    const ch = bar.close - bar.open, cls = ch >= 0 ? 'up' : 'down';
    html += `<div class="${LEGEND_ROW}"><b>${S.symbol} · ${tf().label}</b>
      <span>O <span class="${cls}">${fmt(bar.open)}</span></span><span>H <span class="${cls}">${fmt(bar.high)}</span></span>
      <span>L <span class="${cls}">${fmt(bar.low)}</span></span><span>C <span class="${cls}">${fmt(bar.close)}</span></span>
      <span class="${cls}">${ch >= 0 ? '+' : ''}${fmt(ch)} (${((ch / bar.open) * 100).toFixed(2)}%)</span></div>`;
  }
  const list = inds(), order = M.paneOrder(list), noVol = !LIB.hasVolume(S.candles);
  for (const ind of list) {
    const isC = ind.type === 'custom', d = defOf(ind);
    if (!isC && !d) continue;
    const err = isC && customOut.get(ind.id)?.error ? `<span class="err" title="${esc(customOut.get(ind.id)?.error)}">${ICON.html('triangle-alert', 12)}error</span>` : '';
    const badges = (d && d.repaints ? `<span class="${LEGEND_BADGE}" title="ค่าย้อนหลังของตัวนี้เปลี่ยนได้เมื่อมีแท่งใหม่ (วาดใหม่) — อย่าใช้ทดสอบย้อนหลัง">วาดใหม่</span>` : '') +
      (d && d.volume ? (noVol ? `<span class="${LEGEND_BADGE} warn" title="แหล่งราคานี้ไม่ส่งวอลุ่มมา">ไม่มีวอลุ่ม</span>` : S.source === 'mt5' ? `<span class="${LEGEND_BADGE}" title="MT5 ส่ง tick volume (จำนวนครั้งที่ราคาเปลี่ยน) ไม่ใช่ปริมาณซื้อขายจริง">tick vol</span>` : '') : '') +
      (d && d.secondary && !(secondary.get(ind.id)?.candles.length) ? `<span class="${LEGEND_BADGE} warn" title="กำลังโหลดราคาของอีก symbol">รอข้อมูล</span>` : '');
    const g = ind.pane && d && d.placement === 'pane' ? order.indexOf(ind.pane) : -1;
    const mv = g >= 0 && order.length > 1 ? `<button data-act="up" title="ย้ายหน้าต่างขึ้น" aria-label="ย้ายหน้าต่างขึ้น" ${g === 0 ? 'disabled' : ''}>${ICON.svg('arrow-up', 13)}</button><button data-act="down" title="ย้ายหน้าต่างลง" aria-label="ย้ายหน้าต่างลง" ${g === order.length - 1 ? 'disabled' : ''}>${ICON.svg('arrow-down', 13)}</button>` : '';
    const nameCol = d && d.outputs[0] ? M.outColor(ind, d, d.outputs[0].key) : ind.color || 'var(--text)';
    html += `<div class="${LEGEND_ROW}"><span class="${LEGEND_IND}${ind.hidden ? ' off' : ''}" data-id="${ind.id}"><b style="color:${ind.hidden ? 'var(--muted)' : nameCol}">${esc(indName(ind))}</b> ${ind.hidden ? '' : legendValues(ind, d, lastParam)} ${badges}${err}
      <button data-act="eye" title="${ind.hidden ? 'แสดง' : 'ซ่อน'}" aria-label="${ind.hidden ? 'แสดง' : 'ซ่อน'}" aria-pressed="${ind.hidden ? 'true' : 'false'}">${ICON.svg(ind.hidden ? 'eye-off' : 'eye', 14)}</button>${mv}
      ${isC ? '<button data-act="code" title="แก้โค้ด">{ }</button>' : ''}<button data-act="edit" title="ตั้งค่า" aria-label="ตั้งค่า">${ICON.svg('settings', 14)}</button><button data-act="del" title="ลบ" aria-label="ลบ">${ICON.svg('x', 14)}</button></span></div>`;
  }
  el.innerHTML = html;
}

// ---------------------------------------------------------------- actions
export function addIndicator(o: Partial<Ind> & { type: string }): Ind {
  let ind: Ind;
  if (o.type === 'custom') { ind = { id: Math.max(0, ...inds().map((i) => i.id)) + 1, params: {}, ...o } as Ind; }
  else { ind = M.newInstance(store, inds(), o.type, o); M.touchRecent(store, o.type); }
  S.inds.push(ind); persist(); buildIndicators();
  return ind;
}
export function removeIndicator(id: number): void {
  S.inds = inds().filter((i) => i.id !== id); customOut.delete(id); cache.delete(id);
  persist(); buildIndicators();
}
export function setHidden(id: number, hidden: boolean): void {
  const ind = inds().find((i) => i.id === id); if (!ind) return;
  ind.hidden = hidden || undefined; persist(); buildIndicators();
}
export function movePane(id: number, dir: -1 | 1): void {
  const ind = inds().find((i) => i.id === id); if (!ind || !ind.pane) return;
  S.inds = M.movePane(inds(), ind.pane, dir); persist(); buildIndicators();
}
export function updateIndicator(id: number, next: Ind): void {
  const k = inds().findIndex((i) => i.id === id); if (k < 0) return;
  const d = defOf(next);
  if (d) next.params = LIB.normalize(d, next.params);
  for (const f of ['colors', 'widths', 'off'] as const) if (next[f] && !Object.keys(next[f]!).length) delete next[f];
  if (!next.hidden) delete next.hidden;
  S.inds[k] = next; cache.delete(id); persist(); buildIndicators();
}

// ---------------------------------------------------------------- picker + settings dialog
export interface PickerApi {
  all: IndicatorDef[]; categories: typeof LIB.CATEGORIES; mobile: boolean;
  get: (id: string) => IndicatorDef | undefined; search: (q: string) => IndicatorDef[];
  favs: () => string[]; recent: () => string[]; toggleFav: (id: string) => string[];
  add: (id: string) => void; scripts: () => Script[]; addScript: (id: number) => void; editScript: (id: number) => void; newScript: () => void;
  count: () => number; symbol: () => string; close: () => void;
}
let picker: Record<string, any> | null = null;
export function closeMenus(): void { $('ind-menu').classList.add('hidden'); $('an-menu').classList.add('hidden'); }
export function openIndicatorMenu(): void {
  const menu = $('ind-menu');
  if (!menu.classList.contains('hidden')) return closeMenus();
  closeMenus();
  if (picker) { try { unmount(picker); } catch (_) { /* already gone */ } picker = null; }
  menu.replaceChildren(); menu.classList.add('ind-picker');
  const api: PickerApi = {
    all: LIB.ALL, categories: LIB.CATEGORIES, mobile: document.body.classList.contains('mobile'),
    get: LIB.get, search: (q) => LIB.search(q),
    favs: () => store.get<string[]>('inds.fav', []), recent: () => store.get<string[]>('inds.recent', []), toggleFav: (id) => M.toggleFav(store, id),
    add: (id) => { addIndicator({ type: id }); },
    scripts, addScript: (id) => { addIndicator({ type: 'custom', scriptId: id }); closeMenus(); },
    editScript: (id) => { closeMenus(); H.openScriptEditor(id); }, newScript: () => { closeMenus(); H.openScriptEditor(null); },
    count: () => inds().length, symbol: () => S.symbol, close: closeMenus,
  };
  picker = mount(IndicatorPicker, { target: menu, props: { api } });
  menu.classList.remove('hidden');
}

export interface SettingsApi {
  ind: Ind; def?: IndicatorDef; isCustom: boolean; title: string; notes: string[]; symbols: string[];
  inputs: { key: string; label: string; type: string; min?: number; max?: number; step?: number; options?: { value: string; label: string }[] }[];
  levels: number[]; paneChoices: { value: number; label: string }[];
  color: (k: string) => string; width: (k: string) => number; shown: (k: string) => boolean; defaultParams: () => Record<string, unknown>;
  apply: (next: Ind) => void; cancel: () => void; saveTypeDefault: (next: Ind) => void;
}
let settingsView: Record<string, any> | null = null, settingsHost: HTMLElement | null = null;
export function closeSettings(): void { if (settingsView) { try { unmount(settingsView); } catch (_) { /* gone */ } settingsView = null; } settingsHost?.remove(); settingsHost = null; }
export function editIndicator(ind: Ind): void {
  closeMenus(); closeSettings();
  const d = defOf(ind), isC = ind.type === 'custom';
  const notes: string[] = [];
  if (d?.repaints) notes.push('ตัวนี้ "วาดใหม่": ค่าย้อนหลังเปลี่ยนได้เมื่อมีแท่งใหม่ จึงไม่เหมาะกับการทดสอบย้อนหลัง');
  if (d?.volume) notes.push(S.source === 'mt5' ? 'MT5 ส่ง tick volume (จำนวนครั้งที่ราคาเปลี่ยนในแท่ง) ไม่ใช่ปริมาณซื้อขายจริง' : 'ใช้วอลุ่ม — แหล่งราคาที่ไม่มีวอลุ่มจะไม่แสดงค่า');
  if (d?.secondary) notes.push('ต้องโหลดราคาของอีก symbol ด้วย (ไทม์เฟรมเดียวกัน)');
  const others = inds().filter((x) => x !== ind && x.pane && defOf(x)?.placement === 'pane');
  const groups = [...new Set(others.map((x) => x.pane as number))];
  const ownNew = Math.max(0, ...inds().map((x) => x.pane || 0)) + 1;
  const paneChoices = d && d.placement === 'pane' ? [{ value: others.some((x) => x.pane === ind.pane) ? ownNew : (ind.pane as number), label: 'หน้าต่างของตัวเอง' },
    ...groups.map((g) => ({ value: g, label: 'รวมกับ ' + others.filter((x) => x.pane === g).map(indName).join(', ') }))] : [];
  const api: SettingsApi = {
    ind: { ...ind, params: d ? M.paramsOf(ind, d) : { ...ind.params } }, def: d, isCustom: isC, title: indName(ind), notes, symbols: (S.symbols || []) as string[],
    inputs: d ? d.inputs.map((i) => ({ key: i.key, label: i.label, type: i.type, min: i.min, max: i.max, step: i.step, options: i.options }))
      : Object.keys(ind.params || {}).map((k) => ({ key: k, label: k, type: 'float' })),
    levels: d ? M.levelsOf(ind, d) : Array.isArray(ind.levels) ? ind.levels : (customOut.get(ind.id)?.hlines || []).map((h) => h.price),
    paneChoices,
    color: (k) => (d ? M.outColor(ind, d, k) : ind.color || '#f5a623'), width: (k) => (d ? M.outWidth(ind, d, k) : 2), shown: (k) => (d ? M.outShown(ind, d, k) : true),
    defaultParams: () => (d ? LIB.defaults(d) : { ...ind.params }),
    apply: (next) => { closeSettings(); if (isC) next.params = Object.fromEntries(Object.entries(next.params).map(([k, v]) => [k, typeof v === 'string' && v.trim() !== '' && isFinite(+v) ? +v : v])); updateIndicator(ind.id, next); },
    cancel: closeSettings,
    saveTypeDefault: (next) => { if (d) M.saveTypeDefault(store, { ...next, params: LIB.normalize(d, next.params) }); },
  };
  settingsHost = document.createElement('div'); settingsHost.id = 'ind-settings'; document.body.appendChild(settingsHost);
  settingsView = mount(IndicatorSettings, { target: settingsHost, props: { api } });
}

// ---------------------------------------------------------------- read-only values for Claude / the local API
export interface IndicatorQuery { id?: number; type?: string; params?: Record<string, unknown>; bars?: number; symbol?: string }
/** values of an indicator on the open chart: an instance on the chart (id) or any library indicator (type + params) */
export function indicatorValues(q: IndicatorQuery = {}): Record<string, unknown> {
  const c = S.candles as Candle[];
  if (q.symbol && String(q.symbol).toUpperCase() !== String(S.symbol).toUpperCase()) throw new Error(`กราฟที่เปิดอยู่คือ ${S.symbol} — เปิด ${q.symbol} ก่อน (open_chart)`);
  const utc = (t: number) => t - TZ, n = Math.max(1, Math.min(500, +(q.bars ?? 0) || 5));
  const onChart = inds().map((ind) => ({ id: ind.id, type: ind.type, name: indName(ind), params: ind.params, hidden: !!ind.hidden }));
  if (q.id == null && !q.type) return { symbol: S.symbol, timeframe: tf().label, bars: c.length, onChart, available: LIB.ALL.map((d) => ({ type: d.id, name: d.name, category: d.category, inputs: Object.fromEntries(d.inputs.map((i) => [i.key, i.default])) })) };
  let ind: Ind | undefined, d: IndicatorDef | undefined, r: CalcResult;
  if (q.id != null) { ind = inds().find((i) => i.id === +q.id!); if (!ind) throw new Error('ไม่มีอินดิเคเตอร์ id ' + q.id + ' บนกราฟ'); d = defOf(ind); if (!d) throw new Error('สคริปต์ของผู้ใช้: ดูค่าในกราฟแทน'); r = compute(ind, d); }
  else { d = LIB.get(String(q.type)); if (!d) throw new Error('ไม่รู้จัก ' + q.type + ' — เรียกแบบไม่ใส่ type เพื่อดูรายชื่อ'); if (d.secondary) throw new Error('correl ต้องเพิ่มบนกราฟก่อน (ต้องโหลดอีก symbol)'); r = d.calc(c, LIB.normalize(d, q.params || {}), calcCtx({ id: -1, type: d.id, params: {} })); }
  const p = LIB.normalize(d, ind ? ind.params : q.params || {});
  const rows = [];
  for (let i = Math.max(0, c.length - n); i < c.length; i++) rows.push({ time: utc(c[i]!.time), iso: new Date(utc(c[i]!.time) * 1000).toISOString(), close: c[i]!.close, ...LIB.valuesAt(d, r, i) });
  return {
    symbol: S.symbol, timeframe: tf().label, indicator: d.name, type: d.id, params: p, placement: d.placement, levels: ind ? M.levelsOf(ind, d) : d.levels || [],
    note: 'Read-only. The last bar is still forming. Values are causal (bar i uses bars 0..i)' + (d.repaints ? ' — this one REPAINTS: past values can change when new bars arrive.' : '.') +
      (d.volume ? (S.source === 'mt5' ? ' Volume = MT5 tick volume.' : '') + (LIB.hasVolume(c) ? '' : ' No volume in this data source: values are empty.') : '') +
      (d.outputs.some((o) => LIB.offsetOf(o, p)) ? ' Some outputs are drawn shifted: ' + d.outputs.filter((o) => LIB.offsetOf(o, p)).map((o) => `${o.key} ${LIB.offsetOf(o, p) > 0 ? '+' : ''}${LIB.offsetOf(o, p)} bars`).join(', ') + ' (values here are at the bar they were computed on).' : ''),
    values: rows, markers: (r.markers || []).filter((m) => m.index >= c.length - Math.max(n, 50)).map((m) => ({ time: utc(c[m.index]!.time), text: m.text, position: m.position })),
  };
}

// ---------------------------------------------------------------- wiring
export function initIndicators(host: Host): void {
  H = host;
  host.chart.subscribeCrosshairMove((p: unknown) => { if (legendTimer) return; legendTimer = requestAnimationFrame(() => { legendTimer = null; renderLegend(p); }); });
  // the visible-range volume profile follows scrolling
  let vrT: ReturnType<typeof setTimeout> | null = null;
  host.chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
    if (!inds().some((i) => i.type === 'vprofile' && !i.hidden)) return;
    if (vrT) clearTimeout(vrT); vrT = setTimeout(() => { vrT = null; updateIndicators(); }, 150);
  });
  // pane separators dragged → keep the heights
  $('chart').addEventListener('pointerup', () => { if (H.chart.panes().length > 1) setTimeout(savePaneSizes, 0); });
  $('legend').addEventListener('pointerdown', (e: PointerEvent) => { if ((tgt(e) as HTMLElement).closest('button')) legendHeld = true; });
  const release = (): void => { if (!legendHeld) return; setTimeout(() => { legendHeld = false; if (legendPending) { legendPending = false; renderLegend(); } }, 0); };   // after the click has fired
  for (const ev of ['pointerup', 'pointercancel', 'blur'] as const) window.addEventListener(ev, release, true);
  $('legend').addEventListener('click', (e: MouseEvent) => {
    const b = (tgt(e) as HTMLElement).closest('button') as HTMLButtonElement | null; if (!b || b.disabled) return;
    const id = +((b.closest('.ind') as HTMLElement).dataset.id as string);
    const ind = inds().find((i) => i.id === id); if (!ind) return;
    const act = b.dataset.act;
    if (act === 'del') removeIndicator(id);
    else if (act === 'eye') setHidden(id, !ind.hidden);
    else if (act === 'up' || act === 'down') movePane(id, act === 'up' ? -1 : 1);
    else if (act === 'code') H.openScriptEditor(ind.scriptId);
    else editIndicator(ind);
  });
  $('ind-btn').onclick = (e: MouseEvent) => { e.stopPropagation(); openIndicatorMenu(); };
  document.addEventListener('click', (e) => { if (!(tgt(e) as HTMLElement).closest('.dropdown')) closeMenus(); });
  // one list for all symbols (as before): loaded once here
  loadList();
}
/** re-read the list from the store and redraw (tests / devtools; e.g. after writing an old-format list) */
export function reloadIndicators(): void { loadList(); buildIndicators(); }

// tests / devtools
def({ IND_CHART: [() => ({ inds, reload: reloadIndicators, build: buildIndicators, tz: () => TZ, indicatorValues, perf, addIndicator, removeIndicator, editIndicator, movePane, setHidden, updateIndicator, closeSettings, series: () => indSeries.map((x) => ({ id: x.ind.id, key: x.key, kind: x.kind, pane: x.pane, len: x.len })) })] });
