// Data trust indicators (renderer side of src/core/data-trust.ts): a status chip beside the symbol (live spread +
// a warning when it is N× its recent median, time since the last tick, market open / closed / weekend / holiday,
// the data source), gap markers on the chart, and ui.trust for analysis / alerts: when the prices are not live they
// say so instead of acting as if they were.
import { def } from '../pt';
import { ui } from '../ui/registry';
import { connStatus } from '../state';
import { view } from '../state';
import { $, S, TZ, fmt, store, tf } from './app-core';
import { onQuotes } from './app-data';
import { onChartEvent } from '../chart/hooks';
import { el, txt, xOf } from '../ui/overlay';
import * as DT from '../core/data-trust';
import type { Gap, Trust, TrustOptions } from '../core/data-trust';
import { analysisTick } from '../ui/tabs/analysis-view';
import { bounceTick } from '../ui/tabs/bounce-view';

const opts: TrustOptions = { ...DT.DEFAULT_TRUST, ...store.get('trust.opts', {}) };
const spreads = new Map<string, number[]>();                // symbol → recent spreads (price units)
const lastTick = new Map<string, { at: number; qt: number | null; session: DT.SessionInfo | null }>();

onQuotes((list: any[]) => {
  const now = Date.now();
  for (const q of list) {
    if (!q || q.bid == null) continue;
    const sp = q.ask != null && q.ask >= q.bid ? q.ask - q.bid : (q.spread != null ? +q.spread : NaN);
    DT.pushSample(spreads.get(q.symbol) || (spreads.set(q.symbol, []), spreads.get(q.symbol)!), sp);
    const qt = Date.parse(q.time);
    // optional session info from the EA (newer EAs): { session: { open, holiday, state } } or { market: 'open' | 'closed' }
    const session = q.session && typeof q.session === 'object' ? q.session : q.market ? { state: String(q.market) } : null;
    lastTick.set(q.symbol, { at: now, qt: isFinite(qt) ? qt : null, session });
  }
});

function sourceInput(): DT.SourceInput {
  const st: any = connStatus || {}, m = st.mt5 || {};
  const acc = Array.isArray(st.accounts) ? (st.accounts.find((a: any) => a.primary) || st.accounts[0]) : null;
  return { source: S.refShown ? 'ref' : S.source, nickname: acc ? acc.nickname : null, broker: m.broker || null, login: m.login ?? null, mobile: document.body.classList.contains('mobile') || undefined };
}
function get(symbol: string = S.symbol): Trust {
  const q = S.quotes[symbol], lt = lastTick.get(symbol);
  return DT.assess({ symbol, now: Date.now(), lastTick: lt ? lt.at : null, quoteTime: lt ? lt.qt : null, session: lt ? lt.session : null,
    spread: q && q.ask != null && q.bid != null ? q.ask - q.bid : null, spreads: spreads.get(symbol) || [], src: sourceInput(), replay: !!S.replay }, opts);
}
const note = (symbol: string = S.symbol): string | null => DT.trustNote(get(symbol));
const medianSpread = (symbol: string = S.symbol): number | null => DT.median(spreads.get(symbol) || []);

// ------------------------------------------------------------------ chip
$('sym-title').insertAdjacentHTML('beforeend', '<span id="trust-chip" class="trust-chip" role="status"></span>');
const STATE_SHORT: Record<DT.MarketState, string> = { open: 'เปิด', closed: 'ปิด', weekend: 'ปิด ส.–อา.', holiday: 'วันหยุด', unknown: '?' };
function render(): void {
  const c = $('trust-chip'); if (!c) return;
  const t = get(), d = S.digits[S.symbol] ?? 2;
  const sp = t.spread.spread != null ? fmt(t.spread.spread, d) : '—';
  const age = t.ageSec == null ? 'ไม่มีราคา' : DT.fmtAge(t.ageSec);
  c.className = 'trust-chip ' + t.level + (t.spread.wide ? ' wide' : '');
  c.dataset.state = t.state; c.dataset.live = String(t.live);
  c.innerHTML = `<i class="dot"></i><b>${t.live ? 'สด' : t.state === 'open' ? 'ไม่สด' : STATE_SHORT[t.state]}</b><span>สเปรด ${sp}${t.spread.wide ? ' ⚠' : ''}</span><span>${age}</span><span class="src">${t.source}</span>`;
  c.title = [
    `แหล่งข้อมูล: ${t.source}`,
    `สถานะตลาด: ${DT.STATE_TH[t.state]} (${t.stateFrom === 'ea' ? 'จาก MT5' : 'อนุมานจากราคา + วัน'}: ${t.stateWhy})`,
    `ราคาล่าสุด: ${t.ageSec == null ? 'ยังไม่ได้รับ' : DT.fmtAge(t.ageSec) + 'ก่อน'}${t.latencyMs != null ? ` · ดีเลย์ ≈ ${t.latencyMs} ms` : ''} · ไม่สดเมื่อเกิน ${opts.staleSec} วิ`,
    `สเปรด: ${sp}${t.spread.median != null ? ` · ค่ากลางล่าสุด ${fmt(t.spread.median, d)} (${t.spread.n} ราคา)${t.spread.ratio != null ? ` · ${t.spread.ratio.toFixed(1)}×` : ''}` : ' · ยังเก็บตัวอย่างไม่พอ'}`,
    ...t.warnings.map((w) => '⚠ ' + w),
    gaps.length ? `ช่องว่างในแท่งเทียน: ${gaps.length} จุด (${gaps.reduce((s, g) => s + g.missing, 0)} แท่งหาย นอกเวลาปิดตลาด)` : '',
  ].filter(Boolean).join('\n');
}
// the analysis / bounce panels show a note while prices are not live: re-render them when that flips
let wasLive: boolean | null = null;
setInterval(() => {
  render();
  const live = get().live;
  if (live !== wasLive) { wasLive = live; analysisTick.update((n) => n + 1); bounceTick.update((n) => n + 1); }
}, 1000);
onQuotes(() => render());

// ------------------------------------------------------------------ gaps
let gaps: Gap[] = [], gapKey = '';
function scanGaps(): void {
  const c = S.candles; const k = `${S.symbol}|${S.tf}|${c.length}|${c[0]?.time}|${c[c.length - 1]?.time}`;
  if (k === gapKey) return; gapKey = k;
  gaps = c.length > 2 ? DT.findGaps(c.map((x: { time: number }) => x.time), tf().sec, S.symbol, { offset: TZ, holidays: opts.holidays }) : [];
  view.dirty = true;
}
onChartEvent('loaded', scanGaps);
setInterval(scanGaps, 5000);
function draw(_W: number, H: number): void {
  for (const g of gaps.slice(-30)) {
    const x1 = xOf(g.from + tf().sec), x2 = xOf(g.to); if (x1 == null || x2 == null || x2 < 0) continue;
    const x = Math.min(x1, x2), w = Math.max(3, Math.abs(x2 - x1));
    el('rect', { x, y: 0, width: w, height: H, fill: '#f6c34314', stroke: '#f6c34388', 'stroke-dasharray': '3 3', class: 'gap-mark' });
    txt(x + w / 2, 14, `ข้อมูลขาด ${g.missing} แท่ง`, '#f6c343', 'middle', 9.5, 600);
  }
}

ui.trust = { get, note, medianSpread, draw, gaps: () => gaps.slice(), opts };
def({ TRUST: [() => ui.trust] });
