// Drawings on a dashboard chart widget (same symbol as the main chart's store, every timeframe).
// Each widget gets its own SVG overlay and draws, hit-tests and drags with the main chart's code (draw.ts, reached
// through chartHooks) inside withOverlay(), so the shapes look and behave the same as on the main chart.
// Changes are saved with saveDrawingsFor(symbol, list, widgetId) when they are committed (drop, add, hide, delete);
// the main chart and the other widgets of that symbol reload through onDrawingsChange(). The drawing lock (S.locked)
// and both hidden states (hide-all S.hidden, per-drawing d.hidden) apply here too.
import { WDD_BAR, WDD_UNHIDE } from '../ui/chrome/pages-ui';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import { S } from '../state';
import { def } from '../pt';
import { toast } from '../ui/toast';
import { ICON } from '../app/icons';
import { pages } from '../pages/registry';
import { NS, resetLabels, withOverlay, type OverlayCtx } from '../ui/overlay';
import { allowed, hiddenCount, setHidden } from '../core/drawing-ops';
import { chartHooks as hook } from './hooks';
import { loadDrawingsFor, onDrawingsChange, onVisibilityChange, saveDrawingsFor } from './drawings';
import type { DPoint, DrawDrag, Drawing } from './types';

export interface Bar { time: number; open: number; high: number; low: number; close: number }
export interface DrawingLayer { dirty(): void; dispose(): void }
// click tools that need the main chart: text / callout open an editor there, brush / measure / alert are main-chart actions
const MAIN_ONLY = new Set(['text', 'callout', 'brush', 'measure', 'alert']);
// after these the main chart goes back to the cursor (draw.ts click handler), so the widgets do the same
const BACK_TO_CURSOR = new Set(['long', 'short', 'arrowUp', 'arrowDown']);
const LOCK_TOAST = 'รูปวาดถูกล็อกอยู่ — กดปุ่มกุญแจในแถบเครื่องมือของกราฟหลักเพื่อปลดล็อก แล้วค่อยลบ';

