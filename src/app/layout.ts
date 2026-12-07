import { def } from '../pt';
import { onBack } from '../ui/back';
import { isWin } from '../ui/os';
import { view } from '../state';
import { ICON } from './icons';
import { GROUP, LAY_ITEM, LAY_NOTE, LAY_SEP } from '../ui/chrome/shell';
import { $, store, qs, qsa, tgt, mk } from './app-core';
import { onChartEvent } from '../chart/hooks';
import { fitMain } from '../chart/fit';
import { DEFAULT_LAYOUT, DEFAULT_SIDE_W, WIDE_W, clampSideW, isFitKey, normLayout, type LayoutState, type PanelMode } from '../core/layout';
// The "Layout" menu next to the fullscreen button: fit to screen (Alt/Option+R), focus chart (hides the right
// panel, the drawing toolbar and the bottom bar; Esc / "ออกจากโฟกัส" restores), right panel modes (docked, auto-hide
// at the right edge, wide) and reset. Remembered per device type (store 'layout' / 'layout.m'). The panel width
// itself is the existing drag-to-resize in ui.ts (store 'sideW').
// Focus mode and the panel modes are body classes of their own (lay-*): they never change S.ui, so the user's
// panel choices in Settings and the pages that hide the panel for a while (dashboard, journal…) are left alone.
const mobile = document.body.classList.contains('mobile');
const KEY = mobile ? 'layout.m' : 'layout';
const state: LayoutState = normLayout(store.get(KEY, {}));
let fitCount = 0, refitT: ReturnType<typeof setTimeout> | null = null, booted = false;
function fit(): void { fitCount++; fitMain(); }
// refit once the panels have moved (150 ms transition) and the chart's autoSize observer has resized it
function scheduleRefit(): void {
  if (refitT) clearTimeout(refitT);
  refitT = setTimeout(() => { refitT = null; fit(); view.dirty = true; }, 220);
}
function apply(): void {
  const b = document.body.classList;
  b.toggle('lay-side-auto', state.panel === 'auto');
  b.toggle('lay-side-wide', state.panel === 'wide');
  b.toggle('lay-focus', state.focus);
  if (state.panel !== 'auto') b.remove('lay-side-peek');
  if (!mobile) document.documentElement.style.setProperty('--side-w', (state.panel === 'wide' ? WIDE_W : clampSideW(store.get('sideW', DEFAULT_SIDE_W))) + 'px');
  qsa('#layout-menu [data-lay]').forEach((i) => {
    const k = i.dataset.lay as string, on = k === 'focus' ? state.focus : k === 'panel-' + state.panel;
    i.classList.toggle('on', on);
    if (k === 'focus' || k.startsWith('panel-')) i.setAttribute('aria-checked', String(on));
  });
  store.set(KEY, { ...state });
  if (booted) scheduleRefit();
  view.dirty = true;
}
function setPanel(mode: PanelMode): void { state.panel = normLayout({ panel: mode }).panel; apply(); }
function setFocus(on: boolean): void { state.focus = !!on; apply(); }
function reset(): void {
  store.set('sideW', DEFAULT_SIDE_W);
  state.panel = DEFAULT_LAYOUT.panel; state.focus = DEFAULT_LAYOUT.focus;
  apply();
}
// ------------------------------------------------------------ menu
const btn = $('layout-btn'), menu = $('layout-menu');
const mac = !isWin();
const item = (lay: string, icon: string, text: string, extra = '', cls = '') =>
  `<div class="${LAY_ITEM}${cls ? ' ' + cls : ''}" data-lay="${lay}" role="${lay === 'focus' || lay.startsWith('panel-') ? 'menuitemcheckbox' : 'menuitem'}" tabindex="0">${ICON.html(icon, 16)}<span class="lay-t">${text}</span>${extra}</div>`;
