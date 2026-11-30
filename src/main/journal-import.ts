// "ดึงประวัติทั้งหมดตั้งแต่เปิดบัญชี" — full MT5 deal-history import (main process, READ-ONLY: it only asks the EA for
// history). Pages back one month per EA request from where the journal's history ends, until one of:
//  • 'empty'          — the EA returned no deals for EMPTY_STOP (3) windows in a row
//  • 'first-deposit'  — the window opens with a balance deposit that started the account: the balance rebuilt from
//                       the stored deals is ~0 just before it (needs the current balance), or — balance unknown —
//                       the window after it is empty
//  • 'max-years'      — MAX_YEARS (20) years back
//  • 'cancelled'      — the user pressed cancel (what was fetched so far is kept)
//  • 'error'          — an EA request failed twice (what was fetched so far is kept)
// The stop rules are a pure function (stopAfter) so the unit tests can check them without an EA.
import type { Deal } from '../core/mt5-protocol';

export const DAY = 86400, IMPORT_STEP = 31 * DAY, MAX_YEARS = 20, EMPTY_STOP = 3;
/** the EA sends at most this many deals per answer (mt5/PriceTrackerBridge.mq5 SendDeals) → split the window */
export const EA_CAP = 2000;

export type ImportStop = 'empty' | 'first-deposit' | 'max-years' | 'cancelled' | 'error';
export interface ImportProgress {
  state: 'running' | 'done' | 'cancelled' | 'error';
  /** EA windows asked so far */
  windows: number;
  /** new deals (by ticket) */
  added: number;
  /** oldest time asked so far (UTC seconds) */
  reached: number;
  /** empty windows in a row */
  empty: number;
  reason?: ImportStop;
  msg: string;
}
export interface StopState { empty: number; /** the last window opened with a deposit (its time) */ depositAt: number | null }
export const newStopState = (): StopState => ({ empty: 0, depositAt: null });

const net = (d: Deal): number => (+d.profit || 0) + (+d.commission || 0) + (+d.swap || 0);
const isDeposit = (d: Deal | undefined): d is Deal => !!d && d.side === 'balance' && +d.profit > 0;
/** the window's earliest deal when it is a balance deposit */
export function openingDeposit(ds: Deal[]): Deal | null {
  let first: Deal | undefined;
  for (const d of ds) if (!first || d.time < first.time || (d.time === first.time && d.ticket < first.ticket)) first = d;
  return isDeposit(first) ? first : null;
}
/** account balance just before `dep`, rebuilt from the current balance and every stored deal from `dep` on */
export function balanceBefore(dep: Deal, all: Deal[], balanceNow: number): number {
  let sum = 0;
  for (const d of all) if (d.time > dep.time || (d.time === dep.time && d.ticket >= dep.ticket)) sum += net(d);
  return balanceNow - sum;
}

/**
 * After one window [start, end): why the import stops now (null = go on to the next older window).
 * `all` = every stored deal (this window merged in), `balanceNow` = the account balance now when known.
 */
export function stopAfter(ds: Deal[], st: StopState, o: { start: number; limit: number; all?: Deal[]; balanceNow?: number | null; emptyStop?: number }): ImportStop | null {
  if (!ds.length) {
    st.empty++;
    if (st.depositAt != null) return 'first-deposit';        // the window after an opening deposit is empty (balance unknown)
    if (st.empty >= (o.emptyStop ?? EMPTY_STOP)) return 'empty';
  } else {
    st.empty = 0; st.depositAt = null;
    const dep = openingDeposit(ds);
    if (dep) {
      if (o.balanceNow != null && isFinite(o.balanceNow) && o.all) {
        const before = balanceBefore(dep, o.all, o.balanceNow);
        if (Math.abs(before) <= Math.max(0.01, Math.abs(+dep.profit) * 0.001)) return 'first-deposit';
        // balance says there was money before this deposit → a top-up, keep going
      } else st.depositAt = dep.time;
    }
  }
  if (o.start <= o.limit) return 'max-years';
  return null;
}

export interface ImportDeps {
  fetch(from: number, to: number): Promise<Deal[]>;
  /** merge into the store → number of new deals; `all()` returns the store after merging */
  merge(ds: Deal[]): number;
  all(): Deal[];
  /** the account balance now (null = unknown) */
  balance(): number | null;
  now: number;
  /** newest edge of the first window (default: now + 1 h) */
  until?: number;
  cancelled(): boolean;
  /** after every window: the oldest time covered so far */
  covered?(from: number): void;
  progress?(p: ImportProgress): void;
  step?: number; maxYears?: number; emptyStop?: number; cap?: number;
}

const ym = (t: number): string => new Date(t * 1000).toISOString().slice(0, 7);
export const STOP_TH: Record<ImportStop, string> = {
  'empty': 'ไม่มีรายการเพิ่มแล้ว (ว่าง 3 เดือนติดกัน)',
  'first-deposit': 'ถึงการฝากเงินครั้งแรกของบัญชีแล้ว',
  'max-years': 'ย้อนหลังครบ 20 ปีแล้ว',
  'cancelled': 'ยกเลิกแล้ว — เก็บรายการที่ดึงมาแล้วไว้',
  'error': 'ดึงต่อไม่ได้ — เก็บรายการที่ดึงมาแล้วไว้',
};

/** one EA window; split in halves while the EA's answer is full (EA_CAP) */
async function fetchWindow(d: ImportDeps, a: number, b: number, cap: number): Promise<Deal[]> {
  let ds: Deal[];
  try { ds = await d.fetch(a, b); } catch (_) { ds = await d.fetch(a, b); }          // one retry, then the error stops the import
  if (ds.length < cap || b - a <= 3600) return ds;
  const mid = Math.floor((a + b) / 2);
  return [...await fetchWindow(d, a, mid, cap), ...await fetchWindow(d, mid, b, cap)];
}

export async function importHistory(d: ImportDeps): Promise<ImportProgress> {
  const step = d.step || IMPORT_STEP, cap = d.cap || EA_CAP, limit = d.now - (d.maxYears ?? MAX_YEARS) * 365.25 * DAY;
  const st = newStopState();
  const p: ImportProgress = { state: 'running', windows: 0, added: 0, reached: d.until ?? d.now + 3600, empty: 0, msg: 'กำลังเริ่ม…' };
  const emit = (): void => { if (d.progress) d.progress({ ...p }); };
  emit();
  let end = p.reached;
  for (;;) {
    if (d.cancelled()) { p.state = 'cancelled'; p.reason = 'cancelled'; break; }
    const start = Math.max(Math.floor(limit), end - step);
    let ds: Deal[];
    try { ds = await fetchWindow(d, start, end, cap); }
    catch (e) { p.state = 'error'; p.reason = 'error'; p.msg = STOP_TH.error + ': ' + (e as Error).message; emit(); return p; }
    p.windows++; p.added += d.merge(ds); p.reached = start;
    if (d.covered) d.covered(start);
    const why = stopAfter(ds, st, { start, limit, all: d.all(), balanceNow: d.balance(), emptyStop: d.emptyStop });
    p.empty = st.empty;
    if (why) { p.state = 'done'; p.reason = why; break; }
    p.msg = `กำลังดึงประวัติ… ถึง ${ym(start)} · +${p.added} รายการ`;
    emit();
    end = start;
  }
  p.msg = `${STOP_TH[p.reason!]} · ย้อนถึง ${ym(p.reached)} · +${p.added} รายการ`;
  emit();
  return p;
}
