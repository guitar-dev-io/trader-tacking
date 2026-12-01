// "Fit to screen" (พอดีหน้าจอ), like TradingView's reset: the latest bars at a comfortable spacing, the price axis
// auto-scaled (log / % mode kept), scrolled to the last bar. Used by the Layout menu, Alt/Option+R and the
// dashboard chart widgets.
import { view } from '../state';
import { fitRange } from '../core/layout';
import { S, qs } from '../app/app-core';
import { chart, type LwChart } from './chart';
/** fit a lightweight-charts chart that has `n` bars; the range applied, or null when there was nothing to fit */
export function fitChart(ch: LwChart, n: number, o?: { spacing?: number; minBars?: number; right?: number }): { from: number; to: number } | null {
  try {
    ch.priceScale('right').applyOptions({ autoScale: true });
    const r = fitRange(n, ch.timeScale().width() || ch.chartElement?.().clientWidth || 0, o);
    if (!r) return null;
    ch.timeScale().setVisibleLogicalRange(r);
    return r;
  } catch (_: any) { return null; }   // empty series / chart already removed
}
/** fit the main chart */
export function fitMain(): { from: number; to: number } | null {
  const r = fitChart(chart, S.candles.length);
  qs('#bottombar [data-scale="auto"]')?.classList.add('active');
  view.dirty = true;
  return r;
}
