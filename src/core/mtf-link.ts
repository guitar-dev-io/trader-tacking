// Multi-timeframe linking (TradingView-style link groups A/B/C) — the pure part, no DOM:
//  • link groups and a small hub that relays symbol / visible time range / crosshair between the charts of a group
//    without echo loops (a member never gets its own event back, and events published while one is being
//    delivered are dropped: a chart that moves because another one moved must not re-broadcast)
//  • time mapping between timeframes: a crosshair time maps to the bar that CONTAINS it on another timeframe
//    (the last bar opening at or before it), so 10:45 on M15 points at the 08:00 bar on H4
//  • higher-timeframe zones / structure turned into overlay items for a lower-timeframe chart (drawn faded, labelled)
// The renderer side (DOM, lightweight-charts) is src/chart/link.ts; the HTF overlay is drawn by src/chart/mtf.ts.
import type { Candle } from './types';

export type LinkGroup = 'A' | 'B' | 'C';
export const LINK_GROUPS: readonly LinkGroup[] = ['A', 'B', 'C'];
/** group colours (the chip on each linked chart) */
export const LINK_COLORS: Record<LinkGroup, string> = { A: '#f23645', B: '#2962ff', C: '#22ab94' };

export const normGroup = (v: unknown): LinkGroup | null => (v === 'A' || v === 'B' || v === 'C' ? v : null);
/** none → A → B → C → none (the chip click) */
export function nextGroup(g: unknown): LinkGroup | null {
  const cur = normGroup(g);
  if (!cur) return 'A';
  const i = LINK_GROUPS.indexOf(cur);
  return i === LINK_GROUPS.length - 1 ? null : (LINK_GROUPS[i + 1] as LinkGroup);
}

// ------------------------------------------------------------------ time mapping
/** start of the bar of `sec` seconds that contains `t` (bars aligned to `offset`, e.g. the chart's timezone shift) */
export const bucketTime = (t: number, sec: number, offset = 0): number => Math.floor((t - offset) / sec) * sec + offset;

/** time of the bar in `times` (ascending bar open times) that contains `t`: the last one opening at or before it.
 *  null when `t` is before the first bar, or after the last bar's end when `sec` is given (no bar there yet). */
export function containingBarTime(times: readonly number[], t: number, sec?: number): number | null {
  const n = times.length;
  if (!n || !isFinite(t)) return null;
  const first = times[0] as number, last = times[n - 1] as number;
  if (t < first) return null;
  if (t >= last) return sec != null && t >= last + sec ? null : last;
  let lo = 0, hi = n - 1;                    // times[lo] <= t < times[hi]
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if ((times[m] as number) <= t) lo = m; else hi = m; }
  return times[lo] as number;
}

/** where a crosshair at `t` goes on a chart with these bars: the containing bar, else the bucket of its timeframe */
export function crosshairTime(times: readonly number[], t: number, sec: number, offset = 0): number {
  return containingBarTime(times, t) ?? bucketTime(t, sec, offset);
}

export interface TimeRange { from: number; to: number }
/** a visible range taken from a chart of `fromSec` bars, for a chart of `toSec` bars: the same span of time, with
 *  at least `minBars` of the target's bars so that a higher timeframe does not zoom into a single bar */
export function mapRange(r: TimeRange, toSec: number, minBars = 8): TimeRange {
  let { from, to } = r;
  if (!(to > from)) to = from + toSec;
  const span = to - from, want = minBars * toSec;
  if (span < want) { const mid = (from + to) / 2; from = mid - want / 2; to = mid + want / 2; }
  return { from: Math.floor(from), to: Math.ceil(to) };
}

/** the higher timeframes worth overlaying on a chart of `sec` seconds (from the app's TFS list), nearest first */
export function higherTfs<T extends { sec: number }>(tfs: readonly T[], sec: number, max = 2): T[] {
  return tfs.filter((t) => t.sec > sec && t.sec <= sec * 400).sort((a, b) => a.sec - b.sec).slice(0, max);
}
/** default overlay for a chart: the two "classic" higher timeframes (M15 → H4 + D1, H1 → H4 + D1, M5 → H1 + H4 …) */
export function defaultOverlayTfs<T extends { sec: number }>(tfs: readonly T[], sec: number): T[] {
  const want = sec <= 300 ? [3600, 14400] : sec <= 3600 ? [14400, 86400] : sec <= 14400 ? [86400, 604800] : [604800];
  return tfs.filter((t) => want.includes(t.sec) && t.sec > sec);
}

// ------------------------------------------------------------------ the hub
export type LinkEvent =
  | { kind: 'symbol'; symbol: string }
  | { kind: 'range'; range: TimeRange; sec: number }
  | { kind: 'cross'; time: number | null; price: number | null; sec: number };
export interface LinkMember { id: string; group: () => LinkGroup | null; on: (e: LinkEvent) => void }

