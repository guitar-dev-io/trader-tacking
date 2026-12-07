// Drawings ⇄ file (JSON) and drawings → TradingView (Pine Script v6).
//  • a menu button in the drawing toolbar (#t-io): ส่งออกเส้น… / นำเข้าเส้น… / ส่งไป TradingView…
//  • desktop saves/opens through the OS dialogs (vcg.saveFile / vcg.openFile); Android/web download a Blob and use
//    an <input type=file>
//  • dropping a .json file on the chart imports it
// The file format and the Pine generator are pure modules in src/core (unit-tested).
import { $, FIB, FIBX, FIB_REVERSE, S, TZ, digits, esc, fibColor, store, tf, mk } from '../app/app-core';
import { ICON } from '../app/icons';
import { toast } from '../ui/toast';
import { view } from '../state';
import { def } from '../pt';
import { drawings, drawingsKey, loadDrawingsFor, saveDrawings, saveDrawingsFor, setDrawings } from './drawings';
import { closeFly, pushHistory, renderLayers, uid } from './draw';
import { FLY, FLY_ITEM } from '../ui/chrome/draw-tools';
import { MODAL, MODAL_BOX, MODAL_H } from '../ui/chrome/dialog';
import { countDrawings, fileName, forSymbol, makeFile, merge, parseFile, toChart, type DrawingsFile, type IoDrawing } from '../core/drawings-io';
import { PINE_SUPPORTED, pinePaneScripts, toPine, type PineIndicator } from '../core/pine-export';
import { indName, inds } from './ind-chart';
import type { Drawing } from './types';

const desktop = (): boolean => typeof vcg !== 'undefined' && typeof vcg.saveFile === 'function';
async function appVersion(): Promise<string> {
  try { if (typeof APP_VERSION !== 'undefined' && APP_VERSION) return APP_VERSION; } catch (_) { /* not defined */ }
  try { if (typeof vcg !== 'undefined' && vcg.getSettings) return String((await vcg.getSettings()).version || ''); } catch (_) { /* web */ }
  return '';
}
/** every symbol that has drawings saved (the open one from memory, so unsaved edits count) */
function allSymbols(): Record<string, IoDrawing[]> {
  const out: Record<string, IoDrawing[]> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i) || ''; if (!k.startsWith('drawings:')) continue;
    const list = store.get<IoDrawing[]>(k, []); if (Array.isArray(list) && list.length) out[k.slice(9)] = list;
  }
  out[S.symbol] = drawings as unknown as IoDrawing[];
  return out;
}

// ---------------------------------------------------------------- save / open
async function saveText(name: string, text: string, ext: string, filterName: string, title: string): Promise<string | null> {
  if (desktop()) return vcg.saveFile({ title, defaultName: name, content: text, ext, filterName });
  const a = document.createElement('a'); const url = URL.createObjectURL(new Blob([text], { type: ext === 'json' ? 'application/json' : 'text/plain' }));
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  return name;
}
function openText(): Promise<{ name: string; content: string } | null> {
  if (desktop() && typeof vcg.openFile === 'function') return vcg.openFile({ title: 'นำเข้าเส้น (ไฟล์ .json จาก Price Tracker)', ext: 'json', filterName: 'Price Tracker drawings' });
  return new Promise((res) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => { const f = inp.files && inp.files[0]; res(f ? { name: f.name, content: await f.text() } : null); };
    inp.click();
  });
}

// ---------------------------------------------------------------- export
async function exportDrawings(scope: 'symbol' | 'all'): Promise<DrawingsFile | null> {
  const symbols = scope === 'all' ? allSymbols() : { [S.symbol]: drawings as unknown as IoDrawing[] };
  const f = makeFile({ symbols, symbol: S.symbol, timeframe: tf().label, tz: TZ, app: await appVersion() });
  const n = countDrawings(f);
  if (!n) { toast('ยังไม่มีเส้นให้ส่งออก' + (scope === 'symbol' ? ' บน ' + S.symbol : ''), 'warn'); return null; }
  const p = await saveText(fileName(f), JSON.stringify(f, null, 2), 'json', 'Price Tracker drawings', 'ส่งออกเส้น (Price Tracker)');
  if (p) { toast(`ส่งออก ${n} รูปวาด${scope === 'all' ? ` จาก ${Object.keys(f.symbols).length} symbol` : ''} แล้ว` + (desktop() ? ': ' + p : ''), 'ok', 6000); vcg?.log?.('info', `ส่งออกเส้น ${n} รายการ`, { scope, path: p }, 'drawings'); }
  return p ? f : null;
}

