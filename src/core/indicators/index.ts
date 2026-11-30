// Indicator library: registry, defaults, search and computation. Pure (no DOM): used by the chart, the unit tests
// (gen/indicators.js) and the read-only Claude tool (get_indicator).
import type { Bar, CalcContext, CalcResult, Category, IndicatorDef, OutputDef, ParamValue, Params } from './types';
import { CATEGORIES } from './types';
import { MA } from './ma';
import { TREND } from './trend';
import { MOMENTUM } from './momentum';
import { VOLATILITY } from './volatility';
import { VOLUME, hasVolume } from './volume';
import { LEVELS, heikinAshi } from './levels';
import { STATS } from './stats';
import { PATTERNS } from './patterns';
import * as U from './util';

export type { Bar, CalcContext, CalcResult, Category, IndicatorDef, OutputDef, ParamValue, Params } from './types';
export type { InputDef, Marker, Profile, Series } from './types';
export { CATEGORIES, hasVolume, heikinAshi, U };

export const ALL: IndicatorDef[] = [...MA, ...TREND, ...MOMENTUM, ...VOLATILITY, ...VOLUME, ...LEVELS, ...STATS, ...PATTERNS];
export const BY_ID: Record<string, IndicatorDef> = Object.fromEntries(ALL.map((d) => [d.id, d]));
export const get = (id: string): IndicatorDef | undefined => BY_ID[id];

/** default inputs of an indicator */
export const defaults = (d: IndicatorDef): Params => Object.fromEntries(d.inputs.map((i) => [i.key, i.default]));
/** user params checked against the input definitions (unknown keys dropped, numbers clamped, defaults filled) */
export function normalize(d: IndicatorDef, p: Record<string, unknown> = {}): Params {
  const out: Params = {};
  for (const i of d.inputs) {
    const v = p[i.key];
    if (i.type === 'int' || i.type === 'float') {
      let x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? parseFloat(v) : NaN;
      if (!Number.isFinite(x)) x = i.default as number;
      if (i.min != null) x = Math.max(i.min, x);
      if (i.max != null) x = Math.min(i.max, x);
      out[i.key] = i.type === 'int' ? Math.round(x) : x;
    } else if (i.type === 'bool') out[i.key] = typeof v === 'boolean' ? v : v === 'true' ? true : v === 'false' ? false : (i.default as boolean);
    else if (i.type === 'select' || i.type === 'source') out[i.key] = typeof v === 'string' && (i.options || []).some((o) => o.value === v) ? v : (i.default as string);
    else out[i.key] = typeof v === 'string' || typeof v === 'number' ? (i.type === 'symbol' ? String(v).trim().toUpperCase() : v) : (i.default as ParamValue);
  }
  return out;
}
export function compute(id: string | IndicatorDef, bars: Bar[], params: Record<string, unknown> = {}, ctx: CalcContext = {}): CalcResult {
  const d = typeof id === 'string' ? BY_ID[id] : id;
  if (!d) throw new Error('unknown indicator ' + String(id));
  return d.calc(bars, normalize(d, params), ctx);
}
/** drawing shift of an output, in bars */
export const offsetOf = (o: OutputDef, p: Params): number => (typeof o.offset === 'function' ? o.offset(p) : o.offset || 0);

/** case-insensitive search over English / Thai names, id and tags; best matches first */
export function search(q: string, list: IndicatorDef[] = ALL): IndicatorDef[] {
  const s = q.trim().toLowerCase(); if (!s) return list.slice();
  const words = s.split(/\s+/);
  const score = (d: IndicatorDef): number => {
    const name = d.name.toLowerCase(), hay = [d.id, name, d.nameTh, ...(d.tags || [])].join(' ').toLowerCase();
    if (!words.every((w) => hay.includes(w))) return 0;
    return d.id === s || name === s ? 4 : name.startsWith(s) || d.id.startsWith(s) ? 3 : d.nameTh.toLowerCase().includes(s) ? 2 : 1;
  };
  return list.map((d) => [d, score(d)] as const).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
}
/** short label: "RSI 14", "Bollinger Bands 20, 2" */
export function label(d: IndicatorDef, p: Params): string {
  const vals = d.inputs.filter((i) => i.type === 'int' || i.type === 'float' || i.type === 'symbol' || (i.type === 'select' && i.key !== 'source')).map((i) => p[i.key]).filter((v) => v !== '' && v != null);
  return vals.length ? `${d.name} ${vals.join(', ')}` : d.name;
}

/** values at bar `at` (default: the last bar) — the read-only summary for Claude / the API */
export function valuesAt(d: IndicatorDef, r: CalcResult, at: number): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const o of d.outputs) {
    if (o.kind === 'candles') { for (const s of ['o', 'h', 'l', 'c']) { const v = r.values[o.key + '_' + s]; out[o.key + '_' + s] = v ? v[at] ?? null : null; } continue; }
    const v = r.values[o.key]; out[o.key] = v ? v[at] ?? null : null;
  }
  return out;
}
export const count = (): number => ALL.length;
export const byCategory = (c: Category): IndicatorDef[] => ALL.filter((d) => d.category === c);