interface Layer { id: string; symbol: string; host: HTMLElement; selected(): number | string | null; clear(): void; del(): void }
const layers: Layer[] = [];
let focused: Layer | null = null;   // the widget whose selection Delete / Escape act on (the last one clicked)
let keysOn = false;
function listenKeys(): void {
  if (keysOn) return; keysOn = true;
  document.addEventListener('keydown', (e: KeyboardEvent) => {
    const L = focused, t = e.target as HTMLElement | null;
    if (!L || L.selected() == null || !pages.dash?.isActive() || !L.host.isConnected) return;
    if (t && (['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName) || t.isContentEditable)) return;
    if (e.key === 'Escape') { L.clear(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && allowed('delete', S.locked)) { e.preventDefault(); L.del(); }
  });
}

export function attachDrawings(o: { id: string; host: HTMLElement; chart: IChartApi; series: () => ISeriesApi<any>; symbol: string; digits: () => number; bars: () => Bar[]; sec: () => number }): DrawingLayer {
  const { host, chart } = o;
  const svg = document.createElementNS(NS, 'svg') as SVGSVGElement;
  svg.setAttribute('class', 'wdd-svg');
  svg.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:3;overflow:hidden';
  host.appendChild(svg);
  let cw = host.clientWidth, chh = host.clientHeight;   // cached from the ResizeObserver (no layout read per frame)
  const ctx: OverlayCtx = {
    svg, ts: () => chart.timeScale() as unknown as ReturnType<OverlayCtx['ts']>, series: () => o.series() as unknown as ReturnType<OverlayCtx['series']>,
    bars: o.bars, sec: o.sec, symbol: () => o.symbol, digits: o.digits,
    width: () => cw - chart.priceScale('right').width(),
    height: () => chart.panes()[0]?.getHeight() ?? chh,
  };
  const over = <T>(fn: () => T): T => withOverlay(ctx, fn);
  let list: Drawing[] = loadDrawingsFor(o.symbol).map(hook.normalize);
  let selId: number | string | null = null, drag: DrawDrag | null = null;
  let pts: DPoint[] = [], mouse: DPoint | null = null;   // points clicked so far with a drawing tool + the preview point
  // frames still to render: 2 so a change is drawn again after lightweight-charts' own paint of that frame
  // (its price scale settles on paint, so priceToCoordinate() can be stale in the frame of the change)
  let isDirty = 2, raf = 0, alive = true;
  const dirty = (): void => { isDirty = 2; };
  const save = (): void => saveDrawingsFor(o.symbol, list, o.id);
  const selIndex = (): number => (selId == null ? -1 : list.findIndex((d) => d.id === selId));

  // ------------------------------------------------------------ chart pan / zoom while drawing or dragging
  const base = JSON.parse(JSON.stringify({ handleScroll: chart.options().handleScroll, handleScale: chart.options().handleScale }));
  const freeze = (on: boolean): void => { chart.applyOptions(on ? { handleScroll: false, handleScale: false } : base); };
  function toolChanged(t: string): void {
    pts = []; mouse = null;
    const drawing = t !== 'cursor';
    if (!drag) freeze(drawing);
    host.style.touchAction = drawing ? 'none' : '';
    host.classList.toggle('crosshair-tool', drawing);
    dirty();
  }

  // ------------------------------------------------------------ selection bar: ซ่อน (also while locked) · ลบ
  const bar = document.createElement('div'); bar.className = WDD_BAR + ' hidden';
  bar.innerHTML = `<button type="button" data-b="hide" title="ซ่อนรูปวาดนี้ (แสดงอีกครั้งได้ด้วยปุ่ม แสดงที่ซ่อนไว้)">${ICON.svg('eyeOff', 14)}<span>ซ่อน</span></button>`
    + `<button type="button" data-b="del">${ICON.svg('trash', 14)}<span>ลบ</span></button>`;
  host.appendChild(bar);
  // "แสดงที่ซ่อนไว้ (N)": a drawing hidden here can be shown again without leaving the dashboard (all of this symbol's
  // hidden drawings, in every chart and in the store); only there while the symbol has hidden drawings
  const unhide = document.createElement('button'); unhide.type = 'button'; unhide.className = WDD_UNHIDE + ' hidden';
  unhide.title = 'แสดงรูปวาดที่ซ่อนไว้ของ ' + o.symbol + ' อีกครั้ง (ทุกกราฟ)';
  host.appendChild(unhide);
  const delBtn = bar.querySelector('[data-b=del]') as HTMLButtonElement;
  let lastHid = 0;   // the count shown on the unhide button (its label is only rebuilt when it changes)
  function syncBar(): void {
    const d = list[selIndex()], show = !!d && !S.hidden && !d.hidden && S.tool === 'cursor';
    bar.classList.toggle('hidden', !show);
    // hide-all has its own badge and button; the selection bar takes the same spot
    const nHid = S.hidden || show ? 0 : hiddenCount(list);
    unhide.classList.toggle('hidden', !nHid);
    if (nHid && nHid !== lastHid) unhide.innerHTML = `${ICON.svg('eye', 14)}<span>แสดงที่ซ่อนไว้ (${nHid})</span>`;
    lastHid = nHid;
    if (!show) return;
    const locked = !allowed('delete', S.locked);
    delBtn.classList.toggle('is-locked', locked); delBtn.setAttribute('aria-disabled', String(locked));
    delBtn.title = locked ? 'รูปวาดถูกล็อกอยู่ — กดปลดล็อกก่อน' : 'ลบรูปวาดนี้ (Delete)';
  }
  function hideSel(): void {
    if (selId == null || !allowed('hide', S.locked)) return;
    list = setHidden(list, selId, true); selId = null; save(); dirty();
    toast('ซ่อนรูปวาดแล้ว — กด "แสดงที่ซ่อนไว้" บนกราฟนี้เพื่อแสดงอีกครั้ง', 'info');
  }
  // showing only changes the view, so it works while the drawings are locked (like ซ่อน)
  function showHidden(): void {
    if (!hiddenCount(list) || !allowed('hide', S.locked)) return;
    for (const d of list) if (d.hidden) list = setHidden(list, d.id, false);
    save(); dirty();
  }
  function delSel(): void {
    if (selId == null) return;
    if (!allowed('delete', S.locked)) { toast(LOCK_TOAST, 'warn'); return; }
    list = list.filter((d) => d.id !== selId); selId = null; save(); dirty();
  }
  bar.addEventListener('pointerdown', (e) => e.stopPropagation());
  bar.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-b]'); if (!b) return;
    if (b.dataset.b === 'hide') hideSel(); else delSel();
  });
  unhide.addEventListener('pointerdown', (e) => e.stopPropagation());
  unhide.addEventListener('click', (e) => { e.stopPropagation(); showHidden(); });

  // ------------------------------------------------------------ render (rAF, only when something changed)
  function render(): void {
    if (!isDirty) return; isDirty--;
    const W = ctx.width(), H = ctx.height();
    svg.setAttribute('width', String(Math.max(0, W))); svg.setAttribute('height', String(Math.max(0, H)));
    svg.textContent = '';
    let n = 0;
    over(() => {
      resetLabels();
      if (!o.bars().length || !o.series()) return;
      if (!S.hidden) for (const d of list) { if (d.hidden) continue; hook.renderDrawing(d, d.id === selId, W, H); n++; }
      const need = hook.toolPoints(S.tool);
      if (S.tool !== 'cursor' && pts.length && mouse && need > 1) hook.renderDrawing({ id: 0, type: S.tool, pts: [...pts, mouse].slice(0, need), rr: 2 }, false, W, H);
    });
    host.dataset.drawn = String(n);
    syncBar();
  }
  const loop = (): void => { if (!alive) return; render(); raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
  // redraw in the same frame the chart scrolls / zooms, so the shapes do not trail behind
  const onRange = (): void => { dirty(); render(); };
  chart.timeScale().subscribeVisibleLogicalRangeChange(onRange);
  const ro = new ResizeObserver((es) => { const r = es[0].contentRect; cw = r.width; chh = r.height; dirty(); });
  ro.observe(host);

  // ------------------------------------------------------------ pointer input (capture: before the chart pans)
  const pos = (e: MouseEvent): { x: number; y: number } => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const editing = (): boolean => !!host.closest('.dash.editing');   // layout edit mode: the widget body takes no input
  const layer: Layer = { id: o.id, symbol: o.symbol, host, selected: () => selId, clear: () => { selId = null; dirty(); }, del: delSel };
  function select(id: number | string | null): void {
    selId = id; dirty();
    if (id != null) { for (const L of layers) if (L !== layer) L.clear(); focused = layer; }
  }
  function onDown(e: PointerEvent): void {
    dirty();
    if (e.button !== 0 || editing() || (e.target as Element).closest('.wdd-bar, .wdd-unhide') || S.tool !== 'cursor') return;
    const { x, y } = pos(e);
    const i = over(() => hook.hitTestList(list, x, y));
    if (i == null) { if (selId != null) select(null); return; }
    select(list[i].id);
    if (!allowed('move', S.locked)) return;
    e.stopPropagation(); e.preventDefault();   // the chart must not pan under the drag
    freeze(true);
    drag = over(() => hook.startDrag(list, i, x, y));
  }
  function onMove(e: PointerEvent): void {
    if (drag) { const { x, y } = pos(e), dr = drag; if (over(() => hook.moveDrag(list, dr, x, y))) dirty(); return; }
    if (e.buttons) dirty();   // panning the price / time axis
    if (S.tool !== 'cursor' && pts.length && host.contains(e.target as Node)) { const { x, y } = pos(e); mouse = over(() => hook.pointAt(x, y, true)); dirty(); }
  }
  function onUp(): void {
    if (!drag) return;
    const moved = drag.moved; drag = null;
    freeze(S.tool !== 'cursor');
    if (moved) save();
    dirty();
  }
  function onClick(e: MouseEvent): void {
    const t = S.tool as string;
    if (t === 'cursor' || editing() || (e.target as Element).closest('.wdd-bar, .wdd-unhide')) return;
    if (MAIN_ONLY.has(t)) { toast('เครื่องมือนี้ใช้ได้บนกราฟหลัก — กดชื่อ symbol เพื่อเปิด', 'info'); return; }
    const need = hook.toolPoints(t); if (need < 1) return;
    const { x, y } = pos(e);
    const p = over(() => hook.pointAt(x, y, true)); if (!p) return;
    pts.push({ time: p.time, price: p.price });
    if (pts.length < need) { mouse = { time: p.time, price: p.price }; dirty(); return; }
    const clicked = pts; pts = []; mouse = null;
    list.push(over(() => hook.makeDrawing(t, clicked))); save(); dirty();
    if (!e.shiftKey && BACK_TO_CURSOR.has(t)) hook.setTool('cursor');
  }
  const onWheel = (): void => dirty();
  host.addEventListener('pointerdown', onDown, true);
  host.addEventListener('click', onClick, true);
  host.addEventListener('wheel', onWheel, { passive: true });
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);

  // ------------------------------------------------------------ sync with the other charts of this symbol
  const offChange = onDrawingsChange((sym, from) => {
    if (sym !== o.symbol || from === o.id) return;
    list = loadDrawingsFor(sym).map(hook.normalize);
    if (selId != null && !list.some((d) => d.id === selId && !d.hidden)) selId = null;
    // a drag in progress is dropped (its index may point elsewhere now): give the chart its pan / zoom back too,
    // since onUp() returns early without a drag
    if (drag) { drag = null; freeze(S.tool !== 'cursor'); }
    dirty();
  });
  const offVis = onVisibilityChange((hidden) => { if (hidden) selId = null; dirty(); });
  const offTool = hook.onToolChange(toolChanged);
  if (S.tool !== 'cursor') toolChanged(S.tool);
  layers.push(layer); listenKeys();

  return {
    dirty,
    dispose() {
      alive = false; cancelAnimationFrame(raf);
      try { chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange); } catch (_) { /* chart already removed */ }
      ro.disconnect(); offChange(); offVis(); offTool();
      host.removeEventListener('pointerdown', onDown, true); host.removeEventListener('click', onClick, true); host.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp);
      svg.remove(); bar.remove(); unhide.remove();
      const k = layers.indexOf(layer); if (k >= 0) layers.splice(k, 1);
      if (focused === layer) focused = null;
    },
  };
}
// tests / devtools: every mounted widget layer (PT.WDRAW)
def({ WDRAW: [() => layers.map((l) => ({ id: l.id, symbol: l.symbol, drawn: +(l.host.dataset.drawn || 0), selected: l.selected() }))] });
