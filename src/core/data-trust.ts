// Data trust: how far the prices on screen can be trusted right now — pure logic, no DOM (renderer: src/app/data-trust.ts).
//  • spread: live spread vs the median of recent spreads (warning when it is N× wider)
//  • tick age / latency: time since the last tick; stale after X seconds
//  • market state: open / closed / weekend / holiday — from the EA's session info when it sends one, otherwise
//    inferred from the absence of ticks + the weekday (UTC) and the instrument (crypto trades 24/7)
//  • data source label (MT5 account nickname / Binance demo / VCG on mobile)
//  • gaps in the candles: missing bars that are NOT explained by a market closure
//  • one Thai note for analysis / alerts when the data is stale or the market is closed
// All times are milliseconds (now, ticks) or chart seconds (candles, with the chart's timezone offset).

export type MarketState = 'open' | 'closed' | 'weekend' | 'holiday' | 'unknown';
export const STATE_TH: Record<MarketState, string> = { open: 'ตลาดเปิด', closed: 'ตลาดปิด', weekend: 'ปิดเสาร์–อาทิตย์', holiday: 'วันหยุดตลาด', unknown: 'ไม่ทราบสถานะตลาด' };

export interface TrustOptions {
  /** no tick for this long → stale (seconds) */
  staleSec: number;
  /** a weekday without ticks for this long → treat the market as closed (daily break / holiday without a list) */
  closedAfterSec: number;
  /** spread above mult × median → "wide" */
  spreadMult: number;
  /** spread samples needed before the median counts */
  minSamples: number;
  /** market holidays, 'MM-DD' (every year) or 'YYYY-MM-DD' */
  holidays: string[];
}
export const DEFAULT_TRUST: TrustOptions = { staleSec: 30, closedAfterSec: 15 * 60, spreadMult: 3, minSamples: 20, holidays: ['12-25', '01-01'] };

// ------------------------------------------------------------------ spread
export function median(a: readonly number[]): number | null {
  const v = a.filter((x) => isFinite(x)).slice().sort((x, y) => x - y), n = v.length;
  if (!n) return null;
  return n % 2 ? (v[(n - 1) / 2] as number) : ((v[n / 2 - 1] as number) + (v[n / 2] as number)) / 2;
}
/** add a spread sample to a ring buffer (in place), returns the buffer */
export function pushSample(buf: number[], v: number, max = 300): number[] {
  if (isFinite(v) && v >= 0) { buf.push(v); if (buf.length > max) buf.splice(0, buf.length - max); }
  return buf;
}
export interface SpreadStatus { spread: number | null; median: number | null; ratio: number | null; wide: boolean; n: number }
export function spreadStatus(spread: number | null | undefined, samples: readonly number[], o: Pick<TrustOptions, 'spreadMult' | 'minSamples'> = DEFAULT_TRUST): SpreadStatus {
  const n = samples.length, med = n >= o.minSamples ? median(samples) : null, sp = spread == null || !isFinite(spread) ? null : spread;
  const ratio = sp != null && med != null && med > 0 ? sp / med : null;
  return { spread: sp, median: med, ratio, wide: ratio != null && ratio >= o.spreadMult, n };
}

