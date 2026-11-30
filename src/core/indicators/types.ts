// Types of the indicator library (src/core/indicators). Pure: no DOM, no chart — used by the renderer, the
// unit tests and (through the renderer) the Claude/MCP tools.

/** A bar. `time` = chart time in seconds (UTC + the display offset `ctx.tzOffset`). `volume` = tick volume on MT5. */
export interface Bar { time: number; open: number; high: number; low: number; close: number; volume?: number }

/** One value per bar, aligned to the input bars; null = no value (warm-up, gap). */
export type Series = (number | null)[];

export type Category = 'ma' | 'trend' | 'momentum' | 'volatility' | 'volume' | 'levels' | 'stats' | 'patterns';
export type ParamValue = number | string | boolean;
export type Params = Record<string, ParamValue>;

export interface InputDef {
  key: string;
  /** label shown in the settings dialog (Thai or the usual English term) */
  label: string;
  type: 'int' | 'float' | 'select' | 'bool' | 'source' | 'time' | 'symbol';
  default: ParamValue;
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: string }[];
}

/**
 * line / histogram / dots (points only) / step (stair line) / area (line with fill to 0) /
 * candles (four series key_o, key_h, key_l, key_c) / value (legend only, not drawn).
 */
export type OutputKind = 'line' | 'histogram' | 'dots' | 'step' | 'candles' | 'value';
export interface OutputDef {
  key: string;
  label: string;
  kind: OutputKind;
  color: string;
  /** second colour: histogram below zero / candles down */
  color2?: string;
  width?: number;
  style?: 'solid' | 'dashed' | 'dotted';
  /** hidden until the user turns it on */
  hidden?: boolean;
  /** shift when drawing, in bars: + = into the future (Ichimoku cloud), - = back (Chikou). Values stay causal. */
  offset?: number | ((p: Params) => number);
  /** keep gaps (null) as breaks in the line instead of joining the points around them */
  gaps?: boolean;
}

export interface Marker { index: number; text: string; position: 'above' | 'below'; color: string; title?: string }
/** volume-at-price rows for the visible range (Volume Profile) */
export interface Profile { from: number; to: number; rows: { lo: number; hi: number; vol: number; up: number }[]; poc: number; vah: number; val: number }

export interface CalcResult {
  values: Record<string, Series>;
  /** optional colour per bar for an output (histogram / dots) */
  colors?: Record<string, (string | null)[]>;
  markers?: Marker[];
  profile?: Profile;
}

export interface CalcContext {
  /** seconds per bar of the timeframe (pivots, sessions, volatility scaling) */
  tfSec?: number;
  /** bar.time - tzOffset = UTC seconds (the chart shifts times to the display time zone) */
  tzOffset?: number;
  /** bars of another symbol for correlation (any times: matched by time) */
  secondary?: Bar[] | null;
  /** visible bar range [from, to] (indices) for visible-range tools */
  range?: [number, number] | null;
}

export interface IndicatorDef {
  id: string;
  name: string;
  nameTh: string;
  /** extra search words (aliases, abbreviations) */
  tags?: string[];
  category: Category;
  placement: 'overlay' | 'pane';
  /** one plain Thai sentence: what it shows (not advice) */
  desc: string;
  inputs: InputDef[];
  outputs: OutputDef[];
  /** horizontal levels in the pane (e.g. 70 / 30) */
  levels?: number[];
  /** value format in the pane: decimals, or 'price' (symbol digits), 'volume' (compact) */
  format?: number | 'price' | 'volume';
  /** uses bar volume (tick volume on MT5) */
  volume?: boolean;
  /** needs a second symbol (correlation) */
  secondary?: boolean;
  /**
   * Earlier values can change when a new bar arrives (ZigZag, Fractals, visible-range tools). Everything else is
   * causal: the value at bar i uses bars 0..i only, so appending a bar never changes earlier values.
   */
  repaints?: boolean;
  calc: (bars: Bar[], p: Params, ctx: CalcContext) => CalcResult;
}

export const CATEGORIES: { id: Category; name: string; nameTh: string }[] = [
  { id: 'ma', name: 'Moving averages', nameTh: 'เส้นค่าเฉลี่ย' },
  { id: 'trend', name: 'Trend', nameTh: 'แนวโน้ม' },
  { id: 'momentum', name: 'Momentum / oscillators', nameTh: 'โมเมนตัม / ออสซิลเลเตอร์' },
  { id: 'volatility', name: 'Volatility', nameTh: 'ความผันผวน' },
  { id: 'volume', name: 'Volume', nameTh: 'วอลุ่ม' },
  { id: 'levels', name: 'Price / levels', nameTh: 'ราคา / ระดับ' },
  { id: 'stats', name: 'Statistics', nameTh: 'สถิติ' },
  { id: 'patterns', name: 'Candlestick patterns', nameTh: 'รูปแบบแท่งเทียน' },
];
