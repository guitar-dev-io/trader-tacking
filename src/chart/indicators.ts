// The built-in indicators used to live here (11 of them). They are now part of the indicator library
// (src/core/indicators — same ids: sma, ema, wma, bb, donchian, keltner, rsi, macd, stoch, atr, cci, plus 90+ more);
// saved instances are migrated by src/chart/ind-model.ts. This module keeps the Heikin Ashi chart type.
import { heikinAshi as ha } from '../core/indicators/index';
import type { Candle } from '../core/types';

export function heikinAshi(c: Candle[]): Candle[] {
  const r = ha(c);
  return c.map((x, i) => ({ time: x.time, open: r.o[i] as number, high: r.h[i] as number, low: r.l[i] as number, close: r.c[i] as number }));
}

export const IND = { heikinAshi };
export type IndApi = typeof IND;
