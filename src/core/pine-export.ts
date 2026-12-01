// Turns the app's chart drawings into a TradingView Pine Script v6 indicator that redraws them at the same
// times and prices (xloc.bar_time, UTC). The drawings become script objects in TradingView: they show up on the
// chart but can't be dragged there — the user hides/removes them through the indicator.
import type { IoDrawing, IoPoint } from './drawings-io';

export interface PineOptions {
  symbol: string;
  /** retracement levels (the app's FIB setting) and extension levels (FIBX) */
  fibLevels: number[];
  fibExtLevels: number[];
  /** the app-wide "reverse fib" default (a drawing's own `reverse` wins) */
  fibReverse?: boolean;
  fibColor?: (level: number) => string;
  /** price decimals for labels */
  digits?: number;
  /** seconds per bar of the open timeframe (minimum width of position boxes) */
  barSec?: number;
  now?: Date;
  /** chart indicators: price-chart ones (SMA, EMA, BB…) are plotted by this script with ta.* calls (see pineIndicators) */
  indicators?: PineIndicator[];
}
export interface PineResult { code: string; counts: { lines: number; boxes: number; labels: number; polylines: number }; skipped: string[] }

const LIMIT = { lines: 500, boxes: 500, labels: 500, polylines: 100 };
const DEFAULT: Record<string, string> = { hline: '#f5a623', vline: '#9aa0ad', text: '#ffffff', callout: '#ffffff', arrowUp: '#26a69a', arrowDown: '#ef5350', brush: '#f5a623' };
const UP = '#26a69a', DOWN = '#ef5350', GREY = '#787b86';

/** '#rgb' | '#rrggbb' | '#rrggbbaa' | 'rgb(a)(…)' → Pine `color.new(#rrggbb, transp)` (transp 0 = opaque … 100 = invisible) */
export function pineColor(c: string | undefined, extraTransp = 0): string {
  let hex = '#2962ff', a = 1;
  const s = String(c || '').trim();
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^#([0-9a-f]{3})$/i))) hex = '#' + m[1].split('').map((x) => x + x).join('');
  else if ((m = s.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i))) { hex = '#' + m[1]; if (m[2]) a = parseInt(m[2], 16) / 255; }
  else if ((m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i))) {
    hex = '#' + [m[1], m[2], m[3]].map((v) => Math.max(0, Math.min(255, +v)).toString(16).padStart(2, '0')).join('');
    if (m[4] != null) a = Math.max(0, Math.min(1, +m[4]));
  }
  const transp = Math.max(0, Math.min(100, Math.round(100 - a * 100 + extraTransp)));
  return `color.new(${hex.toLowerCase()}, ${transp})`;
}
/** a Pine string literal */
export const pineString = (s: string): string => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n').replace(/\t/g, ' ') + '"';
const ms = (t: number): string => String(Math.round(t * 1000));
const num = (v: number, d?: number): string => (d != null ? v.toFixed(d) : String(+v.toPrecision(12)));
const pct = (k: number): string => (k * 100).toFixed(1).replace(/\.0$/, '') + '%';
const size = (px: number | undefined): string => (!px || px <= 12 ? 'size.small' : px <= 14 ? 'size.normal' : px <= 18 ? 'size.large' : 'size.huge');

