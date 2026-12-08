// Dashboard page (Svelte): several live charts (any symbol / timeframe), quotes, my MT5 orders, news, calendar,
// session clock, bounce zones, alerts and notes. Widgets are added from a catalog, dragged to reorder, resized,
// and saved as named layouts. Desktop: a page tab (titlebar button, Ctrl/⌘+D). Phone: a full-screen page.
import { DASH_ROOT, DASH_BTN } from '../../ui/chrome/pages-ui';
import { mount, flushSync } from 'svelte';
import { def } from '../../pt';
import { ui } from '../../ui/registry';
import { toast } from '../../ui/toast';
import { S } from '../../state';
import { pages, lazyMount, type PageApi } from '../registry';
import { $ } from '../../app/app-core';
import { switchSymbol } from '../../app/app-data';
import { PAGES } from '../../app/pages';
import Dashboard from './Dashboard.svelte';
import { IC, svg } from './icons';
import { feeds, onMsg, tickFeeds } from './feeds';
import { dash, mobile, TYPES, PRESETS, MAX, layout, save, mk, uid, quote, quoteSyms, sparks } from './model.svelte';
import { sameSymbol } from '../../ui/tabs/market-view';
import { hub } from '../../chart/link';
import { normGroup } from '../../core/mtf-link';

