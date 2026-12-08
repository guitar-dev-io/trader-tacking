// ราคา tab: app-data.ts owns symbols/quotes/alerts; it pushes snapshots here and Watchlist/Alerts.svelte render them.
import { AL_CHIP, AL_ERR } from '../chrome/panel';
import { mount, flushSync } from 'svelte';
import { writable, get } from 'svelte/store';
import Watchlist from './Watchlist.svelte';
import Alerts from './Alerts.svelte';
import SymbolPicker from './SymbolPicker.svelte';
import type { SymbolCatalog } from '../../core/symbol-catalog';
import { brokerOf, sameAs, symLabel } from './wl-symbols';

export interface Quote { symbol: string; bid: number; ask: number; digits?: number; changePct?: number | null }
export interface WlSnap { symbols: string[]; sel: string; tray: string; quotes: Record<string, Quote | undefined> }
export interface AlertRow { id: number; symbol: string; price: number; dir: 'up' | 'down'; fired?: boolean }
export const wlView = writable<WlSnap>({ symbols: [], sel: '', tray: '', quotes: {} });
export const alertView = writable<{ symbol: string; list: AlertRow[] }>({ symbol: '', list: [] });
/** from the status: MT5 symbol names (empty = unknown / not MT5) and watchlist names the source does not have */
export interface WlMeta { brokers: string[]; missing: string[] }
export const wlMeta = writable<WlMeta>({ brokers: [], missing: [] });
interface StatusLike { symbols?: string[]; source?: string; invalid?: string[]; mt5?: { connected?: boolean; symbols?: string[]; unknown?: string[] } | null }
export function wlStatus(st: StatusLike): void {
  const m = (st.source === 'mt5' || st.source === 'host') && st.mt5 && st.mt5.connected ? st.mt5 : null;
  const brokers = m ? m.symbols || [] : [], unknown = (m && m.unknown) || [], invalid = st.invalid || [];
  const missing = (st.symbols || []).filter((s) => invalid.includes(s) || (!!brokers.length && (!brokers.includes(brokerOf(s, brokers)) || unknown.includes(brokerOf(s, brokers)))));
  const cur = get(wlMeta);
  if (JSON.stringify(cur) !== JSON.stringify({ brokers, missing })) {
    wlMeta.set({ brokers, missing });
    if (alLast && cur.brokers.join() !== brokers.join()) showAlerts(alLast.symbol, alLast.all, alLast.api);   // alerts of the same broker symbol
    flushSync();
  }
}
/** the watchlist entry that already shows the same broker symbol as `sym` (adding it again would be a duplicate row) */
export const duplicateOf = (sym: string, symbols: readonly string[]): string | null => sameAs(sym, symbols, get(wlMeta).brokers);

let wlMounted = false, alMounted = false, spMounted = false;
export function showWatchlist(snap: WlSnap, api: { pick: (s: string) => void; rm: (s: string) => void; star: (s: string) => void; chart: (s: string) => void; fmt: (v: number, d?: number) => string }) {
  wlView.set(snap);
  if (!wlMounted) { const tb = document.querySelector('#wl tbody'); if (!tb) return; tb.replaceChildren(); mount(Watchlist, { target: tb, props: { api } }); wlMounted = true; }
  flushSync();
}
/** the broker's symbol list under the add box (MT5); `enabled` false = the plain free-text add box (Demo, Android VCG) */
export function mountSymbolPicker(opts: { enabled: () => boolean; load: () => Promise<SymbolCatalog> }): void {
  if (spMounted) return;
  const form = document.getElementById('add-form') as HTMLFormElement | null, input = document.getElementById('add-input') as HTMLInputElement | null;
  if (!form || !input) return;
  const host = document.createElement('div'); host.className = 'sp-host'; form.appendChild(host);
  mount(SymbolPicker, { target: host, props: { input, form, enabled: opts.enabled, load: opts.load, inList: (s: string) => duplicateOf(s, get(wlView).symbols) } });
  spMounted = true;
}
/** per tick: only the changed quote (rows patch their text; bid cells flash) */
export function quoteWatchlist(q: Quote) { wlView.update((v) => ({ ...v, quotes: { ...v.quotes, [q.symbol]: q } })); flushSync(); }
/** two names for the same broker symbol (XAUUSD, XAUUSDBREX., XAUUSDbrex. when MT5 has XAUUSDbrex.) */
export const sameSymbol = (a: string, b: string): boolean => a === b || sameAs(a, [b], get(wlMeta).brokers) != null;
let alLast: { symbol: string; all: AlertRow[]; api: { rm: (id: number) => void; fmt: (v: number) => string } } | null = null;
/** `all`: every alert; the list shows those of the open symbol under any of its names */
export function showAlerts(symbol: string, all: AlertRow[], api: { rm: (id: number) => void; fmt: (v: number) => string }) {
  alLast = { symbol, all: all.slice(), api };
  const list = all.filter((a) => sameSymbol(a.symbol, symbol));
  alertView.set({ symbol, list });
  if (!alMounted) { const ul = document.getElementById('alerts'); if (!ul) return; ul.replaceChildren(); mount(Alerts, { target: ul, props: { api } }); alMounted = true; alertForm(); }
  flushSync();
  const chip = document.getElementById('alert-sym'); if (chip) chip.textContent = symLabel(symbol, get(wlView).symbols, get(wlMeta).brokers).name;
  const n = document.getElementById('alerts-n'); if (n) n.textContent = list.length ? String(list.length) : '';
}

/** alert form: a chip with the symbol the alert is for, and number validation before app-data.ts reads the value
 *  (a capture listener on the form runs before its onsubmit; "3,679.92" is accepted as 3679.92) */
function alertForm(): void {
  const form = document.getElementById('alert-form') as HTMLFormElement | null, inp = document.getElementById('alert-input') as HTMLInputElement | null;
  if (!form || !inp) return;
  if (!document.getElementById('alert-sym')) { const c = document.createElement('span'); c.id = 'alert-sym'; c.className = AL_CHIP; c.title = 'การแจ้งเตือนนี้ใช้กับ symbol ที่เปิดอยู่'; inp.before(c); }
  let err = document.getElementById('alert-err');
  if (!err) { err = document.createElement('small'); err.id = 'alert-err'; err.className = AL_ERR; err.setAttribute('role', 'alert'); form.after(err); }
  inp.setAttribute('aria-describedby', 'alert-err');
  const chip = document.getElementById('alert-sym')!;
  wlMeta.subscribe((m) => { const a = get(alertView); if (a.symbol) chip.textContent = symLabel(a.symbol, get(wlView).symbols, m.brokers).name; });
  const clean = (t: string) => t.replace(/[,\s]/g, '');
  const bad = (t: string) => { const c = clean(t); return !!c && !(/^\d+(\.\d+)?$/.test(c) && +c > 0); };
  const show = (on: boolean) => { inp.classList.toggle('bad', on); inp.setAttribute('aria-invalid', on ? 'true' : 'false'); err!.textContent = on ? 'ใส่ราคาเป็นตัวเลขที่มากกว่า 0 เช่น 3679.50' : ''; };
  inp.addEventListener('input', () => show(bad(inp.value)));
  form.addEventListener('submit', (e) => {
    if (!clean(inp.value) || bad(inp.value)) { e.preventDefault(); e.stopImmediatePropagation(); show(!!clean(inp.value)); inp.focus(); return; }
    inp.value = clean(inp.value); show(false);
  }, true);
}
