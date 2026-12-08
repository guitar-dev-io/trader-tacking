import { onBack } from '../../ui/back';
// "ผลการเทรด" page (Svelte). Desktop: a page tab (titlebar button, Ctrl/⌘+J). Phone: a full-screen page from the
// More page. "ดูตัวอย่าง" shows sample data.
import { JR_ROOT, JR_QT, JOURNAL_BTN } from '../../ui/chrome/pages-ui';
import { TOAST } from '../../ui/chrome/shell';
import { mount, flushSync } from 'svelte';
import { def } from '../../pt';
import { ui } from '../../ui/registry';
import { toast } from '../../ui/toast';
import { S, store, view } from '../../state';
import { pages, lazyMount, type PageApi } from '../registry';
import type { Trade } from '../../core/journal';
import { JOURNAL } from '../../legacy/core';
import { ICON } from '../../app/icons';
import { $, TFS } from '../../app/app-core';
import { drawings, setDrawings } from '../../chart/drawings';
import { chart } from '../../chart/chart';
import { switchSymbol } from '../../app/app-data';
import { SETUP } from '../../ui/setup/index';
import { PAGES } from '../../app/pages';
import Journal from './Journal.svelte';
import { jr, load, compute, setRange, setSampleAt, money, tz } from './model.svelte';
import { nt, loadNotes, addShot } from './notes.svelte';
import { csvWithNotes } from '../../core/journal-insights';

