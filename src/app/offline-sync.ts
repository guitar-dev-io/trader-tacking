// Offline mode + periodic sync: refreshes the local caches on a schedule (economic calendar, candles of a few other
// watchlist symbols) and shows the state in the titlebar pill. Pure decisions live in src/core/offline-sync.ts.
// Read-only: it only requests chart history, nothing here touches an order. Nothing is fetched while offline.
import { ui } from '../ui/registry';
import { netState } from '../ui/net';
import { $, S, store, tf } from './app-core';
import { connStatus, dedupe, toCandle, valid } from './app-data';
import { chartAccount } from './accounts';
import { CACHE, NEWS } from './extras';
import { ageLabel, connectivity, isDue, normalizeSyncPrefs, pickPrefetch } from '../core/offline-sync';
import type { Connectivity, SyncPrefs } from '../core/offline-sync';

let prefs: SyncPrefs = normalizeSyncPrefs(store.get('sync', null));
let lastAt: number = store.get('sync.last', 0);
let netLevel: string | null = null;
let state: Connectivity = 'online';
let running = false;
let waiting: { symbol: string; done: (candles: any[] | null) => void } | null = null;

const compute = (): Connectivity => connectivity({
  navOnline: navigator.onLine,
  sourceConnected: S.source === 'mt5' ? !!connStatus.mt5?.connected : connStatus.connected !== false,
  netLevel,
});

function render() {
  const pill = $('sync-pill'); if (!pill) return;
  const now = Date.now();
  const cached = S.cachedAt > 0;
  const show = state !== 'online' && !!cached;
  pill.classList.toggle('hidden', !show);
  pill.classList.toggle('offline', state !== 'online');
  pill.textContent = show ? `ออฟไลน์ · ข้อมูลจากแคช ${ageLabel(now - S.cachedAt)}` : '';
  pill.title = (lastAt ? `ซิงก์ล่าสุด ${ageLabel(now - lastAt)}` : 'ยังไม่เคยซิงก์') + ' · คลิกเพื่อเปิดการตั้งค่าซิงก์';
}

function refreshState() {
  const was = state; state = compute();
  if (state !== was) {
    render();
    if (was !== 'online' && state === 'online') runNow().catch(() => {});
  }
}

function fetchSymbol(symbol: string): Promise<any[] | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => { waiting = null; resolve(null); }, 8000);
    waiting = { symbol, done: (c) => { clearTimeout(t); waiting = null; resolve(c); } };
    vcg.requestChart({ symbol, candleType: tf().type, to: new Date().toISOString(), inclusive: false, limit: 500, slot: 'sync', account: chartAccount() });
  });
}

async function runNow(force = false): Promise<void> {
  state = compute();
  if (running || state === 'offline') return;
  running = true;
  try {
    await NEWS.refresh(force);
    let got = 0;
    if (prefs.prefetch && S.source === 'mt5' && state === 'online') {
      const ty = tf().type;
      const savedAt: Record<string, number> = {};
      for (const s of S.symbols as string[]) savedAt[s] = await CACHE.savedAt(s, ty);
      const list = pickPrefetch({ symbols: S.symbols, current: S.symbol, savedAt, now: Date.now(), everyMin: prefs.everyMin });
      for (const s of list) {
        const raw = await fetchSymbol(s);
        if (!raw) continue;
        const arr = dedupe(raw.map(toCandle).filter(valid).sort((a: { time: number }, b: { time: number }) => a.time - b.time));
        if (arr.length) { await CACHE.putFor(S.source, s, ty, arr); got++; }
      }
    }
    lastAt = Date.now(); store.set('sync.last', lastAt);
    vcg.log('info', `ซิงก์แคชเสร็จ (ปฏิทินข่าว${got ? ` + ราคา ${got} symbol` : ''})`, null, 'sync');
  } catch (e: any) {
    vcg.log('warn', 'ซิงก์แคชไม่สำเร็จ: ' + (e && e.message), null, 'sync');
  } finally { running = false; render(); }
}

function onMsg(m: any) {
  if (!waiting || m.type !== 'chart' || !m.data) return;
  const d = m.data, sym = d.symbol || (d.history && d.history.symbol);
  if (sym === waiting.symbol && d.history && d.history.candles) waiting.done(d.history.candles);
}

function tick() {
  refreshState();
  if (prefs.on && state !== 'offline' && isDue(lastAt, Date.now(), prefs.everyMin)) runNow().catch(() => {});
  render();
}

netState.subscribe((n) => { netLevel = n ? n.level : null; refreshState(); });
window.addEventListener('online', () => { refreshState(); });
window.addEventListener('offline', () => { refreshState(); });
setInterval(tick, 60000);
setTimeout(tick, 5000);
const pill = $('sync-pill');
if (pill) {
  const open = () => ui.settings?.open('conn');
  pill.onclick = open;
  pill.onkeydown = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
}

ui.sync = {
  prefs: () => ({ ...prefs }),
  set(p) { prefs = normalizeSyncPrefs(p); store.set('sync', prefs); },
  runNow,
  status: () => ({ state, lastAt, running }),
  onMsg,
};