/** script for a list of drawings whose point times are UTC seconds (time 0 = "any time") */
export function toPine(list: IoDrawing[], o: PineOptions): PineResult {
  const out: string[] = [], skipped: string[] = [];
  const n = { lines: 0, boxes: 0, labels: 0, polylines: 0 };
  const fc = o.fibColor || (() => '#b2b5be'), dg = o.digits, barSec = o.barSec || 60;
  const room = (k: keyof typeof n, need = 1) => n[k] + need <= LIMIT[k];
  const L = (x1: string, y1: number | string, x2: string, y2: number | string, color: string, opt: { extend?: 'none' | 'right' | 'both'; style?: 'solid' | 'dashed' | 'dotted'; width?: number; xloc?: 'bar_time' | 'bar_index' } = {}) => {
    if (!room('lines')) return false; n.lines++;
    const y = (v: number | string) => (typeof v === 'number' ? num(v) : v);
    out.push(`    line.new(${x1}, ${y(y1)}, ${x2}, ${y(y2)}, xloc=xloc.${opt.xloc || 'bar_time'}, extend=extend.${opt.extend || 'none'}, color=${color}, style=line.style_${opt.style || 'solid'}, width=${opt.width ?? 2})`);
    return true;
  };
  const B = (t1: number, p1: number, t2: number, p2: number, border: string, bg: string) => {
    if (!room('boxes')) return false; n.boxes++;
    out.push(`    box.new(${ms(Math.min(t1, t2))}, ${num(Math.max(p1, p2))}, ${ms(Math.max(t1, t2))}, ${num(Math.min(p1, p2))}, xloc=xloc.bar_time, border_color=${border}, border_width=1, bgcolor=${bg})`);
    return true;
  };
  const T = (x: string, y: number, text: string, opt: { style?: string; color?: string; textcolor?: string; size?: string; align?: string; bold?: boolean; xloc?: string } = {}) => {
    if (!room('labels')) return false; n.labels++;
    out.push(`    label.new(${x}, ${num(y)}, ${pineString(text)}, xloc=xloc.${opt.xloc || 'bar_time'}, style=label.style_${opt.style || 'none'}, color=${opt.color || 'color.new(#000000, 100)'}, textcolor=${opt.textcolor || 'color.new(#ffffff, 0)'}, size=${opt.size || 'size.normal'}, textalign=text.align_${opt.align || 'left'}${opt.bold ? ', text_formatting=text.format_bold' : ''})`);
    return true;
  };
  const fmtP = (p: number) => num(p, dg);
  const skip = (d: IoDrawing, why: string) => { skipped.push(`${d.type}: ${why}`); out.push(`    // skipped ${d.type}: ${why}`); };

  list.forEach((d, i) => {
    const P: IoPoint[] = d.pts, col = String(d.color || DEFAULT[d.type] || '#2962ff'), c = pineColor(col);
    out.push(`    // ${i + 1}. ${d.type}${d.label ? ' — ' + String(d.label).replace(/\s+/g, ' ').slice(0, 60) : ''}`);
    const timed = (k: number) => P[k] && P[k].time > 0;
    switch (d.type) {
      case 'trend': case 'ray': {
        if (!timed(0) || !timed(1)) return skip(d, 'needs two dated points');
        L(ms(P[0].time), P[0].price, ms(P[1].time), P[1].price, c, { extend: d.type === 'ray' ? 'right' : 'none' });
        if (d.label) T(ms((P[0].time + P[1].time) / 2), (P[0].price + P[1].price) / 2, String(d.label), { textcolor: c, style: 'label_down', color: 'color.new(#000000, 100)', align: 'center' });
        break;
      }
      case 'hline': {
        // "any time" → anchor on the last bar and extend both ways
        L('bar_index - 1', P[0].price, 'bar_index', P[0].price, c, { extend: 'both', xloc: 'bar_index' });
        T('bar_index', P[0].price, (d.label ? String(d.label) + ' · ' : '') + fmtP(P[0].price), { xloc: 'bar_index', textcolor: c, style: 'label_left', color: 'color.new(#000000, 100)' });
        break;
      }
      case 'vline': {
        if (!timed(0)) return skip(d, 'needs a dated point');
        L(ms(P[0].time), 'close', ms(P[0].time), 'close + syminfo.mintick', c, { extend: 'both', style: 'dashed', width: 1 });
        if (d.label) T(ms(P[0].time), P[0].price, String(d.label), { textcolor: c });
        break;
      }
      case 'channel': {
        if (!timed(0) || !timed(1)) return skip(d, 'needs two dated points');
        L(ms(P[0].time), P[0].price, ms(P[1].time), P[1].price, c);
        if (P[2] && P[1].time !== P[0].time) {
          const onLine = P[0].price + ((P[1].price - P[0].price) * (P[2].time - P[0].time)) / (P[1].time - P[0].time), off = P[2].price - onLine;
          L(ms(P[0].time), P[0].price + off, ms(P[1].time), P[1].price + off, c);
          L(ms(P[0].time), P[0].price + off / 2, ms(P[1].time), P[1].price + off / 2, pineColor(col, 40), { style: 'dashed', width: 1 });
        }
        if (d.label) T(ms(P[0].time), P[0].price, String(d.label), { textcolor: c });
        break;
      }
      case 'rect': {
        if (!timed(0) || !timed(1)) return skip(d, 'needs two dated points');
        B(P[0].time, P[0].price, P[1].time, P[1].price, c, pineColor(col, 85));
        if (d.label) T(ms(Math.min(P[0].time, P[1].time)), Math.max(P[0].price, P[1].price), String(d.label), { textcolor: c, style: 'label_lower_left' });
        break;
      }
      case 'fib': {
        if (!timed(0) || !timed(1)) return skip(d, 'needs two dated points');
        const rev = d.reverse != null ? !!d.reverse : !!o.fibReverse;
        const at = (k: number) => (rev ? P[0].price + (P[1].price - P[0].price) * k : P[1].price + (P[0].price - P[1].price) * k);
        const x = ms(Math.min(P[0].time, P[1].time));
        L(ms(P[0].time), P[0].price, ms(P[1].time), P[1].price, pineColor(GREY), { style: 'dashed', width: 1 });
        [...o.fibLevels].sort((a, b) => a - b).forEach((k) => {
          const lc = pineColor(fc(k));
          L(x, at(k), ms(Math.max(P[0].time, P[1].time)), at(k), lc, { extend: 'right', width: 1 });
          T(x, at(k), `${k} (${fmtP(at(k))})`, { textcolor: lc, style: 'label_lower_left', size: 'size.small' });
        });
        if (d.label) T(x, Math.max(P[0].price, P[1].price), String(d.label), { textcolor: c, style: 'label_down' });
        break;
      }
      case 'fibext': {
        if (!timed(0) || !timed(1) || !timed(2)) return skip(d, 'needs three dated points');
        const leg = P[1].price - P[0].price, base = P[2].price, at = (k: number) => base + leg * k, x = ms(Math.min(P[1].time, P[2].time));
        L(ms(P[0].time), P[0].price, ms(P[1].time), P[1].price, pineColor(GREY), { style: 'dashed', width: 1 });
        L(ms(P[1].time), P[1].price, ms(P[2].time), P[2].price, pineColor(GREY), { style: 'dashed', width: 1 });
        [...o.fibExtLevels].sort((a, b) => a - b).forEach((k) => {
          const lc = pineColor(fc(k)), big = k === 1.618 || k === 2.618;
          L(x, at(k), ms(P[2].time), at(k), lc, { extend: 'right', width: big ? 2 : 1, style: k === 0 ? 'dotted' : 'solid' });
          T(x, at(k), `${pct(k)} (${fmtP(at(k))})`, { textcolor: lc, style: 'label_lower_left', size: 'size.small', bold: big });
        });
        if (d.label) T(x, base, String(d.label), { textcolor: c, style: 'label_down' });
        break;
      }
      case 'long': case 'short': {
        if (!timed(0) || !timed(1)) return skip(d, 'needs two dated points');
        const e = P[0].price, sl = P[1].price, rr = +(d.rr as number) || 2, tp = e + (e - sl) * rr;
        const t1 = P[0].time, t2 = P[1].time - t1 < barSec * 5 ? t1 + barSec * 20 : P[1].time;
        B(t1, e, t2, tp, pineColor(UP, 50), pineColor(UP, 80));
        B(t1, e, t2, sl, pineColor(DOWN, 50), pineColor(DOWN, 80));
        L(ms(t1), e, ms(t2), e, 'color.new(#d1d4dc, 0)', { width: 2 });
        const mid = ms((t1 + t2) / 2), p = (v: number) => (((v - e) / e) * 100).toFixed(2) + '%';
        T(mid, tp, `Target ${fmtP(tp)} (${p(tp)}) · ${rr.toFixed(2)}R`, { textcolor: pineColor(UP), style: tp > e ? 'label_down' : 'label_up', align: 'center' });
        T(mid, sl, `Stop ${fmtP(sl)} (${p(sl)})`, { textcolor: pineColor(DOWN), style: sl < e ? 'label_up' : 'label_down', align: 'center' });
        T(ms(t1), e, `${d.type === 'long' ? 'Long' : 'Short'} ${fmtP(e)}${d.label ? ' · ' + String(d.label) : ''}`, { style: 'label_left', textcolor: 'color.new(#d1d4dc, 0)' });
        break;
      }
      case 'text': case 'callout': {
        if (!timed(0)) return skip(d, 'needs a dated point');
        const text = String(d.text || '').trim(); if (!text) return skip(d, 'empty text');
        const bg = d.bg !== false, bgOp = typeof d.bgOp === 'number' ? d.bgOp : 0.85;
        T(ms(P[0].time), P[0].price, text, {
          style: d.type === 'callout' ? 'label_down' : bg ? 'label_left' : 'none',
          color: bg || d.type === 'callout' ? pineColor('#1e222d', Math.round((1 - bgOp) * 100)) : 'color.new(#000000, 100)',
          textcolor: c, size: size(d.size as number), align: (d.align as string) || 'left', bold: !!d.bold,
        });
        break;
      }
      case 'arrowUp': case 'arrowDown': {
        if (!timed(0)) return skip(d, 'needs a dated point');
        T(ms(P[0].time), P[0].price, String(d.label || ''), { style: d.type === 'arrowUp' ? 'arrowup' : 'arrowdown', color: c, textcolor: c, size: 'size.normal' });
        break;
      }
      case 'brush': {
        const pts = P.filter((p) => p.time > 0);
        if (pts.length < 2) return skip(d, 'too few points');
        if (!room('polylines')) return skip(d, 'too many free-hand drawings');
        n.polylines++;
        const step = Math.max(1, Math.ceil(pts.length / 400));   // keep the script readable
        const sel = pts.filter((_, k) => k % step === 0 || k === pts.length - 1);
        out.push(`    polyline.new(array.from(${sel.map((p) => `chart.point.from_time(${ms(p.time)}, ${num(p.price)})`).join(', ')}), xloc=xloc.bar_time, line_color=${c}, line_width=2)`);
        break;
      }
      default: skip(d, 'not supported');
    }
  });

  const title = `Price Tracker drawings – ${o.symbol}`.slice(0, 80);
  const head = [
    '//@version=6',
    `// Generated by Price Tracker${o.now ? ' ' + o.now.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : ''} for ${o.symbol} — times are UTC (xloc.bar_time).`,
    '// Add to a chart of the same symbol. These are script drawings: hide or remove them through this indicator.',
    `indicator(${pineString(title)}, overlay=true, max_lines_count=500, max_boxes_count=500, max_labels_count=500${n.polylines ? ', max_polylines_count=100' : ''})`,
    '',
    '// draw once, on the last confirmed bar (the bar before the live one, or the last bar when the market is closed)',
    'if barstate.islastconfirmedhistory',
  ];
  if (!out.some((l) => !l.trimStart().startsWith('//'))) out.push('    int nothingToDraw = 0');
  const ov = o.indicators && o.indicators.length ? pineIndicators(o.indicators.filter((x) => PINE_IND[x.type] && PINE_IND[x.type]!.overlay)) : null;
  const tail = ov && ov.lines.length ? ['', '// indicators from the Price Tracker chart (same inputs; values can differ slightly in the first bars)', ...ov.lines] : [];
  return { code: head.concat(out, tail).join('\n') + '\n', counts: n, skipped };
}

