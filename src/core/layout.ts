// Screen layout of the chart window (pure, no DOM): the right panel mode, focus mode, the panel width bounds,
// the "fit to screen" range and the Alt/Option+R shortcut test. Used by src/app/layout.ts and src/chart/fit.ts.
/** default = docked panel · auto = chart full width, panel slides in at the right edge · wide = a wide docked panel */
export type PanelMode = 'default' | 'auto' | 'wide';
export interface LayoutState { panel: PanelMode; focus: boolean }
export const DEFAULT_LAYOUT: Readonly<LayoutState> = Object.freeze({ panel: 'default', focus: false });
export const WIDE_W = 520, DEFAULT_SIDE_W = 330, MIN_SIDE_W = 260, MAX_SIDE_W = 640;
const MODES: PanelMode[] = ['default', 'auto', 'wide'];
/** a stored layout → a valid one (anything unknown → the default) */
export function normLayout(v: unknown): LayoutState {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { panel: MODES.includes(o.panel as PanelMode) ? (o.panel as PanelMode) : DEFAULT_LAYOUT.panel, focus: o.focus === true };
}
/** a stored panel width → px within the bounds (not a number → the default width) */
export function clampSideW(w: unknown): number {
  const n = typeof w === 'number' ? w : typeof w === 'string' && w.trim() !== '' ? Number(w) : NaN;
  if (!Number.isFinite(n)) return DEFAULT_SIDE_W;
  return Math.max(MIN_SIDE_W, Math.min(MAX_SIDE_W, n));
}
/**
 * Logical range that shows the latest bars at a comfortable spacing ("fit to screen"): about `spacing` px per bar,
 * at least `minBars` bars (or all of them when there are fewer), with `right` empty bars after the last one.
 * null when there is nothing to fit.
 */
export function fitRange(n: number, widthPx: number, o: { spacing?: number; minBars?: number; right?: number } = {}): { from: number; to: number } | null {
  const spacing = o.spacing ?? 8, minBars = o.minBars ?? 20, right = o.right ?? 5;
  if (!(n > 0) || !(widthPx > 0)) return null;
  const bars = Math.min(n, Math.max(minBars, Math.floor(widthPx / spacing) - right));
  return { from: n - bars, to: n - 1 + right };
}
/** Alt/Option+R (no ⌘/Ctrl). On macOS Option+R types "®", so the physical key (code) is checked first. */
export function isFitKey(e: { altKey: boolean; metaKey?: boolean; ctrlKey?: boolean; code?: string; key?: string }): boolean {
  if (!e.altKey || e.metaKey || e.ctrlKey) return false;
  return e.code === 'KeyR' || e.key === 'r' || e.key === 'R' || e.key === '®';
}