// ------------------------------------------------------------------ market schedule
const CRYPTO = /^(BTC|ETH|SOL|XRP|BNB|DOGE|ADA|LTC|DOT|AVAX|LINK|TRX|MATIC|SHIB|TON|USDT)/;
export const isCrypto = (symbol: string): boolean => CRYPTO.test(String(symbol || '').toUpperCase().replace(/[^A-Z0-9]/g, ''));
const pad = (n: number) => String(n).padStart(2, '0');
export function isHoliday(ms: number, holidays: readonly string[]): boolean {
  const d = new Date(ms), md = `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, ymd = `${d.getUTCFullYear()}-${md}`;
  return holidays.includes(md) || holidays.includes(ymd);
}
/** FX / metals / CFDs: closed from Friday 21:00 UTC to Sunday 21:00 UTC (generous across DST and brokers) */
export function inWeekendClose(ms: number): boolean {
  const d = new Date(ms), wd = d.getUTCDay(), h = d.getUTCHours() + d.getUTCMinutes() / 60;
  return wd === 6 || (wd === 5 && h >= 21) || (wd === 0 && h < 21);
}
/** the daily roll-over break of many CFDs (≈ 21:00–22:00 UTC): bars may be missing, not a data gap */
export function inDailyBreak(ms: number): boolean {
  const d = new Date(ms), h = d.getUTCHours() + d.getUTCMinutes() / 60;
  return h >= 20.9 && h < 22.1;
}
/** is the market expected to trade at this instant (by schedule only) */
export function scheduledOpen(symbol: string, ms: number, holidays: readonly string[] = DEFAULT_TRUST.holidays): boolean {
  if (isCrypto(symbol)) return true;
  return !inWeekendClose(ms) && !isHoliday(ms, holidays);
}

/** what the EA may send about the symbol's session (optional; older EAs send nothing) */
export interface SessionInfo { open?: boolean | null; holiday?: boolean | null; state?: string | null }
export interface MarketInput { symbol: string; now: number; lastTick: number | null; session?: SessionInfo | null }
export interface MarketResult { state: MarketState; from: 'ea' | 'inferred'; why: string }
export function marketState(i: MarketInput, o: TrustOptions = DEFAULT_TRUST): MarketResult {
  const s = i.session, wkend = inWeekendClose(i.now), hol = isHoliday(i.now, o.holidays), crypto = isCrypto(i.symbol);
  if (s && (s.open != null || s.holiday != null || s.state)) {
    const st = String(s.state || '').toLowerCase();
    if (s.holiday || st === 'holiday') return { state: 'holiday', from: 'ea', why: 'MT5 แจ้งว่าเป็นวันหยุด' };
    if (s.open === true || st === 'open') return { state: 'open', from: 'ea', why: 'MT5 แจ้งว่าอยู่ในช่วงเวลาซื้อขาย' };
    if (s.open === false || st === 'closed' || st === 'weekend') return { state: wkend || st === 'weekend' ? 'weekend' : 'closed', from: 'ea', why: 'MT5 แจ้งว่านอกช่วงเวลาซื้อขาย' };
  }
  const age = i.lastTick == null ? Infinity : (i.now - i.lastTick) / 1000;
  const fresh = age <= o.staleSec;
  if (crypto) return fresh ? { state: 'open', from: 'inferred', why: 'คริปโตซื้อขาย 24/7 และมีราคาเข้า' }
    : { state: 'unknown', from: 'inferred', why: i.lastTick == null ? 'ยังไม่ได้รับราคา' : 'คริปโตควรมีราคาตลอด แต่ไม่มีราคาใหม่' };
  if (fresh) return { state: 'open', from: 'inferred', why: 'มีราคาใหม่เข้ามา' };
  if (wkend) return { state: 'weekend', from: 'inferred', why: 'ไม่มีราคาใหม่ และอยู่ในช่วงปิดเสาร์–อาทิตย์ (ศุกร์ 21:00 – อาทิตย์ 21:00 UTC)' };
  if (hol) return { state: 'holiday', from: 'inferred', why: 'ไม่มีราคาใหม่ และตรงกับวันหยุดตลาด' };
  if (age >= o.closedAfterSec) return { state: 'closed', from: 'inferred', why: i.lastTick == null ? 'ยังไม่ได้รับราคาเลย' : `ไม่มีราคาใหม่ ${fmtAge(age)} ในวันทำการ (อาจเป็นช่วงพักตลาด/วันหยุด)` };
  return { state: 'open', from: 'inferred', why: 'วันทำการ แต่ราคาเงียบ' };
}

// ------------------------------------------------------------------ source + overall trust
export interface SourceInput { source: string; nickname?: string | null; broker?: string | null; login?: string | number | null; mobile?: boolean }
export function sourceLabel(s: SourceInput): string {
  if (s.source === 'demo') return 'Binance (เดโม)';
  if (s.source === 'ref') return 'ราคาอ้างอิง Binance (ไม่ใช่ราคา MT5)';
  if (s.source === 'vcg') return s.mobile === false ? 'VCG' : 'VCG (มือถือ)';
  if (s.source === 'mt5') {
    const name = (s.nickname || '').trim() || (s.broker ? s.broker + (s.login ? ' #' + s.login : '') : '');
    return name ? 'MT5 · ' + name : 'MT5';
  }
  return s.source || '—';
}
export function fmtAge(sec: number): string {
  if (!isFinite(sec)) return '—';
  if (sec < 60) return Math.max(0, Math.round(sec)) + ' วิ';
  if (sec < 3600) return Math.round(sec / 60) + ' นาที';
  if (sec < 86400) return (sec / 3600).toFixed(sec < 36000 ? 1 : 0) + ' ชม.';
  return Math.round(sec / 86400) + ' วัน';
}

export interface TrustInput extends MarketInput { spread?: number | null; spreads?: readonly number[]; quoteTime?: number | null; src: SourceInput; replay?: boolean }
export interface Trust {
  symbol: string; state: MarketState; stateFrom: 'ea' | 'inferred'; stateWhy: string;
  ageSec: number | null; stale: boolean; latencyMs: number | null; spread: SpreadStatus; source: string;
  /** prices are live: market open and ticks fresh */
  live: boolean; level: 'ok' | 'warn' | 'bad'; warnings: string[];
}
export function assess(i: TrustInput, o: TrustOptions = DEFAULT_TRUST): Trust {
  const m = marketState(i, o), ageSec = i.lastTick == null ? null : Math.max(0, (i.now - i.lastTick) / 1000);
  const stale = ageSec == null || ageSec > o.staleSec;
  // feed latency: receive time − the tick's own time, only when plausible (clocks of the two machines differ)
  const lat = i.quoteTime != null && i.lastTick != null ? i.lastTick - i.quoteTime : null;
  const latencyMs = lat != null && lat >= 0 && lat < 120000 ? lat : null;
  const sp = spreadStatus(i.spread, i.spreads || [], o);
  const warnings: string[] = [];
  if (m.state !== 'open') warnings.push(`${STATE_TH[m.state]} — ${m.why}`);
  else if (stale) warnings.push(ageSec == null ? 'ยังไม่ได้รับราคา' : `ไม่มีราคาใหม่ ${fmtAge(ageSec)} (เกิน ${o.staleSec} วิ ถือว่าไม่สด)`);
  if (sp.wide && sp.ratio != null) warnings.push(`สเปรดกว้างผิดปกติ ${sp.ratio.toFixed(1)}× ของค่ากลางล่าสุด`);
  if (i.replay) warnings.push('โหมด Bar Replay — ไม่ใช่ราคาสด');
  const live = m.state === 'open' && !stale && !i.replay;
  return { symbol: i.symbol, state: m.state, stateFrom: m.from, stateWhy: m.why, ageSec, stale, latencyMs, spread: sp, source: sourceLabel(i.src),
    live, level: !live ? 'bad' : sp.wide ? 'warn' : 'ok', warnings };
}
/** the sentence analysis / alerts add when prices are not live (null when they are) */
export function trustNote(t: Pick<Trust, 'live' | 'state' | 'ageSec' | 'stale'> | null | undefined): string | null {
  if (!t || t.live) return null;
  const age = t.ageSec == null ? '' : ` (ราคาล่าสุดเมื่อ ${fmtAge(t.ageSec)}ก่อน)`;
  if (t.state === 'weekend' || t.state === 'holiday' || t.state === 'closed') return `${STATE_TH[t.state]}${age} — ผลวิเคราะห์/สถานะโซนอิงราคาปิดล่าสุด ไม่ใช่ราคาสด`;
  if (t.state === 'unknown' && t.ageSec == null) return 'ยังไม่ได้รับราคาสด — ผลวิเคราะห์อิงข้อมูลแท่งเทียนที่โหลดมาเท่านั้น';
  return `ข้อมูลไม่สด${age} — ผลวิเคราะห์/สถานะโซนอาจไม่ตรงกับราคาจริงตอนนี้`;
}

// ------------------------------------------------------------------ gaps in the candles
export interface Gap { from: number; to: number; missing: number }
/** missing bars between consecutive candles that the market schedule says should exist (weekend / holidays /
 *  the daily break are not gaps). `times` are chart seconds; `offset` = chart timezone shift (UTC = time − offset). */
export function findGaps(times: readonly number[], sec: number, symbol: string, opt: { offset?: number; minMissing?: number; holidays?: readonly string[] } = {}): Gap[] {
  const off = opt.offset ?? 0, minMissing = opt.minMissing ?? 1, hol = opt.holidays ?? DEFAULT_TRUST.holidays, out: Gap[] = [];
  if (sec >= 604800) return out;                     // weekly bars: nothing reliable to say
  const crypto = isCrypto(symbol);
  const expected = (t: number): boolean => {         // should a bar opening at chart time t exist?
    const ms = (t - off) * 1000;
    if (crypto) return true;
    if (sec >= 86400) { const d = new Date(ms + 12 * 3600e3).getUTCDay(); return d !== 0 && d !== 6 && !isHoliday(ms + 12 * 3600e3, hol); }
    // a bar is expected when the market trades for its whole length (skip bars touching a closure / the daily break)
    for (const k of [0, 0.5, 1]) { const x = ms + k * sec * 1000 - (k === 1 ? 1000 : 0); if (!scheduledOpen(symbol, x, hol) || inDailyBreak(x)) return false; }
    return true;
  };
  for (let i = 1; i < times.length; i++) {
    const a = times[i - 1] as number, b = times[i] as number;
    if (b - a <= sec) continue;
    const slots = Math.round((b - a) / sec) - 1;
    let missing = 0;
    if (slots > 20000) missing = slots;                // absurd hole (data error): report it whole
    else for (let t = a + sec; t < b; t += sec) if (expected(t)) missing++;
    if (missing >= minMissing) out.push({ from: a, to: b, missing });
  }
  return out;
}
