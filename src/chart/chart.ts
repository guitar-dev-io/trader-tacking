// Chart core: the lightweight-charts chart, main series, built-in + custom-script indicators, legend and the
// script editor.
import { ColorType } from 'lightweight-charts';
import { def } from '../pt';
import { view } from '../state';
import { CUSTOM } from './custom';
import { IND } from './indicators';
import { addIndicator, buildIndicators, closeMenus, customOut, editIndicator, indName, initIndicators, openIndicatorMenu, persist as persistIndicators, renderLegend, updateIndicators, type Ind, type Script } from './ind-chart';
import { chartHooks } from './hooks';
import { ICON } from '../app/icons';
import { $, AreaSeries, BarSeries, CandlestickSeries, CrosshairMode, DOWN, HistogramSeries, IND_COLORS, LineSeries, LineStyle, S, TC, THEME, UP, createChart, digits, esc, fmt, store, tf, tgt } from '../app/app-core';
import type { Candle } from '../core/types';
import { onChartEvent } from './hooks';
import { TZ } from '../app/app-core';
import { CandleCountdown, countdownOn } from './countdown';


// Chart objects stay loosely typed: the app passes plain numbers where lightweight-charts uses branded
// Time/Logical/BarPrice types (typing them is a follow-up, see docs/MIGRATION.md).
export type LwChart = any;
export type LwSeries = any;
export type LwPriceLine = any;

// indicators (library + user scripts) live in ./ind-chart.ts; re-exported here for the modules that import them from chart.ts
export { addIndicator, buildIndicators, closeMenus, customOut, editIndicator, indName, openIndicatorMenu, renderLegend, updateIndicators };
export type { Ind, Script };

// Price Tracker renderer · chart: main series, indicators, legend, custom-script editor
// ---------------------------------------------------------------- chart
// colors of a lightweight-charts chart for the current theme (also used by the MTF chart)
export function chartThemeOptions(fontSize = 11) {
  const c = TC();
  return {
    layout: { background: { type: ColorType.Solid, color: c.bg }, textColor: c.text, fontSize, panes: { separatorColor: c.border, separatorHoverColor: '#2962ff55' } },
    grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
    crosshair: { vertLine: { color: c.cross, labelBackgroundColor: c.text === '#4a4f5c' ? '#4a4f5c' : '#2a2e39' }, horzLine: { color: c.cross, labelBackgroundColor: c.text === '#4a4f5c' ? '#4a4f5c' : '#2a2e39' } },
    rightPriceScale: { borderColor: c.border }, leftPriceScale: { borderColor: c.border },
    timeScale: { borderColor: c.border },
  };
}
export const chart: LwChart = createChart($('chart'), {
  autoSize: true,
  ...chartThemeOptions(11),
  crosshair: { ...chartThemeOptions(11).crosshair, mode: CrosshairMode.Normal },
  timeScale: { borderColor: TC().border, timeVisible: true, secondsVisible: false, rightOffset: 10 },
});
// re-apply theme colors to the chart(s) — called on theme change
export function applyChartTheme(): void {
  chart.applyOptions(chartThemeOptions(11));
  chartHooks.applyChartCfg?.();                                        // keep the user's grid on/off
  try { view.dirty = true; } catch (_: any) {}                              // redraw SVG overlays with the new colors
}
THEME.onChange(() => { applyChartTheme(); try { chartHooks.redraw?.(); } catch (_: any) {} });
export let main: LwSeries | null = null, askLine: LwPriceLine | null = null;
let hlineObjs: LwPriceLine[] = [], alertLines: LwPriceLine[] = [];

export function priceFormat() { const d = digits(); return { type: 'price', precision: d, minMove: 1 / 10 ** d }; }
export function displayData(): unknown[] {
  if (S.ctype === 'ha') return IND.heikinAshi(S.candles);
  if (S.ctype === 'line' || S.ctype === 'area') return S.candles.map((c: Candle) => ({ time: c.time, value: c.close }));
  return S.candles;
}
// time left until the running bar closes, under the last-price label (chart settings → นับถอยหลังปิดแท่ง)
export const countdown = new CandleCountdown({
  barOpen: () => { const c = S.candles[S.candles.length - 1]; return S.pendingHistory || !c ? null : c.time - TZ; },
  tfSec: () => tf().sec, symbol: () => S.symbol, account: () => (S.source === 'mt5' && S.chartAcc) || undefined,
}, 11, () => countdownOn() && !S.replay);
onChartEvent('load', () => countdown.tick()); onChartEvent('loaded', () => countdown.tick());
export function buildMain(): void {
  if (main) { main.detachPrimitive(countdown); chart.removeSeries(main); main = null; askLine = null; hlineObjs = []; alertLines = []; }
  const common = { priceFormat: priceFormat(), priceLineVisible: true, lastValueVisible: true };
  if (S.ctype === 'line') main = chart.addSeries(LineSeries, { ...common, color: '#2962ff', lineWidth: 2 }, 0);
  else if (S.ctype === 'area') main = chart.addSeries(AreaSeries, { ...common, lineColor: '#2962ff', topColor: '#2962ff55', bottomColor: '#2962ff05', lineWidth: 2 }, 0);
  else if (S.ctype === 'bars') main = chart.addSeries(BarSeries, { ...common, upColor: UP, downColor: DOWN, thinBars: false }, 0);
  else main = chart.addSeries(CandlestickSeries, { ...common, upColor: UP, downColor: DOWN, borderVisible: false, wickUpColor: UP, wickDownColor: DOWN }, 0);
  (main as LwSeries).setData(displayData());
  (main as LwSeries).attachPrimitive(countdown);
  refreshPriceLines();
}
export function refreshPriceLines(): void {
  const m = main; if (!m) return;
  hlineObjs.forEach((l) => m.removePriceLine(l)); hlineObjs = [];
  alertLines.forEach((l) => m.removePriceLine(l)); alertLines = [];
  if (askLine) { m.removePriceLine(askLine); askLine = null; }
  S.alerts.filter((a: { symbol: string; fired?: boolean }) => a.symbol === S.symbol && !a.fired).forEach((a: { price: number }) => {
    alertLines.push(m.createPriceLine({ price: a.price, color: '#ff9800', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'Alert' }));
  });
  const q = S.quotes[S.symbol];
  if (S.showAsk && q && q.ask != null) askLine = m.createPriceLine({ price: q.ask, color: '#ef535099', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'Ask' });
}