export const JOURNALPAGE: PageApi = (() => {
  const mobile = document.body.classList.contains('mobile');
  const vcg = (window as any).vcg;
  const inner = (n: string) => (ICON.svg(n, 14) || '').replace(/^<svg[^>]*>|<\/svg>$/g, '');
  const root = document.createElement('div'); root.id = 'journal-page'; root.className = JR_ROOT + (mobile ? ' m-full hidden' : '');
  let shown = false;
  const render = () => { ensure(); flushSync(); };
  const reload = () => load().then(render);

  async function act(a: string) {
    if (a === 'sample') { jr.sampleMode = !jr.sampleMode; store.set('jr.sample', jr.sampleMode); jr.raw = null; render(); await reload(); }
    else if (a === 'sync') {
      if (!vcg.journalSync) return;
      jr.raw = { ...jr.raw, syncing: true }; render();
      try { const r = await vcg.journalSync(); toast(r.state === 'error' ? r.msg : r.added ? `ซิงค์แล้ว +${r.added} รายการ` : 'ซิงค์แล้ว — ไม่มีรายการใหม่', r.state === 'error' ? 'warn' : 'ok'); } catch (e) { toast('ซิงค์ไม่สำเร็จ: ' + (e as Error).message, 'warn'); }
      await reload();
    } else if (a === 'csv') {
      if (!nt.v) await loadNotes();
      const text = nt.v ? csvWithNotes(jr.raw ? compute().ts : [], nt.v.notes, nt.v.plans) : JOURNAL.csv(jr.raw ? compute().ts : []);
      if (vcg.journalExport && !jr.sampleMode) { const p = await vcg.journalExport(text); if (p) toast('บันทึกแล้ว: ' + p, 'ok'); }
      else { const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv' })), aEl = document.createElement('a'); aEl.href = url; aEl.download = 'trades.csv'; aEl.click(); setTimeout(() => URL.revokeObjectURL(url), 2000); }
    } else if (a === 'guide') { if (typeof SETUP !== 'undefined') SETUP.open('mt5', 3); }
  }

  // open the trade on the main chart: its symbol, a timeframe that fits its duration, entry/exit arrows
  let showSeq = 0;
  function showOnChart(t: Trade) {
    const seq = ++showSeq;
    const sec = t.duration || 3600, tfi = Math.max(0, TFS.findIndex((x) => x.label === (sec < 3 * 3600 ? '5m' : sec < 2 * 86400 ? '1H' : '4H')));
    if (mobile) close(); else PAGES.activate('chart');
    const sym = jr.sampleMode ? S.symbol : t.s;
    if (sym !== S.symbol) switchSymbol(sym);
    if (S.tf !== tfi) { const b = document.querySelector<HTMLElement>(`#tfs button[data-t="${tfi}"]`); if (b) b.click(); }
    window.dispatchEvent(new CustomEvent('journal-trade', { detail: { pos: t.pos, s: sym, tf: TFS[tfi].label } }));
    const span = TFS[tfi].sec, start = Date.now();
    (function place() {
      if (seq !== showSeq) return;                 // another trade was opened on the chart since
      const c: { time: number }[] = S.candles || [];
      const ready = c.length > 1 && c[c.length - 1].time - c[c.length - 2].time === span && (t.open == null || c[0].time <= t.open + tz());
      // wait up to 4 s for history that reaches back to the trade; with no candles at all (a timeframe switch
      // still loading) keep waiting longer instead of placing marks at an undefined time on an empty chart
      const waited = Date.now() - start;
      if (!ready && (waited < 4000 || (!c.length && waited < 60000))) { setTimeout(place, 250); return; }
      if (!c.length) return;
      const snap = (time: number) => { let best: number | null = null; for (const x of c) { if (x.time <= time) best = x.time; else break; } return best ?? c[0].time; };
      setDrawings(drawings.filter((x: { by?: string }) => x.by !== 'journal'));
      const color = t.side === 'buy' ? '#2962ff' : '#e91e63';
      if (t.open != null && t.openPrice != null) drawings.push({ id: 'jr-in-' + t.pos, type: t.side === 'buy' ? 'arrowUp' : 'arrowDown', pts: [{ time: snap(t.open + tz()), price: t.openPrice }], color, by: 'journal' });
      if (t.close != null && t.closePrice != null) drawings.push({ id: 'jr-out-' + t.pos, type: 'text', pts: [{ time: snap(t.close + tz()), price: t.closePrice }], text: `ปิด ${money(t.net)}`, color: t.net >= 0 ? '#26a69a' : '#ef5350', by: 'journal' });
      view.dirty = true;
      try { if (c.length && t.close) chart.timeScale().setVisibleRange({ from: (t.open ?? t.close) + tz() - span * 40, to: t.close + tz() + span * 20 }); } catch (_) { /* chart not ready */ }
    })();
  }

  const ensure = lazyMount(() => mount(Journal, { target: root, props: { mobile, onclose: () => close(), onact: (a: string) => { void act(a); }, ontrade: showOnChart, oncapture: captureChart } }));

  /** "capture the chart now" for trade `pos`: bring the chart to the front for a moment, take the picture in the main
   *  process (saved on this computer), then come back to the journal with the drawer open */
  async function captureChart(pos: number): Promise<void> {
    if (mobile) root.classList.add('hidden'); else PAGES.activate('chart');
    try {
      await new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 350)));
      await addShot(pos, null);
    } finally {
      if (mobile) root.classList.remove('hidden'); else PAGES.activate('journal');
      nt.sel = pos;
    }
  }

  // ------------------------------------------------------------ page plumbing
  async function open() {
    ensure();
    if (mobile) {
      if (pages.learn && pages.learn.isOpen()) pages.learn.close();
      if (pages.news && pages.news.isOpen()) pages.news.close();
      if (pages.dash && document.body.classList.contains('dash-open')) pages.dash.close();
      root.classList.remove('hidden'); document.body.classList.add('jr-open');
    } else PAGES.open('journal');
    shown = true; await reload();
  }
  function close() {
    shown = false;
    if (mobile) { root.classList.add('hidden'); document.body.classList.remove('jr-open'); return; }
    if (PAGES.active() === 'journal') PAGES.activate('chart');
  }
  const visible = () => (mobile ? !root.classList.contains('hidden') : PAGES.active && PAGES.active() === 'journal');
  if (mobile) {
    document.body.appendChild(root);
    onBack(() => { if (visible()) { close(); return true; } return false; });
  } else {
    const btn = document.createElement('button');
    btn.id = 'journal-btn'; btn.className = 'ib ' + JOURNAL_BTN; btn.title = 'ผลการเทรด — สรุปกำไร/ขาดทุน รายวัน รายเดือน จาก MT5 (Ctrl/⌘ + J)';
    btn.innerHTML = `${ICON.html('wallet', 16)}<span class="tb-lbl">ผลการเทรด</span>`;
    btn.onclick = () => (visible() ? close() : open());
    const anchor = $('dash-btn') || $('theme-btn'); if (anchor) anchor.before(btn);
    PAGES.register('journal', 'ผลการเทรด', root, inner('wallet'));
    // full width while the journal is shown: fold the side panel, restore it when back on the chart
    let sideWas: boolean | null = null;
    window.addEventListener('pagechange', (e) => {
      const k = (e as CustomEvent).detail;
      if (!ui.setUI || !S.ui) return;
      if (k === 'journal' && sideWas === null) { sideWas = !!S.ui.side; if (sideWas) ui.setUI('side', false); }
      else if (k === 'chart' && sideWas !== null) { if (sideWas) ui.setUI('side', true); sideWas = null; }
    });
    window.addEventListener('pagechange', (e) => { const k = (e as CustomEvent).detail; btn.classList.toggle('on', k === 'journal'); if (k === 'journal' && !shown) { shown = true; void reload(); } else if (k !== 'journal' && shown) shown = false; });
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'j' && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement as HTMLElement).tagName)) { e.preventDefault(); btn.click(); }
    });
  }
  if (vcg.onJournal) vcg.onJournal(() => { if (visible() && !jr.sampleMode) void reload(); });
  // a position just closed → a toast with "บันทึกไม้นี้" that opens its detail drawer
  async function tagTrade(pos: number) {
    if (jr.sampleMode) { jr.sampleMode = false; store.set('jr.sample', false); jr.raw = null; }
    await open();
    if (!compute().all.some((t) => t.pos === pos) && vcg.journalSync) { try { await vcg.journalSync(); } catch (_) { /* status shows it */ } await reload(); }
    nt.sel = pos; render();
  }
  function quickTag(t: { pos: number; s: string }) {
    const box = document.getElementById('toasts'); if (!box) return;
    const el = document.createElement('div'); el.className = TOAST + ' info ' + JR_QT; el.dataset.pos = String(t.pos);
    el.innerHTML = ICON.html('pencil', 16, 'toast-ic') + '<span></span><button type="button" class="jr-qt-b"></button><button type="button" class="jr-qt-x" aria-label="ปิด">' + ICON.svg('x', 14) + '</button>';
    (el.querySelector('span') as HTMLElement).textContent = `ปิดไม้ ${t.s} แล้ว — จดไว้ก่อนลืม`;
    const b = el.querySelector('.jr-qt-b') as HTMLButtonElement; b.textContent = 'บันทึกไม้นี้';
    b.onclick = () => { el.remove(); void tagTrade(t.pos); };
    (el.querySelector('.jr-qt-x') as HTMLButtonElement).onclick = () => el.remove();
    box.appendChild(el);
    while (box.children.length > 4) box.firstChild!.remove();
    setTimeout(() => el.remove(), 20000);
  }
  if (vcg.onJournalTradeClosed) vcg.onJournalTradeClosed((t: { pos: number; s: string }) => quickTag(t));
  // keep "sync" state fresh while the page is open (backfill progress)
  setInterval(() => { if (visible() && !jr.sampleMode && jr.raw && jr.raw.status && jr.raw.status.state === 'backfill') void reload(); }, 3000);

  return {
    open, close, render, isOpen: visible,
    /** on/off the sample account; `at` (UTC seconds, optional) pins the sample's clock — tests only */
    sample: (on: boolean, at?: number | null) => { setSampleAt(at); jr.sampleMode = !!on; store.set('jr.sample', jr.sampleMode); jr.raw = null; return reload(); },
    setRange: (r: string) => { setRange(r); render(); }, data: () => (jr.raw ? compute() : null), showOnChart,
    /** journal v2: open a trade's detail drawer / the notes and insights */
    detail: (pos: number | null) => { nt.sel = pos; render(); }, notes: () => nt.v, quickTag, tagTrade, captureChart,
    tab: (k: 'overview' | 'insights') => { nt.tab = k; render(); },
  };
})();
pages.journal = JOURNALPAGE;
def({ JOURNALPAGE: [() => JOURNALPAGE] });
