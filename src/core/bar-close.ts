// Candle countdown (pure, no DOM): when does the current bar close, and how long until then.
//  • M1 … H4 — fixed periods: close = open + period
//  • D1      — the broker's day boundary (MT5 server midnight). Bar times reach the app in UTC (the EA subtracts its
//              server-time offset), so the boundary needs that offset: the one the EA reports (hello `offset`) when we
//              have it, otherwise derived from the bar's own open time (a D1 / W1 / MN bar opens at server midnight)
//  • W1, MN  — calendar: next Sunday 00:00 / the 1st of next month, in server time (MT5 weeks start on Sunday)
//  • closed  — weekend or no ticks: `closed` is set and the text is "ตลาดปิด" instead of a negative count
// All times are UNIX seconds (UTC).

/** "market closed" label */
export const CLOSED_TEXT = 'ตลาดปิด';
export const DAY = 86400;
/** stand-in period of a monthly bar (the real length is calendar based) */
export const MN_SEC = 30 * DAY;
/** no tick for this long → the market is treated as closed */
export const STALE_SEC = 10 * 60;

export type TfKind = 'fixed' | 'day' | 'week' | 'month';
const LABELS: Record<string, number> = {
  M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D1: DAY, W1: 7 * DAY, MN: MN_SEC, MN1: MN_SEC,
  '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1H': 3600, '4H': 14400, '1D': DAY, '1W': 7 * DAY, '1M': MN_SEC,
};
/** a timeframe as seconds: a number of seconds, or a label like 'M15' / 'H4' / 'D1' / 'W1' / 'MN' / '1H' */
export function tfSeconds(tf: number | string): number | null {
  if (typeof tf === 'number') return tf > 0 && isFinite(tf) ? tf : null;
  return LABELS[tf] ?? LABELS[String(tf).toUpperCase()] ?? null;
}
export function tfKind(sec: number): TfKind {
  if (sec >= 28 * DAY) return 'month';
  if (sec >= 7 * DAY) return 'week';
  if (sec >= DAY) return 'day';
  return 'fixed';
}

const mod = (a: number, n: number): number => ((a % n) + n) % n;
/** an offset (server time − UTC, seconds) folded into −12h … +14h */
const fold = (o: number): number => { const m = mod(o, DAY); return m > 14 * 3600 ? m - DAY : m; };

/** Server-time offset (seconds, server − UTC) implied by bars that open at server midnight (D1 / W1 / MN, UTC open
 *  times). Uses the most common value of the last `n` bars (DST changes leave a few bars with the old offset);
 *  null when there are no bars. */
export function deriveServerOffset(barOpenTimes: readonly number[], n = 20): number | null {
  const tail = barOpenTimes.filter((t) => isFinite(t)).slice(-n);
  if (!tail.length) return null;
  const count = new Map<number, number>();
  let best = 0, bestN = 0;
  for (const t of tail) {
    const o = fold(-t), k = (count.get(o) || 0) + 1; count.set(o, k);
    if (k >= bestN) { best = o; bestN = k; }        // ties → the most recent value
  }
  return best;
}

/** Close time (UTC seconds) of the bar that opened at `barOpen`. `offset` = server time − UTC (seconds); for D1 / W1 / MN
 *  it is derived from `barOpen` when not given. */
export function nextBarClose(tf: number | string, barOpen: number, offset?: number | null): number {
  const sec = tfSeconds(tf); if (sec == null) return NaN;
  const kind = tfKind(sec);
  if (kind === 'fixed') return barOpen + sec;
  const off = offset ?? fold(-barOpen);
  const local = barOpen + off, dayStart = Math.floor(local / DAY) * DAY;
  if (kind === 'day') return dayStart + DAY - off;
  if (kind === 'week') {
    const dow = new Date(dayStart * 1000).getUTCDay();             // 0 = Sunday, server time
    return dayStart - dow * DAY + 7 * DAY - off;
  }
  const d = new Date(local * 1000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / 1000 - off;
}

/** `mm:ss` under an hour, `hh:mm:ss` under a day, `Xd hh:mm` beyond */
export function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec)), p = (n: number): string => String(n).padStart(2, '0');
  const d = Math.floor(s / DAY), h = Math.floor((s % DAY) / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  if (s < 3600) return `${p(m)}:${p(r)}`;
  if (s < DAY) return `${p(h)}:${p(m)}:${p(r)}`;
  return `${d}d ${p(h)}:${p(m)}`;
}

/** Saturday or Sunday in server time */
export function isWeekend(now: number, offset = 0): boolean {
  const wd = new Date((now + offset) * 1000).getUTCDay();
  return wd === 0 || wd === 6;
}

export interface CountdownInput {
  /** timeframe: seconds or a label ('M5', 'H4', 'D1', 'W1', 'MN', '1H' …) */
  tf: number | string;
  /** open time of the last bar (UTC seconds) */
  barOpen: number;
  /** now (UTC seconds; fractions allowed) */
  now: number;
  /** server time − UTC (seconds) as the EA reports it; derived from the bars when missing */
  offset?: number | null;
  /** time of the last tick (UTC seconds); unknown → the bar's own close decides */
  lastTick?: number | null;
  /** no tick for this long → closed (default STALE_SEC) */
  staleSec?: number;
}
export interface Countdown {
  closed: boolean;
  /** why it is closed */
  reason?: 'weekend' | 'stale';
  /** close time of the running bar (UTC seconds) */
  closeAt: number;
  /** seconds left (0 when closed) */
  remaining: number;
  /** "mm:ss" / "hh:mm:ss" / "Xd hh:mm", or CLOSED_TEXT */
  text: string;
}

/** The countdown of the running bar. A bar whose close has passed while ticks still arrive (a quiet minute, a tick
 *  that has not built the next bar yet) rolls on to the following bar; with no ticks for `staleSec` — or, when the
 *  last tick is unknown, once the bar's close has passed — the market is closed. */
export function barCountdown(i: CountdownInput): Countdown {
  const sec = tfSeconds(i.tf);
  const off = i.offset ?? (sec != null && tfKind(sec) !== 'fixed' ? fold(-i.barOpen) : null);
  let closeAt = nextBarClose(i.tf, i.barOpen, off);
  const closed = (reason: 'weekend' | 'stale'): Countdown => ({ closed: true, reason, closeAt, remaining: 0, text: CLOSED_TEXT });
  if (!isFinite(closeAt) || !isFinite(i.now)) return closed('stale');
  const why = (): 'weekend' | 'stale' => (isWeekend(i.now, off ?? 0) ? 'weekend' : 'stale');
  const hasTick = i.lastTick != null && isFinite(i.lastTick);
  if (hasTick && i.now - (i.lastTick as number) > (i.staleSec ?? STALE_SEC)) return closed(why());
  if (i.now >= closeAt) {
    if (!hasTick) return closed(why());
    for (let k = 0; k < 1000 && i.now >= closeAt; k++) closeAt = nextBarClose(i.tf, closeAt, off);
    if (i.now >= closeAt) return closed('stale');
  }
  const remaining = closeAt - i.now;
  return { closed: false, closeAt, remaining, text: formatCountdown(remaining) };
}