// ---------------------------------------------------------------- import
type Mode = 'merge' | 'replace';
/** apply a parsed file to the open symbol (one undo step) */
function applyImport(f: DrawingsFile, mode: Mode, anyway: boolean): { added: number; skipped: number } | null {
  const src = forSymbol(f, S.symbol, anyway); if (!src) return null;
  const incoming = toChart(src, TZ) as unknown as IoDrawing[];
  pushHistory();
  let r: { list: IoDrawing[]; added: number; skipped: number };
  if (mode === 'replace') r = { list: incoming.map((d) => ({ ...d, id: uid() })), added: incoming.length, skipped: 0 };
  else r = merge(drawings as unknown as IoDrawing[], incoming, uid);
  setDrawings(r.list as unknown as Drawing[]); S.selected = null; saveDrawings(); renderLayers(); view.dirty = true;
  // other symbols in the file are written straight to their stores (no undo for those, they aren't open)
  if (!anyway) for (const [s, list] of Object.entries(f.symbols)) {
    if (s.toUpperCase() === S.symbol.toUpperCase()) continue;
    const cur = loadDrawingsFor(s) as unknown as IoDrawing[];
    const add = toChart(list, TZ);
    saveDrawingsFor(s, (mode === 'replace' ? add.map((d) => ({ ...d, id: uid() })) : merge(cur, add, uid).list) as unknown as Drawing[], 'io');
  }
  return { added: r.added, skipped: r.skipped };
}
/** ask how to import (merge / replace, and whether to cross symbols) in a small dialog */
function askImport(f: DrawingsFile, dropped: number, from: string): void {
  const here = forSymbol(f, S.symbol);
  const syms = Object.keys(f.symbols), n = countDrawings(f);
  const m = modal('io-import', 'นำเข้าเส้น', `
    <p><b>${esc(from)}</b> · ${n} รูปวาด · ${syms.map(esc).join(', ')}${f.app ? ` · จากแอป v${esc(f.app)}` : ''}${dropped ? ` <span class="warn">· ข้ามไป ${dropped} รายการที่อ่านไม่ได้</span>` : ''}</p>
    ${here ? '' : `<p class="io-warn">${ICON.html('triangle-alert', 15)}ไฟล์นี้เป็นเส้นของ <b>${esc(f.symbol || syms[0])}</b> แต่กราฟที่เปิดอยู่คือ <b>${esc(S.symbol)}</b> — ใส่ลงกราฟนี้ไหม? (ราคาอาจไม่ตรงถ้าเป็นคนละตลาด)</p>`}
    <p class="muted">${syms.length > 1 && here ? 'เส้นของ symbol อื่นในไฟล์จะถูกเก็บไว้ที่ symbol นั้น เปิดกราฟ symbol นั้นแล้วจะเห็นเอง' : ''}</p>
    <div class="io-acts">
      <button class="primary" data-m="merge">${ICON.html('plus', 15)}${here ? 'เพิ่มเข้าไป' : 'เพิ่มลงกราฟนี้'}</button>
      <button data-m="replace">${ICON.html('refresh-cw', 15)}${here ? 'แทนที่เส้นเดิม' : 'แทนที่เส้นบนกราฟนี้'}</button>
      <button data-close>ยกเลิก</button>
    </div>
    <p class="muted">ย้อนกลับได้ด้วย ⌘/Ctrl+Z</p>`);
  m.querySelectorAll<HTMLElement>('[data-m]').forEach((b) => (b.onclick = () => {
    const r = applyImport(f, b.dataset.m as Mode, !here);
    m.classList.add('hidden');
    if (!r) return;
    toast(`นำเข้า ${r.added} รูปวาด${r.skipped ? ` · ข้ามที่ซ้ำ ${r.skipped}` : ''}`, 'ok');
    vcg?.log?.('info', `นำเข้าเส้น ${r.added} รายการ`, { mode: b.dataset.m, skipped: r.skipped, from }, 'drawings');
  }));
}
function importText(content: string, name: string): void {
  const r = parseFile(content);
  if (!r.ok) { toast('นำเข้าไม่ได้: ' + r.error, 'error', 7000); return; }
  if (!countDrawings(r.file)) { toast('ไฟล์นี้ไม่มีเส้นที่ใช้ได้', 'warn'); return; }
  askImport(r.file, r.dropped, name);
}
async function importDrawings(): Promise<void> {
  try { const f = await openText(); if (f) importText(f.content, f.name); }
  catch (e) { toast('เปิดไฟล์ไม่ได้: ' + ((e as Error).message || e), 'error'); }
}

