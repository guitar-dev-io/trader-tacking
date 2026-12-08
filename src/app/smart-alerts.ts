// Smart alerts runtime: keeps the user's rules, evaluates them (src/core/alert-rules.ts) on each closed bar of
// the open chart, on live quotes and on a 20 s clock (sessions, pre-news), and delivers fired alerts:
// toast + optional sound, OS notification, Telegram/webhook (the existing notify settings), with quiet hours.
// Read-only: nothing here trades. UI: src/ui/alerts (manager modal + the compact list in the ราคา tab).
import { NEWS_SOON } from '../ui/chrome/pages-ui';
import { mount, flushSync } from 'svelte';
import { writable } from 'svelte/store';
import { def } from '../pt';
import { ui } from '../ui/registry';
import { toast } from '../ui/toast';
import { $, S, TZ, fmt, store, tf } from './app-core';
import { chart } from '../chart/chart';
import { beep, onQuotes, switchSymbol } from './app-data';
import { NEWS } from './extras';
import { calendarFeatures, calendarSource } from './calendar-source';
import { pages } from '../pages/registry';
import * as AR from '../core/alert-rules';
import type { AlertRule, Fire, RuleState, QuietHours, CalEvt } from '../core/alert-rules';
import AlertsManager from '../ui/alerts/AlertsManager.svelte';
import SmartAlertsMini from '../ui/alerts/SmartAlertsMini.svelte';

export interface AlertCfg { sound: boolean; os: boolean; push: boolean; quiet: QuietHours; badge: boolean }
export interface HistItem extends Fire { quiet?: boolean }
const CFG_DEF: AlertCfg = { sound: true, os: true, push: true, quiet: { on: false, from: '22:00', to: '07:00' }, badge: true };

// no rules on first run: pre-news warnings need the calendar opt-in (calendar-source.ts), so the user adds them
let rules: AlertRule[] = store.get('salerts.rules', [] as AlertRule[]);
if (!Array.isArray(rules)) rules = [];
const states: Record<string, RuleState> = store.get('salerts.state', {});
let history: HistItem[] = store.get('salerts.hist', []);
const saved: Partial<AlertCfg> = store.get('salerts.cfg', {} as Partial<AlertCfg>);
let cfg: AlertCfg = { ...CFG_DEF, ...saved, quiet: { ...CFG_DEF.quiet, ...(saved.quiet || {}) } };

/** what the Svelte UI renders */
export const alertsUI = writable({ rules, history, cfg, symbol: S.symbol as string, tf: tf().label as string, open: false, newsOn: calendarFeatures.on(), newsSource: calendarSource().name });
const push = () => { alertsUI.set({ rules, history, cfg, symbol: S.symbol, tf: tf().label, open: managerOpen, newsOn: calendarFeatures.on(), newsSource: calendarSource().name }); try { flushSync(); } catch (_) { /* not mounted yet */ } };

let saveT: ReturnType<typeof setTimeout> | undefined;
const saveState = () => { clearTimeout(saveT); saveT = setTimeout(() => store.set('salerts.state', states), 2000); };
const st = (id: string): RuleState => states[id] || (states[id] = {});

// ------------------------------------------------------------------ delivery
const hhmm = (ms: number) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function deliver(f: Fire): void {
  const quiet = AR.inQuiet(cfg.quiet, new Date(f.time));
  const symDigits = S.digits[f.symbol] ?? 2;
  // prices not live (stale ticks / market closed): the alert says so instead of acting as if they were (news / session alerts are about the clock)
  const tn = f.kind === 'news' || f.kind === 'session' ? null : ui.trust?.note(f.symbol); if (tn) f = { ...f, reason: `${f.reason} · ⚠ ${tn}` };
  const { title, body } = AR.fireText(f, hhmm, (v) => fmt(v, symDigits));
  history = [{ ...f, quiet }, ...history].slice(0, 100);
  store.set('salerts.hist', history);
  toast(`${title} — ${f.reason}`, f.kind === 'news' || f.kind === 'spread' ? 'warn' : 'info', 10000);
  vcg.log('info', `แจ้งเตือน: ${title}`, { rule: f.ruleId, kind: f.kind, price: f.price }, 'alert');
  if (!quiet) {
    if (cfg.sound) beep();
    if (cfg.os) { try { new Notification(title, { body }); } catch (_) { /* no permission */ } }
    if (cfg.push && vcg.notify) vcg.notify('alert', { rule: f.kind, symbol: f.symbol, tf: f.tf, price: f.price, time: new Date(f.time).toISOString(), reason: f.reason }, `${title}\n${body}`);
  }
  updateBadge(); push(); saveState();
}
const run = (fires: (Fire | null)[]) => { for (const f of fires) if (f) deliver(f); };

