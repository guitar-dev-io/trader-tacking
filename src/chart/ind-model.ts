// Indicator instances on the chart: the saved shape, migration of the old format, persistence, pane groups.
// No DOM / chart here (src/chart/ind-chart.ts draws them).
//
// Stored: 'inds' = the one list shown on every symbol (as before), 'inds.typeDefaults' = per-indicator default
// inputs/style ("บันทึกเป็นค่าเริ่มต้นของตัวนี้"), 'inds.fav', 'inds.recent', 'inds.panes' = pane heights.
// The old built-in format ({id, type, color, params}, 11 indicators) is read as the current one until the first save
// (then 'inds.v' = 2).
import * as LIB from '../core/indicators/index';
import type { IndicatorDef, Params } from '../core/indicators/index';

/** an indicator on the chart (S.inds) */
export interface Ind {
  id: number;
  /** library id, or 'custom' for a user script */
  type: string;
  params: Record<string, any>;
  scriptId?: number;
  /** legacy single colour (old saves; still the colour of single-line indicators) */
  color?: string;
  /** per output: colour, line width, shown */
  colors?: Record<string, string>;
  widths?: Record<string, number>;
  off?: Record<string, boolean>;
  /** the whole indicator hidden (still in the legend) */
  hidden?: boolean;
  /** horizontal levels in its pane (default: the definition's) */
  levels?: number[];
  /** pane group of a pane indicator (indicators with the same group share a pane) */
  pane?: number;
}
export interface Store { get<T>(k: string, d: T): T; set(k: string, v: unknown): void }

export const MAX_RECENT = 8;

/** parameter names that changed between the old built-in set and the library */
const OLD_PARAMS: Record<string, (p: Record<string, any>) => Record<string, any>> = {
  keltner: (p) => ({ ...p, atr: p.atr ?? p.period ?? 20 }),   // the old Keltner used one length for EMA and ATR
};
/** outputs the old built-in drew, where the library has more (the extra ones start switched off so an upgraded chart looks the same) */
export const OLD_OUTPUTS: Record<string, string[]> = { donchian: ['up', 'lo'] };
/** the old built-in list → the current shape, extra library outputs off (see OLD_OUTPUTS) */
export function migrateOld(list: unknown): Ind[] {
  const out = migrateList(list);
  for (const x of out) {
    const keep = OLD_OUTPUTS[x.type], d = keep && LIB.get(x.type);
    if (!d) continue;
    for (const o of d.outputs) if (!keep.includes(o.key) && !(x.off && o.key in x.off)) x.off = { ...(x.off || {}), [o.key]: true };
  }
  return out;
}
/** old saved instance → current shape (unknown types are kept so nothing the user had is lost) */
export function migrateOne(x: any, i: number): Ind | null {
  if (!x || typeof x !== 'object' || typeof x.type !== 'string') return null;
  const ind: Ind = { id: Number.isFinite(+x.id) && +x.id > 0 ? +x.id : i + 1, type: x.type, params: { ...(x.params || {}) } };
  for (const k of ['scriptId', 'color', 'colors', 'widths', 'off', 'hidden', 'levels', 'pane'] as const) if (x[k] != null) (ind as any)[k] = x[k];
  const d = LIB.get(ind.type);
  if (d) {
    ind.params = LIB.normalize(d, OLD_PARAMS[d.id] ? OLD_PARAMS[d.id]!(ind.params) : ind.params);
    // old single colour → the colour of the first output (only single-line indicators used it)
    if (ind.color && !ind.colors && d.outputs.length === 1) ind.colors = { [d.outputs[0]!.key]: ind.color };
  }
  return ind;
}
export function migrateList(list: unknown): Ind[] {
  if (!Array.isArray(list)) return [];
  const out = list.map(migrateOne).filter((x): x is Ind => x != null), seen = new Set<number>();
  let next = Math.max(0, ...out.map((x) => x.id)) + 1;
  for (const x of out) { if (seen.has(x.id)) x.id = next++; seen.add(x.id); }
  assignPanes(out);
  return out;
}
/** give every pane indicator a pane group (its own pane unless it already shares one) */
export function assignPanes(list: Ind[]): void {
  let g = Math.max(0, ...list.map((x) => x.pane || 0));
  for (const x of list) if (placement(x) === 'pane' && !x.pane) x.pane = ++g;
}
export function placement(x: Ind): 'overlay' | 'pane' | 'custom' {
  if (x.type === 'custom') return 'custom';
  const d = LIB.get(x.type); return d ? d.placement : 'overlay';
}

