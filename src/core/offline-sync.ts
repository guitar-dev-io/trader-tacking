// Offline mode + periodic sync (pure, no DOM, no Date.now: callers pass `now`): sync preferences, the online / limited /
// offline decision, "is a sync due", Thai age labels, which watchlist symbols to prefetch and which cache entries to evict.
// INFORMATION ONLY — it decides what to refresh in the local cache; nothing here touches an order or an account.
/** interval choices in minutes (0 = automatic sync off) */
export const SYNC_CHOICES = [0, 5, 15, 30, 60];
export interface SyncPrefs { on: boolean; everyMin: number; prefetch: boolean }
export const DEFAULT_SYNC: SyncPrefs = { on: true, everyMin: 15, prefetch: true };
/** fills gaps and snaps junk to the defaults */
export function normalizeSyncPrefs(raw: unknown): SyncPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    on: typeof r.on === 'boolean' ? r.on : DEFAULT_SYNC.on,
    everyMin: typeof r.everyMin === 'number' && SYNC_CHOICES.includes(r.everyMin) ? r.everyMin : DEFAULT_SYNC.everyMin,
    prefetch: typeof r.prefetch === 'boolean' ? r.prefetch : DEFAULT_SYNC.prefetch,
  };
}
export type Connectivity = 'online' | 'limited' | 'offline';
/** offline: the device has no network. limited: network but the data source is not connected / the feed is down or stale */
export function connectivity(i: { navOnline: boolean; sourceConnected: boolean; netLevel?: string | null }): Connectivity {
  if (!i.navOnline || i.netLevel === 'offline') return 'offline';
  if (!i.sourceConnected || i.netLevel === 'down' || i.netLevel === 'stale') return 'limited';
  return 'online';
}
export function isDue(lastAt: number, now: number, everyMin: number): boolean {
  if (!(everyMin > 0)) return false;
  if (!lastAt) return true;
  return now - lastAt >= everyMin * 60000;
}
/** Thai "how long ago" label */
export function ageLabel(ms: number): string {
  const s = Math.max(0, ms) / 1000;
  if (s < 60) return 'เมื่อสักครู่';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} นาทีที่แล้ว`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} ชม.ที่แล้ว`;
  return `${Math.floor(h / 24)} วันที่แล้ว`;
}
/** cached bars older than two bars of the timeframe are stale */
export function isStale(savedAt: number, now: number, tfSec: number): boolean {
  return now - savedAt > 2 * tfSec * 1000;
}
/** symbols (not `current`) whose cache entry is missing or due, oldest first, at most `max` */
export function pickPrefetch(i: { symbols: string[]; current: string; savedAt: Record<string, number>; now: number; everyMin: number; max?: number }): string[] {
  const max = i.max ?? 5;
  const seen = new Set<string>();
  return i.symbols
    .filter((s) => s !== i.current && !seen.has(s) && seen.add(s))
    .filter((s) => !i.savedAt[s] || isDue(i.savedAt[s]!, i.now, i.everyMin || 15))
    .sort((a, b) => (i.savedAt[a] || 0) - (i.savedAt[b] || 0))
    .slice(0, max);
}
/** keys to delete so that at most `max` entries remain; the oldest `saved` go first */
export function pruneKeys(entries: { key: string; saved: number }[], max = 60): string[] {
  const extra = entries.length - max;
  if (extra <= 0) return [];
  return entries.slice().sort((a, b) => a.saved - b.saved).slice(0, extra).map((e) => e.key);
}