// ------------------------------------------------------------------ evaluation
let lastBarKey = '';
/** after each analysis of the open chart (app-analysis runAnalysis): bar rules, once per newly closed bar */
function onBar(): void {
  const closed = S.candles.slice(0, -1);
  if (closed.length < 20 || S.replay) return;
  const key = `${S.symbol}|${tf().label}|${closed[closed.length - 1].time}`;
  if (key === lastBarKey) return;
  const first = !lastBarKey || !lastBarKey.startsWith(`${S.symbol}|${tf().label}|`);
  lastBarKey = key;
  // candles carry chart time (UTC + TZ); alerts use UTC
  const candles = closed.map((c: { time: number }) => ({ ...c, time: c.time - TZ }));
  const ctx: AR.BarCtx = { symbol: S.symbol, tf: tf().label, candles, A: S.A, B: S.B, fmt: (v) => fmt(v) };
  const now = Date.now();
  for (const r of rules) {
    if (!['zone', 'structure', 'sweep', 'pattern', 'rsi'].includes(r.kind)) continue;
    // a freshly opened chart: remember what's already there without alerting about old bars/zones
    if (first) { const s = st(r.id), keep = s.lastFire, done = s.done; AR.evalBar({ ...r, enabled: true, cooldownMin: 0, once: false }, ctx, s, now); s.lastFire = keep; s.done = done; continue; }
    run([AR.evalBar(r, ctx, st(r.id), now)]);
  }
  saveState();
}
/** live quotes: price/spread rules for any symbol, zone entry on the open chart */
function onTick(list: { symbol: string; bid: number | null; ask: number | null; spread?: number }[]): void {
  if (S.replay) return;
  const now = Date.now();
  for (const q of list) for (const r of rules) {
    if (r.kind === 'price' || r.kind === 'spread' || (r.kind === 'zone' && q.symbol === S.symbol && S.B)) {
      const ctx: AR.TickCtx = { symbol: q.symbol, bid: q.bid, ask: q.ask, spread: q.spread, B: q.symbol === S.symbol ? S.B : null, fmt: (v) => fmt(v, S.digits[q.symbol] ?? 2) };
      run([AR.evalTick(r, ctx, st(r.id), now)]);
    }
  }
}
// calendar data only when the user opted in (calendar-source.ts: the provider's terms restrict use)
const calEvents = (): CalEvt[] => (calendarFeatures.on() && NEWS.events ? NEWS.events() : []);
function onClock(now = Date.now()): void {
  for (const r of rules) if (r.kind === 'session' || (r.kind === 'news' && calendarFeatures.on())) run([AR.evalClock(r, S.symbol, st(r.id), now, calEvents())]);
  updateBadge(now);
}

// ------------------------------------------------------------------ header badge "ข่าวแรงใน X นาที"
function updateBadge(now = Date.now()): void {
  let b = document.getElementById('news-soon') as HTMLButtonElement | null;
  if (!b) {
    b = document.createElement('button'); b.id = 'news-soon'; b.className = NEWS_SOON + ' hidden'; b.type = 'button';
    b.title = 'ข่าวเศรษฐกิจผลกระทบสูงที่เกี่ยวกับ symbol นี้ — กดเพื่อดูปฏิทิน';
    b.onclick = () => pages.news?.open?.();
    const net = $('net'); net.parentElement.insertBefore(b, net);
  }
  const next = cfg.badge ? calEvents().filter((e) => e.impact === 'High' && e.t * 1000 > now && e.t * 1000 - now <= 3600e3).sort((a, c) => a.t - c.t)[0] : null;
  if (!next) { b.classList.add('hidden'); return; }
  const m = Math.max(1, Math.round((next.t * 1000 - now) / 60e3));
  b.textContent = `ข่าวแรงใน ${m} นาที`;
  b.setAttribute('aria-label', `ข่าวแรงใน ${m} นาที: ${next.ccy} ${next.title}`);
  b.title = `${next.ccy} ${next.title}${next.forecast ? ' · คาด ' + next.forecast : ''} — กดเพื่อดูปฏิทิน`;
  b.classList.toggle('urgent', m <= 15);
  b.classList.remove('hidden');
}