export interface LinkHub {
  add(m: LinkMember): () => void;
  /** send to the other members of `fromId`'s group; returns how many got it */
  publish(fromId: string, e: LinkEvent): number;
  /** send to a group on behalf of something that is not (or not yet) a member, e.g. a widget whose chart is not mounted */
  send(group: LinkGroup | null, e: LinkEvent, exceptId?: string): number;
  /** every delivered event (e.g. the dashboard applies a symbol to all widgets of the group, mounted or not) */
  listen(fn: (group: LinkGroup, e: LinkEvent, fromId: string) => void): () => void;
  members(group?: LinkGroup | null): string[];
  /** the last symbol of a group (a chart joining a group takes it) */
  symbolOf(group: LinkGroup | null): string | null;
}
export function createLinkHub(): LinkHub {
  const ms = new Map<string, LinkMember>();
  const lastSym: Partial<Record<LinkGroup, string>> = {};
  const listeners = new Set<(group: LinkGroup, e: LinkEvent, fromId: string) => void>();
  let delivering = false;
  function send(g: LinkGroup | null, e: LinkEvent, fromId = ''): number {
    if (!g || delivering) return 0;                     // unlinked, or an echo of a delivery in progress
    if (e.kind === 'symbol') {
      if (!e.symbol) return 0;
      lastSym[g] = e.symbol;
    }
    let n = 0; delivering = true;
    try {
      for (const m of ms.values()) {
        if (m.id === fromId || m.group() !== g) continue;
        try { m.on(e); n++; } catch (_) { /* one member's bug must not stop the others */ }
      }
      for (const fn of listeners) { try { fn(g, e, fromId); } catch (_) { /* ignore */ } }
    } finally { delivering = false; }
    return n;
  }
  return {
    add(m) { ms.set(m.id, m); return () => { if (ms.get(m.id) === m) ms.delete(m.id); }; },
    publish(fromId, e) { const src = ms.get(fromId); return src ? send(src.group(), e, fromId) : 0; },
    send,
    listen(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    members(group) { return [...ms.values()].filter((m) => (group === undefined ? true : m.group() === group)).map((m) => m.id); },
    symbolOf(group) { return group ? lastSym[group] ?? null : null; },
  };
}

// ------------------------------------------------------------------ HTF zones / structure for a lower-TF chart
interface ZoneLike { top: number; bottom: number; touches: number; first: number; kind: 'support' | 'resistance' }
interface SwingLike { i: number; type: 'H' | 'L'; price: number; label: string }
interface EventLike { type: string; dir: number; idx: number; price: number }
export interface AnalysisLike { zones: readonly ZoneLike[]; swings: readonly SwingLike[]; events: readonly EventLike[] }
export interface HtfZone { tf: string; kind: 'support' | 'resistance'; top: number; bottom: number; from: number; touches: number; label: string }
export interface HtfLevel { tf: string; price: number; from: number; kind: 'swingH' | 'swingL' | 'event'; label: string }
export interface HtfOverlay { tf: string; zones: HtfZone[]; levels: HtfLevel[] }

/** turn an analysis of HTF bars (`bars` = the CLOSED bars it was run on) into overlay items for a lower timeframe:
 *  zones with the time they started, the last swing high / low and the last BOS / CHoCH level, each labelled with
 *  the timeframe ("4H แนวรับ ×3"). Bar indices become times, so the lower-TF chart can place them. */
export function htfOverlay(A: AnalysisLike | null | undefined, bars: readonly Pick<Candle, 'time'>[], tf: string, maxZones = 6): HtfOverlay {
  const out: HtfOverlay = { tf, zones: [], levels: [] };
  if (!A || !bars.length) return out;
  const T = (i: number): number => (bars[Math.max(0, Math.min(bars.length - 1, i))] as Pick<Candle, 'time'>).time;
  for (const z of A.zones.slice(0, maxZones)) {
    out.zones.push({ tf, kind: z.kind, top: z.top, bottom: z.bottom, from: T(z.first), touches: z.touches,
      label: `${tf} ${z.kind === 'support' ? 'แนวรับ' : 'แนวต้าน'} ×${z.touches}` });
  }
  const sw = [...A.swings].reverse();
  const h = sw.find((s) => s.type === 'H'), l = sw.find((s) => s.type === 'L');
  if (h) out.levels.push({ tf, price: h.price, from: T(h.i), kind: 'swingH', label: `${tf} ${h.label}` });
  if (l) out.levels.push({ tf, price: l.price, from: T(l.i), kind: 'swingL', label: `${tf} ${l.label}` });
  const ev = A.events[A.events.length - 1];
  if (ev) out.levels.push({ tf, price: ev.price, from: T(ev.idx), kind: 'event', label: `${tf} ${ev.type} ${ev.dir === 1 ? '▲' : '▼'}` });
  return out;
}
