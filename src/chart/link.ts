// Link groups for charts (TradingView-style A/B/C): the renderer side of src/core/mtf-link.ts.
// linkChart() wires one lightweight-charts chart into the shared hub: scrolling / zooming time, moving the crosshair
// and (through the owner's own code) changing the symbol are relayed to the other charts of its group, which may
// show other timeframes — the crosshair lands on the bar that contains the time, the range keeps the same span of time.
// Members: the main chart (src/chart/mtf.ts registers it) and the dashboard chart widgets (ChartBody.svelte).
import { createLinkHub, crosshairTime, mapRange, type LinkEvent, type LinkGroup } from '../core/mtf-link';
import type { LwChart, LwSeries } from './chart';
import { def } from '../pt';

export const hub = createLinkHub();
/** what each member last applied from its group (tests / devtools: PT.LINK.applied('main')) */
const applied = new Map<string, { cross?: number | null; range?: { from: number; to: number }; at: number }>();
const note = (id: string, k: 'cross' | 'range', v: any) => { const a = applied.get(id) || { at: 0 }; (a as any)[k] = v; a.at = Date.now(); applied.set(id, a); };

export interface LinkChartOpts {
  id: string;
  group: () => LinkGroup | null;
  chart: LwChart;
  series: () => LwSeries | null;
  /** bar length of this chart, seconds */
  sec: () => number;
  /** open times of the bars in the series (ascending) */
  times: () => readonly number[];
  /** bars are aligned to this offset (the chart timezone shift) */
  offset?: () => number;
  /** symbol changed in the group (charts that keep their own symbol state; the dashboard handles its widgets itself) */
  setSymbol?: (sym: string) => void;
}

export function linkChart(o: LinkChartOpts): { dispose: () => void } {
  let ignoreUntil = 0, userHover = false, rangeRaf = 0, crossRaf = 0, pendingCross: LinkEvent | null = null;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const ts = o.chart.timeScale();

  function on(e: LinkEvent): void {
    if (e.kind === 'symbol') { o.setSymbol?.(e.symbol); return; }
    if (e.kind === 'range') {
      if (!o.times().length) return;
      ignoreUntil = now() + 200;                        // the range change this causes is not the user's: don't relay it
      const r = mapRange(e.range, o.sec());
      try { ts.setVisibleRange(r); note(o.id, 'range', r); } catch (_) { /* no data yet */ }
      return;
    }
    const s = o.series(); if (!s) return;
    try {
      if (e.time == null) { o.chart.clearCrosshairPosition(); note(o.id, 'cross', null); return; }
      const t = crosshairTime(o.times(), e.time, o.sec(), o.offset ? o.offset() : 0);
      const times = o.times(), last = times[times.length - 1];
      if (last == null || t > last || t < (times[0] as number)) { o.chart.clearCrosshairPosition(); return; }
      o.chart.setCrosshairPosition(e.price ?? 0, t, s); note(o.id, 'cross', t);
    } catch (_) { /* series without data */ }
  }
  const off = hub.add({ id: o.id, group: o.group, on });

  const onRange = (r: { from: number; to: number } | null) => {
    if (!r || !o.group() || now() < ignoreUntil) return;
    cancelAnimationFrame(rangeRaf);
    rangeRaf = requestAnimationFrame(() => hub.publish(o.id, { kind: 'range', range: { from: +r.from, to: +r.to }, sec: o.sec() }));
  };
  const onCross = (p: any) => {
    if (!o.group()) return;
    if (!p || !p.point || p.time == null) {
      if (userHover) { userHover = false; pendingCross = { kind: 'cross', time: null, price: null, sec: o.sec() }; flushCross(); }
      return;
    }
    if (!p.sourceEvent) return;                          // moved by setCrosshairPosition (another chart): not ours to relay
    userHover = true;
    const s = o.series(); const price = s ? s.coordinateToPrice(p.point.y) : null;
    pendingCross = { kind: 'cross', time: +p.time, price: price == null ? null : +price, sec: o.sec() };
    flushCross();
  };
  function flushCross(): void {
    if (crossRaf) return;
    crossRaf = requestAnimationFrame(() => { crossRaf = 0; const e = pendingCross; pendingCross = null; if (e) hub.publish(o.id, e); });
  }
  ts.subscribeVisibleTimeRangeChange(onRange);
  o.chart.subscribeCrosshairMove(onCross);
  return {
    dispose() {
      off(); cancelAnimationFrame(rangeRaf); cancelAnimationFrame(crossRaf);
      try { ts.unsubscribeVisibleTimeRangeChange(onRange); o.chart.unsubscribeCrosshairMove(onCross); } catch (_) { /* chart removed */ }
    },
  };
}

/** the small A/B/C chip of a linked chart: label + colour + title */
export function chipInfo(g: LinkGroup | null): { text: string; title: string } {
  return g ? { text: g, title: `ลิงก์กลุ่ม ${g}: symbol, การเลื่อน/ซูมเวลา และ crosshair ซิงก์กับกราฟอื่นในกลุ่ม ${g} (TF ต่างกันได้) · คลิกเพื่อเปลี่ยนกลุ่ม` }
    : { text: '', title: 'ไม่ได้ลิงก์ · คลิกเพื่อเข้ากลุ่ม A / B / C (ซิงก์ symbol, เวลา, crosshair กับกราฟอื่นในกลุ่ม)' };
}

def({ LINK: [() => ({ hub, applied: (id: string) => applied.get(id) || null })] });