// ------------------------------------------------------------------ actions (used by the UI and Claude)
function addRule(r: AlertRule): void { rules = [...rules, r]; store.set('salerts.rules', rules); push(); }
function addPreset(key: string, symbol = S.symbol as string, tfl = tf().label as string): AlertRule | null {
  const p = AR.PRESETS.find((x) => x.key === key); if (!p) return null;
  const r = p.make(symbol, tfl); addRule(r); toast(`เพิ่มการแจ้งเตือน: ${AR.describe(r)}`, 'ok'); return r;
}
/** one-shot price alert; the direction follows where the price is now */
function addPrice(price: number, symbol = S.symbol as string): AlertRule {
  const q = S.quotes[symbol], bid = q && q.bid != null ? q.bid : S.candles.length ? S.candles[S.candles.length - 1].close : price;
  const r: AlertRule = { id: AR.newId(), kind: 'price', symbol, enabled: true, once: true, cooldownMin: 0, created: Date.now(), price, dir: price >= bid ? 'up' : 'down' };
  addRule(r); toast(`เพิ่มการแจ้งเตือน: ${AR.describe(r)}`, 'ok'); return r;
}
function updateRule(id: string, patch: Partial<AlertRule>): void {
  rules = rules.map((r) => (r.id === id ? { ...r, ...patch } : r));
  if (patch.enabled) { const s = st(id); delete s.done; }
  store.set('salerts.rules', rules); saveState(); push();
}
function removeRule(id: string): void { rules = rules.filter((r) => r.id !== id); delete states[id]; store.set('salerts.rules', rules); saveState(); push(); }
function setCfg(patch: Partial<AlertCfg>): void { cfg = { ...cfg, ...patch, quiet: { ...cfg.quiet, ...(patch.quiet || {}) } }; store.set('salerts.cfg', cfg); updateBadge(); push(); }
function clearHistory(): void { history = []; store.set('salerts.hist', history); push(); }
/** jump the chart to the bar an alert talks about */
function jump(h: HistItem): void {
  const go = () => {
    if (!h.barTime || !S.candles.length) return;
    const span = tf().sec, t = h.barTime + TZ;
    try { chart.timeScale().setVisibleRange({ from: t - span * 60, to: t + span * 20 }); } catch (_) { /* not loaded */ }
  };
  closeManager();
  if (h.symbol && h.symbol !== S.symbol && h.symbol !== '*') { switchSymbol(h.symbol); setTimeout(go, 1500); } else go();
}

// ------------------------------------------------------------------ UI mounting
let managerOpen = false;
function openManager(): void { managerOpen = true; push(); }
function closeManager(): void { managerOpen = false; push(); }
function setNewsOn(v: boolean): void { calendarFeatures.set(v); }
calendarFeatures.onChange(() => { updateBadge(); push(); });
const api = { setNewsOn, newsLabel: calendarFeatures.label, addPreset, addPrice, addRule, updateRule, removeRule, setCfg, clearHistory, jump, open: openManager, close: closeManager, describe: AR.describe, newId: AR.newId, presets: AR.PRESETS, kindName: AR.KIND_NAME, hhmm };
export type AlertsApi = typeof api;
const host = document.createElement('div'); host.id = 'salerts-host'; document.body.appendChild(host);
mount(AlertsManager, { target: host, props: { api } });
const mini = document.getElementById('smart-alerts');
if (mini) mount(SmartAlertsMini, { target: mini, props: { api } });

onQuotes(onTick);
setInterval(onClock, 20000); setTimeout(onClock, 3000);
// keep the symbol/timeframe shown by the UI in sync (cheap; runs only when they change)
let lastSym = ''; setInterval(() => { const k = S.symbol + tf().label; if (k !== lastSym) { lastSym = k; push(); } }, 1000);

const SMART = {
  onBar, onTick, onClock, list: () => ({ rules: rules.map((r) => ({ ...r, description: AR.describe(r), state: states[r.id] || {} })), history, cfg, news: { optIn: calendarFeatures.on(), source: calendarSource().name } }),
  ownsNews: () => calendarFeatures.on() && rules.some((r) => r.kind === 'news' && r.enabled), ...api,
};
ui.alerts = SMART;
def({ SMART_ALERTS: [() => SMART] });
push();
export { SMART };