// ---------------------------------------------------------------- TradingView (Pine Script)
/** the chart's visible indicators that have a Pine ta.* equivalent (SMA, EMA, BB, RSI, MACD…) */
function pineIndicators(): { list: PineIndicator[]; skipped: string[] } {
  const vis = inds().filter((i) => !i.hidden && i.type !== 'custom');
  return { list: vis.filter((i) => PINE_SUPPORTED.includes(i.type)).map((i) => ({ type: i.type, params: i.params, colors: i.colors, name: indName(i) })), skipped: vis.filter((i) => !PINE_SUPPORTED.includes(i.type)).map(indName) };
}
function pineScript(): ReturnType<typeof toPine> {
  const utc = (drawings as unknown as IoDrawing[]).filter((d) => !d.claude && !d.by).map((d) => ({ ...d, pts: d.pts.map((p) => ({ time: p.time ? p.time - TZ : 0, price: p.price })) }));
  return toPine(utc, { symbol: S.symbol, fibLevels: FIB, fibExtLevels: FIBX, fibReverse: FIB_REVERSE, fibColor, digits: digits(), barSec: tf().sec, now: new Date(), indicators: pineIndicators().list });
}
function openPine(): void {
  const r = pineScript(), n = drawings.filter((d) => !d.claude && !d.by).length, pi = pineIndicators(), panes = pinePaneScripts(pi.list, S.symbol);
  const nOver = pi.list.length - panes.length;
  const m = modal('io-pine', 'ส่งไป TradingView (Pine Script)', `
    <ol class="io-steps">
      <li>เปิด <b>TradingView</b> ที่กราฟ <b>${esc(S.symbol)}</b> (หรือ symbol เดียวกันของโบรกเกอร์อื่น)</li>
      <li>กด <b>Pine Editor</b> ด้านล่างกราฟ → เลือก Indicator ใหม่ แล้วลบโค้ดเดิมออก</li>
      <li>กด <b>คัดลอกโค้ด</b> ด้านล่าง แล้ววางใน Pine Editor</li>
      <li>กด <b>Add to chart</b> — เส้นจะขึ้นตรงเวลาและราคาเดิม</li>
    </ol>
    <ol class="io-steps io-en" lang="en">
      <li>Open <b>${esc(S.symbol)}</b> in TradingView, then open the <b>Pine Editor</b> (bottom panel).</li>
      <li>Create a new indicator and delete its default code.</li>
      <li>Click <b>Copy code</b> below, paste it into the editor, then press <b>Add to chart</b>.</li>
    </ol>
    <p class="io-note">${ICON.html('info', 15)}เส้นที่ได้เป็น "รูปวาดของสคริปต์" — ลากแก้ใน TradingView ไม่ได้ ซ่อน/ลบได้ที่ตัว indicator · ${n} รูปวาด → ${r.counts.lines} เส้น · ${r.counts.boxes} กรอบ · ${r.counts.labels} ข้อความ${r.counts.polylines ? ` · ${r.counts.polylines} ลายเส้น` : ''}${r.skipped.length ? ` · <span class="warn">ข้าม ${r.skipped.length}</span>` : ''}</p>
    ${pi.list.length || pi.skipped.length ? `<p class="io-note">${ICON.html('activity', 15)}อินดิเคเตอร์: ${nOver} ตัวบนกราฟราคาอยู่ในสคริปต์นี้${panes.length ? ` · ${panes.length} ตัวในหน้าต่างแยกเป็นสคริปต์ของตัวเองด้านล่าง (เพิ่มทีละตัว)` : ''}${pi.skipped.length ? ` · <span class="warn">ไม่มีใน Pine: ${esc(pi.skipped.join(', '))}</span>` : ''}</p>` : ''}
    <textarea id="io-pine-code" class="io-code" readonly spellcheck="false">${esc(r.code)}</textarea>
    <div class="io-acts">
      <button class="primary" id="io-pine-copy">${ICON.html('copy', 15)}คัดลอกโค้ด · Copy code</button>
      <button id="io-pine-save">${ICON.html('download', 15)}บันทึกไฟล์ .pine · Save</button>
      <button data-close>ปิด</button>
    </div>
    ${panes.map((x, k) => `<h4>${esc(x.title)}</h4><textarea class="io-code io-pine-pane" data-k="${k}" readonly spellcheck="false" rows="6">${esc(x.code)}</textarea>
      <div class="io-acts"><button data-pane-copy="${k}">${ICON.html('copy', 15)}คัดลอก · Copy</button></div>`).join('')}`, true);
  m.querySelectorAll<HTMLElement>('[data-pane-copy]').forEach((b) => (b.onclick = async () => {
    const code = panes[+(b.dataset.paneCopy as string)]!.code;
    let ok = false; try { await navigator.clipboard.writeText(code); ok = true; } catch (_) { ok = false; }
    toast(ok ? 'คัดลอกแล้ว — สร้าง Indicator ใหม่ใน Pine Editor แล้ววาง' : 'คัดลอกไม่ได้ — เลือกข้อความแล้วกด ⌘/Ctrl+C', ok ? 'ok' : 'warn');
  }));
  const ta = m.querySelector('#io-pine-code') as HTMLTextAreaElement;
  (m.querySelector('#io-pine-copy') as HTMLElement).onclick = async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(r.code); ok = true; } catch (_) { ta.select(); try { ok = document.execCommand('copy'); } catch (_) { ok = false; } }
    toast(ok ? 'คัดลอกโค้ด Pine แล้ว — วางใน Pine Editor ของ TradingView' : 'คัดลอกไม่ได้ — เลือกข้อความแล้วกด ⌘/Ctrl+C', ok ? 'ok' : 'warn');
    if (ok) (m as HTMLElement).dataset.copied = '1';
  };
  (m.querySelector('#io-pine-save') as HTMLElement).onclick = () => void saveText(`price-tracker-${S.symbol.replace(/[^\w.-]+/g, '_')}.pine`, r.code, 'pine', 'Pine Script', 'บันทึก Pine Script');
  vcg?.log?.('info', 'สร้าง Pine Script สำหรับ TradingView', { drawings: n, ...r.counts, skipped: r.skipped }, 'drawings');
}