// ---------------------------------------------------------------- script editor
let editingScript: Script | null = null;
export function openScriptEditor(id?: number | null): void {
  editingScript = id != null ? (S.scripts as Script[]).find((s) => s.id === id) ?? null : null;
  $('sc-name').value = editingScript ? editingScript.name : 'My Indicator';
  $('sc-code').value = editingScript ? editingScript.code : CUSTOM.TEMPLATE;
  $('sc-delete').classList.toggle('hidden', !editingScript);
  $('sc-msg').textContent = 'ทดสอบกับข้อมูลกราฟที่เปิดอยู่ได้ด้วยปุ่ม "ทดสอบ"';
  $('modal-script').classList.remove('hidden');
  $('sc-code').focus();
}
$('sc-example').innerHTML += Object.keys(CUSTOM.EXAMPLES).map((k) => `<option>${esc(k)}</option>`).join('');
$('sc-example').onchange = () => { const k = $('sc-example').value; if (!k) return; $('sc-code').value = CUSTOM.EXAMPLES[k]; $('sc-name').value = k; $('sc-example').value = ''; };
$('sc-code').addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key === 'Tab') { e.preventDefault(); const t = tgt(e), s = t.selectionStart; t.setRangeText('  ', s, t.selectionEnd, 'end'); }
});
function testScript(): boolean {
  if (!S.candles.length) { $('sc-msg').textContent = 'ยังไม่มีข้อมูลกราฟให้ทดสอบ'; return true; }
  const out = CUSTOM.run($('sc-code').value, S.candles, {});
  if (out.error) { $('sc-msg').innerHTML = `<span class="down">${ICON.html('circle-x', 14)}${esc(out.error)}</span>`; return false; }
  $('sc-msg').innerHTML = `<span class="up">${ICON.html('circle-check', 14)}ผ่าน</span> — ${out.plots.length} plot, ${out.markers.length} marker, inputs: ${esc(JSON.stringify(out.inputs))}`;
  return true;
}
function saveScript(): void {
  const name = $('sc-name').value.trim() || 'My Indicator', code = $('sc-code').value;
  const sc: Script = editingScript ?? { id: Date.now(), name, code };
  if (editingScript) { sc.name = name; sc.code = code; } else { editingScript = sc; S.scripts.push(sc); }
  store.set('scripts', S.scripts); vcg.log('info', `บันทึกสคริปต์ "${name}"`, null, 'script');
  if ((S.inds as Ind[]).some((i) => i.scriptId === sc.id)) buildIndicators();
}
$('sc-test').onclick = testScript;
$('sc-save').onclick = () => { if (testScript()) { saveScript(); $('sc-msg').innerHTML += ' · บันทึกแล้ว'; } };
$('sc-add').onclick = () => {
  if (!testScript()) return;
  saveScript();
  const sc = editingScript as Script | null;
  if (sc && !(S.inds as Ind[]).some((i) => i.scriptId === sc.id)) addIndicator({ type: 'custom', scriptId: sc.id });
  $('modal-script').classList.add('hidden');
};
$('sc-delete').onclick = () => {
  const sc = editingScript; if (!sc) return;
  S.scripts = (S.scripts as Script[]).filter((s) => s !== sc);
  S.inds = (S.inds as Ind[]).filter((i) => i.scriptId !== sc.id);
  store.set('scripts', S.scripts); persistIndicators(); buildIndicators();
  $('modal-script').classList.add('hidden');
};
document.querySelectorAll<HTMLElement>('[data-close]').forEach((b) => (b.onclick = () => b.closest('.modal')?.classList.add('hidden')));

// indicators: series, panes, legend, picker, settings (./ind-chart.ts) — wired now that the chart exists
initIndicators({ chart, main: () => main, priceFormat, openScriptEditor });

// tests / devtools read these through window.PT
def({ main: [() => main], chart: [() => chart] });
def({ countdown: [() => countdown] });