/** the chart's list (one for all symbols). The old built-in format ('inds.v' < 2) is migrated in memory only:
 *  'inds' stays as saved until the user changes the list (a restored backup reads back unchanged). */
export function loadFor(store: Store): Ind[] {
  const raw = store.get<unknown>('inds', []);
  return store.get<number>('inds.v', 0) < 2 ? migrateOld(raw) : migrateList(raw);
}
/** save the list in the current format (from then on it is not migrated again) */
export const saveFor = (store: Store, list: Ind[]): void => { store.set('inds', list); store.set('inds.v', 2); };
/** a new instance of a library indicator, with the user's saved defaults for that indicator */
export function newInstance(store: Store, list: Ind[], type: string, extra: Partial<Ind> = {}): Ind {
  const id = Math.max(0, ...list.map((i) => i.id)) + 1, d = LIB.get(type);
  const td = (store.get<Record<string, Partial<Ind>>>('inds.typeDefaults', {}) || {})[type] || {};
  const ind: Ind = { id, type, params: d ? LIB.normalize(d, { ...(td.params || {}), ...(extra.params || {}) }) : { ...(extra.params || {}) }, ...extra };
  if (d) { ind.params = LIB.normalize(d, { ...(td.params || {}), ...(extra.params || {}) }); for (const k of ['colors', 'widths', 'off', 'levels'] as const) if (td[k] && !ind[k]) (ind as any)[k] = JSON.parse(JSON.stringify(td[k])); }
  if (placement(ind) === 'pane' && !ind.pane) ind.pane = Math.max(0, ...list.map((x) => x.pane || 0)) + 1;
  return ind;
}
/** remember an instance's inputs and style as the default for new ones of that indicator */
export function saveTypeDefault(store: Store, ind: Ind): void {
  const all = { ...(store.get<Record<string, unknown>>('inds.typeDefaults', {}) || {}) };
  all[ind.type] = JSON.parse(JSON.stringify({ params: ind.params, colors: ind.colors, widths: ind.widths, off: ind.off, levels: ind.levels }));
  store.set('inds.typeDefaults', all);
}
export function touchRecent(store: Store, type: string): string[] {
  const r = [type, ...store.get<string[]>('inds.recent', []).filter((t) => t !== type)].slice(0, MAX_RECENT);
  store.set('inds.recent', r); return r;
}
export function toggleFav(store: Store, type: string): string[] {
  const f = store.get<string[]>('inds.fav', []), r = f.includes(type) ? f.filter((t) => t !== type) : [...f, type];
  store.set('inds.fav', r); return r;
}

/** pane groups in drawing order (the order of their first indicator in the list) */
export function paneOrder(list: Ind[]): number[] {
  const out: number[] = [];
  for (const x of list) if (x.pane && placement(x) === 'pane' && !out.includes(x.pane)) out.push(x.pane);
  return out;
}
/** move a pane group up (-1) or down (+1): the indicators of the two groups swap places in the list */
export function movePane(list: Ind[], group: number, dir: -1 | 1): Ind[] {
  const order = paneOrder(list), k = order.indexOf(group), j = k + dir;
  if (k < 0 || j < 0 || j >= order.length) return list;
  [order[k], order[j]] = [order[j] as number, order[k] as number];
  const rest = list.filter((x) => !(x.pane && placement(x) === 'pane'));
  return [...rest, ...order.flatMap((g) => list.filter((x) => x.pane === g && placement(x) === 'pane'))];
}

// ---------------------------------------------------------------- style helpers
export const outColor = (ind: Ind, d: IndicatorDef, key: string): string => {
  const o = d.outputs.find((x) => x.key === key);
  return (ind.colors && ind.colors[key]) || (d.outputs.length === 1 && ind.color) || (o ? o.color : '#2962ff');
};
export const outWidth = (ind: Ind, d: IndicatorDef, key: string): number => (ind.widths && ind.widths[key]) || (d.outputs.find((x) => x.key === key)?.width ?? 2);
export const outShown = (ind: Ind, d: IndicatorDef, key: string): boolean => (ind.off && key in ind.off ? !ind.off[key] : !d.outputs.find((x) => x.key === key)?.hidden);
export const levelsOf = (ind: Ind, d: IndicatorDef): number[] => (Array.isArray(ind.levels) ? ind.levels : d.levels || []);
export const paramsOf = (ind: Ind, d: IndicatorDef): Params => LIB.normalize(d, ind.params);
