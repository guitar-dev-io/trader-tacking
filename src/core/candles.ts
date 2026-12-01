// Guards for candle data: a bar with a zero / missing price (broken history row, a quote with bid 0 or null from a
// symbol the broker does not quote) must never reach a chart — one such bar stretches the price axis down to 0.
export interface Bar { time: number; open: number; high: number; low: number; close: number }

/** a usable price: a finite number above 0 */
export const validPrice = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;

/** a bar every chart can draw: finite time, every price finite and > 0 */
export const isValidBar = (c: any): boolean => !!c && Number.isFinite(c.time) && validPrice(c.open) && validPrice(c.high) && validPrice(c.low) && validPrice(c.close);

/** drop the bars that are not drawable */
export const cleanBars = <T extends Bar>(arr: T[]): T[] => arr.filter(isValidBar);

/**
 * Fold a live quote into the forming bar (same period: close/high/low) or start a new bar (later period).
 * `tSec` is the quote time in chart time (UTC + tz), `sec` the timeframe length. Returns true when the bars changed;
 * an invalid bid or an empty list leaves the bars untouched.
 */
export function mergeQuote(bars: Bar[], bid: unknown, tSec: number, sec: number, tz: number): boolean {
  if (!validPrice(bid) || !bars.length || !Number.isFinite(tSec)) return false;
  const start = Math.floor((tSec - tz) / sec) * sec + tz, last = bars[bars.length - 1];
  if (start > last.time) { bars.push({ time: start, open: bid, high: bid, low: bid, close: bid }); return true; }
  if (start === last.time) { last.close = bid; last.high = Math.max(last.high, bid); last.low = Math.min(last.low, bid); return true; }
  return false;
}