// ---------------------------------------------------------------- indicators → Pine ta.* calls
/** an indicator instance of the chart (library id + inputs + output colours) */
export interface PineIndicator { type: string; params: Record<string, unknown>; colors?: Record<string, string>; name?: string }
const P = (p: Record<string, unknown>, k: string, d: number): number => { const v = Number(p[k]); return Number.isFinite(v) ? v : d; };
const SRC: Record<string, string> = { close: 'close', open: 'open', high: 'high', low: 'low', hl2: 'hl2', hlc3: 'hlc3', ohlc4: 'ohlc4', hlcc4: 'hlcc4' };
const src = (p: Record<string, unknown>, d = 'close'): string => SRC[String(p.source ?? d)] || d;
/** per indicator: drawn on the price chart?, and the Pine lines (v = unique variable prefix, c = colour of an output) */
const PINE_IND: Record<string, { overlay: boolean; title: string; lines: (p: Record<string, unknown>, v: string, c: (k: string, d: string) => string) => string[] }> = {
  sma: { overlay: true, title: 'SMA', lines: (p, v, c) => [`${v} = ta.sma(${src(p)}, ${P(p, 'period', 20)})`, `plot(${v}, "SMA ${P(p, 'period', 20)}", color=${c('v', '#f5a623')}, linewidth=2)`] },
  ema: { overlay: true, title: 'EMA', lines: (p, v, c) => [`${v} = ta.ema(${src(p)}, ${P(p, 'period', 50)})`, `plot(${v}, "EMA ${P(p, 'period', 50)}", color=${c('v', '#2962ff')}, linewidth=2)`] },
  wma: { overlay: true, title: 'WMA', lines: (p, v, c) => [`${v} = ta.wma(${src(p)}, ${P(p, 'period', 20)})`, `plot(${v}, "WMA ${P(p, 'period', 20)}", color=${c('v', '#e040fb')}, linewidth=2)`] },
  smma: { overlay: true, title: 'SMMA', lines: (p, v, c) => [`${v} = ta.rma(${src(p)}, ${P(p, 'period', 14)})`, `plot(${v}, "SMMA ${P(p, 'period', 14)}", color=${c('v', '#9ccc65')}, linewidth=2)`] },
  hma: { overlay: true, title: 'Hull MA', lines: (p, v, c) => [`${v} = ta.hma(${src(p)}, ${P(p, 'period', 21)})`, `plot(${v}, "HMA ${P(p, 'period', 21)}", color=${c('v', '#ff7043')}, linewidth=2)`] },
  vwma: { overlay: true, title: 'VWMA', lines: (p, v, c) => [`${v} = ta.vwma(${src(p)}, ${P(p, 'period', 20)})`, `plot(${v}, "VWMA ${P(p, 'period', 20)}", color=${c('v', '#29b6f6')}, linewidth=2)`] },
  alma: { overlay: true, title: 'ALMA', lines: (p, v, c) => [`${v} = ta.alma(${src(p)}, ${P(p, 'period', 9)}, ${P(p, 'offset', 0.85)}, ${P(p, 'sigma', 6)})`, `plot(${v}, "ALMA", color=${c('v', '#ec407a')}, linewidth=2)`] },
  lsma: { overlay: true, title: 'LSMA', lines: (p, v, c) => [`${v} = ta.linreg(${src(p)}, ${P(p, 'period', 25)}, 0)`, `plot(${v}, "LSMA ${P(p, 'period', 25)}", color=${c('v', '#5c6bc0')}, linewidth=2)`] },
  bb: { overlay: true, title: 'Bollinger Bands', lines: (p, v, c) => [`[${v}m, ${v}u, ${v}l] = ta.bb(${src(p)}, ${P(p, 'period', 20)}, ${P(p, 'mult', 2)})`,
    `plot(${v}u, "BB upper", color=${c('up', '#7e57c2')})`, `plot(${v}m, "BB basis", color=${c('mid', '#ff9800')})`, `plot(${v}l, "BB lower", color=${c('lo', '#7e57c2')})`] },
  keltner: { overlay: true, title: 'Keltner Channel', lines: (p, v, c) => [`${v}m = ta.ema(close, ${P(p, 'period', 20)})`, `${v}a = ta.atr(${P(p, 'atr', 10)})`,
    `plot(${v}m + ${P(p, 'mult', 2)} * ${v}a, "KC upper", color=${c('up', '#00bcd4')})`, `plot(${v}m, "KC basis", color=${c('mid', '#00bcd4')})`, `plot(${v}m - ${P(p, 'mult', 2)} * ${v}a, "KC lower", color=${c('lo', '#00bcd4')})`] },
  donchian: { overlay: true, title: 'Donchian Channel', lines: (p, v, c) => [`${v}u = ta.highest(high, ${P(p, 'period', 20)})`, `${v}l = ta.lowest(low, ${P(p, 'period', 20)})`,
    `plot(${v}u, "DC upper", color=${c('up', '#26a69a')})`, `plot((${v}u + ${v}l) / 2, "DC basis", color=${c('mid', '#9e9e9e')})`, `plot(${v}l, "DC lower", color=${c('lo', '#ef5350')})`] },
  psar: { overlay: true, title: 'Parabolic SAR', lines: (p, v, c) => [`${v} = ta.sar(${P(p, 'start', 0.02)}, ${P(p, 'inc', 0.02)}, ${P(p, 'max', 0.2)})`, `plot(${v}, "SAR", style=plot.style_cross, color=${c('v', '#2196f3')})`] },
  supertrend: { overlay: true, title: 'SuperTrend', lines: (p, v, c) => [`[${v}, ${v}d] = ta.supertrend(${P(p, 'mult', 3)}, ${P(p, 'period', 10)})`,
    `plot(${v}d < 0 ? ${v} : na, "Up", color=${c('up', '#26a69a')}, style=plot.style_linebr)`, `plot(${v}d > 0 ? ${v} : na, "Down", color=${c('dn', '#ef5350')}, style=plot.style_linebr)`] },
  rsi: { overlay: false, title: 'RSI', lines: (p, v, c) => [`${v} = ta.rsi(${src(p)}, ${P(p, 'period', 14)})`, `plot(${v}, "RSI", color=${c('v', '#ab47bc')})`, 'hline(70, "70", color=color.gray)', 'hline(30, "30", color=color.gray)'] },
  macd: { overlay: false, title: 'MACD', lines: (p, v, c) => [`[${v}, ${v}s, ${v}h] = ta.macd(${src(p)}, ${P(p, 'fast', 12)}, ${P(p, 'slow', 26)}, ${P(p, 'signal', 9)})`,
    `plot(${v}h, "Histogram", style=plot.style_columns, color=${v}h >= 0 ? color.new(#26a69a, 0) : color.new(#ef5350, 0))`, `plot(${v}, "MACD", color=${c('macd', '#2962ff')})`, `plot(${v}s, "Signal", color=${c('sig', '#ff6d00')})`, 'hline(0, "0", color=color.gray)'] },
  stoch: { overlay: false, title: 'Stochastic', lines: (p, v, c) => [`${v}k = ta.sma(ta.stoch(close, high, low, ${P(p, 'k', 14)}), ${P(p, 'smooth', 3)})`, `${v}d = ta.sma(${v}k, ${P(p, 'd', 3)})`,
    `plot(${v}k, "%K", color=${c('k', '#2962ff')})`, `plot(${v}d, "%D", color=${c('d', '#ff6d00')})`, 'hline(80, "80", color=color.gray)', 'hline(20, "20", color=color.gray)'] },
  atr: { overlay: false, title: 'ATR', lines: (p, v, c) => [`plot(ta.atr(${P(p, 'period', 14)}), "ATR", color=${c('v', '#ef5350')})`] },
  cci: { overlay: false, title: 'CCI', lines: (p, v, c) => [`plot(ta.cci(${src(p, 'hlc3')}, ${P(p, 'period', 20)}), "CCI", color=${c('v', '#26a69a')})`, 'hline(100, "100", color=color.gray)', 'hline(-100, "-100", color=color.gray)'] },
  willr: { overlay: false, title: 'Williams %R', lines: (p, v, c) => [`plot(ta.wpr(${P(p, 'period', 14)}), "%R", color=${c('v', '#7e57c2')})`, 'hline(-20, "-20", color=color.gray)', 'hline(-80, "-80", color=color.gray)'] },
  mfi: { overlay: false, title: 'MFI', lines: (p, v, c) => [`plot(ta.mfi(hlc3, ${P(p, 'period', 14)}), "MFI", color=${c('v', '#7e57c2')})`, 'hline(80, "80", color=color.gray)', 'hline(20, "20", color=color.gray)'] },
  roc: { overlay: false, title: 'ROC', lines: (p, v, c) => [`plot(ta.roc(${src(p)}, ${P(p, 'period', 9)}), "ROC", color=${c('v', '#26a69a')})`, 'hline(0, "0", color=color.gray)'] },
  mom: { overlay: false, title: 'Momentum', lines: (p, v, c) => [`plot(ta.mom(${src(p)}, ${P(p, 'period', 10)}), "Momentum", color=${c('v', '#42a5f5')})`, 'hline(0, "0", color=color.gray)'] },
  cmo: { overlay: false, title: 'CMO', lines: (p, v, c) => [`plot(ta.cmo(${src(p)}, ${P(p, 'period', 9)}), "CMO", color=${c('v', '#ef6c00')})`, 'hline(0, "0", color=color.gray)'] },
  obv: { overlay: false, title: 'OBV', lines: (_p, _v, c) => [`plot(ta.obv, "OBV", color=${c('v', '#2962ff')})`] },
  adx: { overlay: false, title: 'ADX / DMI', lines: (p, v, c) => [`[${v}p, ${v}m, ${v}a] = ta.dmi(${P(p, 'period', 14)}, ${P(p, 'adx', 14)})`,
    `plot(${v}a, "ADX", color=${c('adx', '#ff9800')})`, `plot(${v}p, "+DI", color=${c('pdi', '#26a69a')})`, `plot(${v}m, "-DI", color=${c('mdi', '#ef5350')})`] },
};
export const PINE_SUPPORTED = Object.keys(PINE_IND);
/** Pine lines for a list of indicators (unsupported ones are listed in `skipped`) */
export function pineIndicators(list: PineIndicator[]): { lines: string[]; skipped: string[] } {
  const lines: string[] = [], skipped: string[] = [];
  list.forEach((x, k) => {
    const d = PINE_IND[x.type]; if (!d) { skipped.push(x.name || x.type); return; }
    const c = (key: string, def: string) => pineColor((x.colors && x.colors[key]) || def);
    lines.push(`// ${x.name || d.title}`, ...d.lines(x.params || {}, `i${k + 1}`, c));
  });
  return { lines, skipped };
}
/** one Pine script per pane indicator (RSI, MACD…: TradingView shows each in its own pane) */
export function pinePaneScripts(list: PineIndicator[], symbol: string): { title: string; code: string }[] {
  return list.filter((x) => PINE_IND[x.type] && !PINE_IND[x.type]!.overlay).map((x) => {
    const title = `${x.name || PINE_IND[x.type]!.title} – ${symbol}`.slice(0, 80);
    return { title, code: ['//@version=6', `// Generated by Price Tracker for ${symbol} (same inputs as the app)`, `indicator(${pineString(title)}, overlay=false)`, ...pineIndicators([x]).lines].join('\n') + '\n' };
  });
}
