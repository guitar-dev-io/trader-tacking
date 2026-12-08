// Candle countdown on the right price scale: a small label right under the last-price label with the time left until
// the running bar closes (like TradingView), or "ตลาดปิด" when the market is closed. A lightweight-charts series
// primitive (price-axis view): one shared 1-second timer asks each attached label to redraw — the series data is never
// re-sent. The math lives in src/core/bar-close.ts. Switched on/off in the chart settings (S.chartCfg.countdown).
import type { ISeriesApi, ISeriesPrimitive, ISeriesPrimitiveAxisView, SeriesAttachedParameter, SeriesType, Time } from 'lightweight-charts';
import { barCountdown, type Countdown } from '../core/bar-close';
import { S, TC, mt5Like } from '../state';
import { def } from '../pt';

/** what a chart tells its label: the last bar's open time (UTC seconds), the timeframe, the symbol */
export interface CountdownSource {
  /** open time of the last bar in UTC seconds, null when there is no data */
  barOpen(): number | null;
  /** timeframe in seconds (MN = MN_SEC) */
  tfSec(): number;
  symbol(): string;
  /** MT5 account the chart reads ('' / undefined = primary) */
  account?(): string | undefined;
}

// ------------------------------------------------------------ broker server-time offset (EA hello → status push)
const offsets = { primary: null as number | null, byAcc: new Map<string, number>() };
type StatusLike = { mt5?: { offset?: number | null }; accounts?: { id: string; offset?: number | null }[] };
function onStatus(st: StatusLike | null | undefined): void {
  if (!st) return;
  const o = st.mt5 && st.mt5.offset;
  if (typeof o === 'number' && isFinite(o)) offsets.primary = o;
  if (Array.isArray(st.accounts)) for (const a of st.accounts) if (a && typeof a.offset === 'number' && isFinite(a.offset)) offsets.byAcc.set(a.id, a.offset);
}
try { if (typeof vcg !== 'undefined' && vcg.onStatus) vcg.onStatus((st: unknown) => onStatus(st as StatusLike)); } catch (_) { /* no bridge (tests) */ }
/** server time − UTC of the account (seconds), as the EA reports it; null = unknown (then derived from the bars) */
export function serverOffset(acc?: string): number | null {
  if (!mt5Like()) return null;
  if (acc && offsets.byAcc.has(acc)) return offsets.byAcc.get(acc) as number;
  return offsets.primary;
}

/** time of the symbol's last tick (UTC seconds) or null */
function lastTick(sym: string): number | null {
  const q = S.quotes[sym] as { time?: string | number } | undefined;
  if (!q || q.time == null) return null;
  const t = typeof q.time === 'number' ? (q.time > 1e12 ? q.time / 1000 : q.time) : Date.parse(q.time) / 1000;
  return isFinite(t) ? t : null;
}

/** the countdown of a source now (null = no data) */
export function countdownOf(src: CountdownSource, now = Date.now() / 1000): Countdown | null {
  const open = src.barOpen(); if (open == null || !isFinite(open)) return null;
  return barCountdown({ tf: src.tfSec(), barOpen: open, now, offset: serverOffset(src.account?.()), lastTick: lastTick(src.symbol()) });
}

export const countdownOn = (): boolean => !(S.chartCfg && S.chartCfg.countdown === false);

// ------------------------------------------------------------ the price-axis label
/** readable text color on a label background */
function ink(bg: string): string {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(bg || '');
  if (!m) return '#ffffff';
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#131722' : '#ffffff';
}
const live = new Set<CandleCountdown>();
let timer: ReturnType<typeof setInterval> | null = null;
function tickAll(): void { for (const c of live) c.tick(); }

class AxisView implements ISeriesPrimitiveAxisView {
  constructor(private o: CandleCountdown) {}
  coordinate(): number { return this.o.y; }
  text(): string { return this.o.text; }
  textColor(): string { return this.o.closed ? TC().fg : ink(this.o.color); }
  backColor(): string { return this.o.closed ? TC().border : this.o.color; }
  visible(): boolean { return this.o.shown; }
  tickVisible(): boolean { return false; }
}

export class CandleCountdown implements ISeriesPrimitive<Time> {
  /** last text drawn (tests / devtools read it) */
  text = '';
  closed = false; shown = false; y = 0; color = '#2962ff';
  private series: ISeriesApi<SeriesType, Time> | null = null;
  private request: (() => void) | null = null;
  private readonly views: AxisView[];
  /** `fontSize` of the chart (to sit one label height under the last-price label) */
  constructor(private src: CountdownSource, readonly fontSize = 11, private enabled: () => boolean = countdownOn) { this.views = [new AxisView(this)]; }
  attached(p: SeriesAttachedParameter<Time>): void {
    this.series = p.series as ISeriesApi<SeriesType, Time>; this.request = p.requestUpdate;
    live.add(this); if (!timer) timer = setInterval(tickAll, 1000);
    this.tick();
  }
  detached(): void {
    this.series = null; this.request = null; live.delete(this);
    if (!live.size && timer) { clearInterval(timer); timer = null; }
  }
  /** recompute the text and ask the chart to redraw the label (no series update) */
  tick(): void { const before = this.text + this.shown; this.compute(); if (this.text + this.shown !== before || this.shown) this.request?.(); }
  private compute(): void {
    const s = this.series;
    if (!s || !this.enabled()) { this.shown = false; return; }
    const c = countdownOf(this.src);
    if (!c) { this.shown = false; this.text = ''; return; }
    this.text = c.text; this.closed = c.closed;
    const lv = s.lastValueData(true);
    if (lv.noData) { this.shown = false; return; }
    const y = s.priceToCoordinate(lv.price);
    if (y == null) { this.shown = false; return; }
    if (lv.color) this.color = lv.color[0] === '#' ? lv.color.slice(0, 7) : lv.color;
    // a price-axis label is fontSize + 2 × (2.5 × fontSize / 12) tall: sit right under the last-price label
    this.y = y + Math.round(this.fontSize * 17 / 12) + 1;
    this.shown = true;
  }
  updateAllViews(): void { this.compute(); }
  priceAxisViews(): readonly ISeriesPrimitiveAxisView[] { return this.views; }
}

// tests / devtools: the text of every label on screen (main chart + dashboard widgets)
def({ countdowns: [() => [...live].map((c) => ({ text: c.text, shown: c.shown, closed: c.closed, size: c.fontSize }))] });