if (btn && menu) {
  btn.innerHTML = ICON.svg('panels-top-left', 18);
  menu.innerHTML = `<div class="${GROUP}">Layout</div>` +
    item('fit', 'scan', 'พอดีหน้าจอ', `<kbd>${mac ? '⌥R' : 'Alt+R'}</kbd>`) +
    item('focus', 'target', 'โฟกัสกราฟ', '<small>Esc ออก</small>') +
    `<div class="${GROUP} lay-desk">แถบด้านขวา</div>` +
    item('panel-default', 'panel-right', 'ปกติ', '', 'lay-desk') +
    item('panel-auto', 'panel-right-dashed', 'กราฟเต็มความกว้าง', '<small>ซ่อนแถบอัตโนมัติ — เลื่อนเมาส์ไปขอบขวา</small>', 'lay-desk lay-2l') +
    item('panel-wide', 'panel-right-close', 'แถบกว้าง', '', 'lay-desk') +
    `<div class="${LAY_NOTE} lay-desk">ลากขอบซ้ายของแถบเพื่อปรับความกว้าง — แอปจำไว้</div>` +
    `<div class="${LAY_SEP}"></div>` +
    item('reset', 'rotate-ccw', 'คืนค่าเริ่มต้น');
  const run = (k: string) => {
    if (k === 'fit') fit();
    else if (k === 'focus') setFocus(!state.focus);
    else if (k === 'reset') reset();
    else if (k.startsWith('panel-')) setPanel(k.slice(6) as PanelMode);
  };
  menu.addEventListener('click', (e) => {
    const it = (tgt(e) as Element).closest<HTMLElement>('[data-lay]'); if (!it) return;
    menu.classList.add('hidden');
    run(it.dataset.lay as string);
  });
  menu.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const it = (tgt(e) as Element).closest<HTMLElement>('[data-lay]'); if (!it) return;
    e.preventDefault(); menu.classList.add('hidden'); run(it.dataset.lay as string);
  });
  btn.onclick = (e: MouseEvent) => { e.stopPropagation(); menu.classList.toggle('hidden'); };
  document.addEventListener('click', (e) => { const t = tgt(e) as Element; if (!t.closest('#layout-menu') && !t.closest('#layout-btn')) menu.classList.add('hidden'); });
}
// ------------------------------------------------------------ auto-hide panel: hot zone at the right edge
const edge = mk('div'); edge.id = 'side-edge'; edge.title = 'แถบด้านขวา'; document.body.appendChild(edge);
const side = $('side');
let inside = false, hideT: ReturnType<typeof setTimeout> | null = null;
const peek = () => { if (hideT) { clearTimeout(hideT); hideT = null; } if (state.panel === 'auto') document.body.classList.add('lay-side-peek'); };
function scheduleHide(): void {
  if (hideT) clearTimeout(hideT);
  hideT = setTimeout(() => {
    hideT = null;
    if (inside || document.body.classList.contains('resizing') || side.matches(':focus-within')) return;
    document.body.classList.remove('lay-side-peek');
  }, 400);
}
edge.addEventListener('pointerenter', peek);
side.addEventListener('pointerenter', () => { inside = true; if (hideT) { clearTimeout(hideT); hideT = null; } });
side.addEventListener('pointerleave', () => { inside = false; if (document.body.classList.contains('lay-side-peek')) scheduleHide(); });
side.addEventListener('focusout', () => { if (document.body.classList.contains('lay-side-peek')) setTimeout(() => { if (!inside) scheduleHide(); }, 0); });
// ------------------------------------------------------------ focus mode: exit button
const exit = mk('button'); exit.id = 'focus-exit'; exit.type = 'button';
exit.innerHTML = `${ICON.html('x', 14)}<span>ออกจากโฟกัส</span>`; exit.title = 'ออกจากโฟกัส (Esc)';
exit.onclick = (e: MouseEvent) => { e.stopPropagation(); setFocus(false); };
$('chart-wrap').appendChild(exit);
// ------------------------------------------------------------ keys (capture: runs before ui.ts hides the menus,
// so one Esc closes an open menu and the next one leaves focus mode)
window.addEventListener('keydown', (e) => {
  const t = tgt(e) as HTMLElement;
  const typing = !!t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable);
  if (e.key === 'Escape' && state.focus && !qs('.menu:not(.hidden), .modal:not(.hidden)')) { setFocus(false); return; }
  if (!typing && isFitKey(e)) { e.preventDefault(); fit(); }
}, true);
// a drag of the panel edge: in wide mode the user picked a width of their own → back to the docked mode with it
document.addEventListener('pt-side-resized', () => { if (state.panel === 'wide') state.panel = 'default'; apply(); });
// Android back / phone back: leave focus mode first
onBack(() => { if (!state.focus) return false; setFocus(false); return true; });
apply();
booted = true;
// a restored focus / panel mode changes the chart's size: fit once the first history is on screen
if (state.focus || state.panel !== 'default') {
  let done = false;
  onChartEvent('loaded', () => { if (done) return; done = true; setTimeout(fit, 120); });
}
const api = { get state() { return { ...state }; }, setPanel, setFocus, fit, reset, fits: () => fitCount };
def({ LAYOUT: [() => api] });
export { fit, setFocus, setPanel, reset };