export const DASH: PageApi = (() => {
  const root = document.createElement('div'); root.id = 'dashboard'; root.className = DASH_ROOT + (mobile ? ' m-full hidden' : '');

  function add(type: string, opts?: Record<string, any>) {
    ensure(); const w = mk(type, undefined, undefined, opts); layout().push(w); save(); flushSync();
    flashWidget(w.id);
    toast(`เพิ่ม ${TYPES[type].name} แล้ว`, 'ok', 1800);
    return w;
  }
  function flashWidget(id: string) {
    const el = root.querySelector<HTMLElement>(`.wd[data-id="${id}"]`);
    if (el) { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1200); }
  }
  // watchlist "เปิดกราฟแยก": the symbol as its own chart widget (the one already there, if any); live charts are capped at MAX slots
  function addChart(sym: string) {
    ensure();
    const L = layout(), had = L.find((w) => w.type === 'chart' && w.opts.symbol && sameSymbol(w.opts.symbol, sym));
    if (had) { open(); flushSync(); flashWidget(had.id); return had; }
    const keys = new Set<string>();
    for (const w of L) if ((w.type === 'chart' || w.type === 'bounce') && w.opts.symbol) {
      keys.add(`${w.opts.symbol}|${w.opts.tf}|${w.opts.acc || ''}`);
      if (w.type === 'chart' && w.opts.htf) keys.add(`${w.opts.symbol}|htf`);
    }
    // a chart whose feed key is already live (e.g. a bounce widget on the same symbol / TF) shares that feed
    if (keys.size >= MAX && !keys.has(`${sym}|${S.tf}|`)) { toast(`กราฟสดเปิดได้สูงสุด ${MAX} กราฟพร้อมกัน — ลบกราฟอื่นในแดชบอร์ดก่อน`, 'warn'); open(); return null; }
    open();
    return add('chart', { symbol: sym, tf: S.tf });
  }
  function remove(id: string) {
    const L = layout(), i = L.findIndex((x) => x.id === id); if (i < 0) return;
    ensure(); const [w] = L.splice(i, 1); try { localStorage.removeItem('dash.note.' + id); } catch (_) { /* private mode */ }
    save(); flushSync(); return w;
  }
  function duplicate(id: string) { const L = layout(), i = L.findIndex((x) => x.id === id); if (i < 0) return; L.splice(i + 1, 0, { ...L[i], id: uid(), opts: { ...L[i].opts } }); save(); flushSync(); }
  function move(id: string, dir: number) {          // mobile up/down
    const L = layout(), i = L.findIndex((x) => x.id === id), j = i + dir; if (i < 0 || j < 0 || j >= L.length) return;
    [L[i], L[j]] = [L[j], L[i]]; save(); flushSync();
  }
  function openMain(sym: string, tf?: number) {
    if (sym && sym !== S.symbol) switchSymbol(sym);
    if (tf != null) { const b = document.querySelector<HTMLElement>(`#tfs button[data-t="${tf}"]`); if (b && !b.classList.contains('active')) b.click(); }
    if (mobile) close(); else PAGES.activate('chart');
  }
  function setEdit(on: boolean) { ensure(); dash.editing = on; if (!on) dash.catOpen = false; flushSync(); }

  // link groups: a symbol change in a group (main chart or a widget) goes to every chart / bounce widget of that
  // group, mounted or not; the widget body rebuilds itself on the new symbol (Widget.svelte keys it on the options)
  hub.listen((g, e, fromId) => {
    if (e.kind !== 'symbol') return;
    let changed = false;
    for (const L of Object.values(dash.cfg.layouts)) for (const w of L) {
      if (w.id === fromId || normGroup(w.opts.link) !== g || !('symbol' in w.opts) || w.opts.symbol === e.symbol) continue;
      w.opts.symbol = e.symbol; changed = true;
    }
    if (changed) save();
  });

  const ensure = lazyMount(() => mount(Dashboard, { target: root, props: { rootEl: root, onclose: () => close(), onsym: openMain, onadd: (t: string) => { add(t); }, onrm: (id: string) => { remove(id); }, ondup: duplicate, onmove: move } }));

  // live refresh: feeds + list widgets, only while the dashboard is visible
  setInterval(() => {
    for (const s of new Set(layout().filter((w) => w.type === 'quotes').flatMap((w) => quoteSyms(w.opts)))) {
      const q = quote(s); if (!q) continue; const a = sparks.get(s) || []; if (a[a.length - 1] !== q.bid || a.length < 2) { a.push(q.bid); if (a.length > 90) a.shift(); sparks.set(s, a); }
    }
    if (!dash.active) return;
    tickFeeds();
    dash.tick++;
  }, 1000);

  // ------------------------------------------------------------ open / close (desktop page tab, mobile overlay)
  let sideWas: boolean | null = null;
  function setActive(on: boolean) {
    if (on === dash.active) return; if (on) ensure(); dash.active = on;
    // give the widgets the whole width: fold the side panel while the dashboard is open, restore it after
    if (!mobile && ui.setUI && S.ui) {
      if (on) { sideWas = !!S.ui.side; if (sideWas) ui.setUI('side', false); }
      else if (sideWas) { ui.setUI('side', true); sideWas = null; }
    }
  }
  function open() {
    if (mobile) { root.classList.remove('hidden'); document.body.classList.add('dash-open'); setActive(true); return; }
    PAGES.open('dashboard');
  }
  function close() {
    if (mobile) { root.classList.add('hidden'); document.body.classList.remove('dash-open'); setActive(false); return; }
    PAGES.activate('chart');
  }
  if (mobile) document.body.appendChild(root);
  else {
    PAGES.register('dashboard', 'แดชบอร์ด', root, IC.grid);
    window.addEventListener('pagechange', (e) => setActive((e as CustomEvent).detail === 'dashboard'));
    setActive(PAGES.active() === 'dashboard');
    // titlebar button
    const tb = $('theme-btn'), btn = document.createElement('button');
    btn.id = 'dash-btn'; btn.className = 'ib ' + DASH_BTN; btn.title = 'แดชบอร์ด — หลายกราฟ + widget (Ctrl/⌘ + D)'; btn.innerHTML = `${svg(IC.grid, 16)}<span class="tb-lbl">แดชบอร์ด</span>`;
    btn.onclick = () => (PAGES.active() === 'dashboard' ? close() : open());
    if (tb) tb.before(btn);
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'd' && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement as HTMLElement).tagName)) { e.preventDefault(); btn.click(); }
    });
  }
  return {
    open, close, onMsg, add, addChart, remove, layout, isOpen: () => dash.active,
    feeds: () => [...feeds.values()].map((f) => ({ sym: f.sym, tf: f.tf, slot: f.slot, n: f.candles.length, err: f.err, min: f.candles.length ? Math.min(...f.candles.map((c) => c.low)) : null })),
    setEdit, isActive: () => dash.active, cfg: () => dash.cfg, PRESETS: Object.keys(PRESETS), TYPES: Object.keys(TYPES),
  };
})();
pages.dash = DASH;
def({ DASH: [() => DASH] });