// ---------------------------------------------------------------- UI
/** the import / export dialogs' content (built as HTML strings below) */
const IO = 'io-modal [&_p]:my-1.5 [&_p]:leading-[1.5] [&_.io-en]:text-[12px] [&_.io-en]:leading-[1.5] [&_.io-en]:text-muted-foreground [&_.io-warn]:flex [&_.io-warn]:items-start [&_.io-warn]:gap-2 [&_.io-warn]:rounded-lg [&_.io-warn]:bg-warn-bg [&_.io-warn]:px-2.5 [&_.io-warn]:py-2 [&_.io-warn]:text-warn-fg [&_.io-note]:flex [&_.io-note]:items-start [&_.io-note]:gap-1.5 [&_.io-note]:text-[12px] [&_.io-note]:text-muted-foreground [&_.warn]:text-warn-fg [&_.io-steps]:mt-1 [&_.io-steps]:mb-2 [&_.io-steps]:pl-5 [&_.io-steps]:leading-[1.7] [&_.io-code]:h-[280px] [&_.io-code]:w-full [&_.io-code]:resize-y [&_.io-code]:rounded-lg [&_.io-code]:border [&_.io-code]:bg-surface-2 [&_.io-code]:px-2.5 [&_.io-code]:py-2 [&_.io-code]:font-mono [&_.io-code]:text-[12px] [&_.io-code]:leading-[1.5] [&_.io-code]:whitespace-pre [&_.io-code]:text-foreground [&_.io-acts]:mt-2.5 [&_.io-acts]:flex [&_.io-acts]:flex-wrap [&_.io-acts]:gap-2 [&_.io-acts_button]:inline-flex [&_.io-acts_button]:items-center [&_.io-acts_button]:gap-1.5 [&_.io-acts_button]:rounded-lg [&_.io-acts_button]:px-3 [&_.io-acts_button]:py-[7px]';
function modal(id: string, title: string, body: string, wide = false): HTMLElement {
  let m = document.getElementById(id);
  if (!m) { m = mk('div'); m.id = id; m.className = MODAL + ' hidden ' + IO; document.body.appendChild(m); }
  m.innerHTML = `<div class="${MODAL_BOX}${wide ? ' wide' : ''}"><div class="${MODAL_H}"><span>${esc(title)}</span><button class="x" data-close aria-label="ปิด">${ICON.svg('x', 16)}</button></div>${body}</div>`;
  m.querySelectorAll<HTMLElement>('[data-close]').forEach((b) => (b.onclick = () => m!.classList.add('hidden')));
  m.onclick = (e) => { if (e.target === m) m!.classList.add('hidden'); };
  m.classList.remove('hidden');
  return m;
}
/** the drawing toolbar menu (#t-io, button rendered by draw.ts buildToolbar; delegated because the toolbar is rebuilt) */
const MENU: [string, string, string, string][] = [
  ['export', 'download', 'ส่งออกเส้น… · Export drawings', '.json'],
  ['export-all', 'download', 'ส่งออกเส้นทุก symbol… · Export all', '.json'],
  ['import', 'upload', 'นำเข้าเส้น… · Import drawings', '.json'],
  ['pine', 'code', 'ส่งไป TradingView… · Export to TradingView', 'Pine v6'],
];
function runIo(k: string | undefined): void {
  if (k === 'export') void exportDrawings('symbol');
  else if (k === 'export-all') void exportDrawings('all');
  else if (k === 'import') void importDrawings();
  else if (k === 'pine') openPine();
}
$('tools').addEventListener('click', (e) => {
  const t = e.target as Element;
  const item = t.closest<HTMLElement>('#t-io-g [data-io]');
  if (item) { e.stopPropagation(); item.closest('.fly')?.remove(); runIo(item.dataset.io); return; }
  if (!t.closest('#t-io')) return;
  e.stopPropagation();
  const g = $('t-io-g'), open = g.querySelector('.fly');
  closeFly();
  if (open) return;
  const fly = mk('div'); fly.className = FLY + ' io-menu min-w-[290px] [&_small]:pl-3'; fly.setAttribute('role', 'menu');
  fly.innerHTML = MENU.map(([k, ic, name, hint]) => `<button data-io="${k}" role="menuitem" data-slot="button" class="${FLY_ITEM}">${ICON.svg(ic, 18)} ${name}<small>${k === 'export' ? esc(S.symbol) : hint}</small></button>`).join('')
    + '<div class="io-menu-tip mt-1 border-t px-2 pt-1.5 pb-0.5 text-xs leading-[1.4] text-muted-foreground">ลากไฟล์ .json มาวางบนกราฟเพื่อนำเข้าได้ · drop a .json on the chart</div>';
  g.appendChild(fly);
});
// drop a .json file on the chart → import
const wrap = $('chart-wrap');
wrap.addEventListener('dragover', (e) => { if (e.dataTransfer && [...e.dataTransfer.items].some((i) => i.kind === 'file')) { e.preventDefault(); wrap.classList.add('io-drop'); } });
wrap.addEventListener('dragleave', () => wrap.classList.remove('io-drop'));
wrap.addEventListener('drop', async (e) => {
  wrap.classList.remove('io-drop');
  const f = e.dataTransfer && e.dataTransfer.files[0]; if (!f) return;
  e.preventDefault();
  if (!/\.json$/i.test(f.name) && f.type !== 'application/json') { toast('ลากไฟล์ .json ของเส้นมาวางได้เท่านั้น', 'warn'); return; }
  importText(await f.text(), f.name);
});

export const DRAWINGS_IO = { exportDrawings, importDrawings, importText, applyImport, openPine, pineScript, pineIndicators, key: drawingsKey };
// tests / devtools
def({ DRAWINGS_IO: [() => DRAWINGS_IO] });
