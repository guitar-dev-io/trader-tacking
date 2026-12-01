// Snapshot that positions.ts pushes for the Positions.svelte panel.
import { writable } from 'svelte/store';
export interface PosView { data: any; deals: any[] | null; opt: { onChart: boolean; hist: boolean; days: number }; mt5: any; same: (s: string) => boolean; m?: any;
  /** multi-account (2+ accounts): the account list, the choice ('' = primary, 'all', id) and the "all accounts" view */
  /** the account the orders would go to (set when the app can trade): Positions.svelte shows the trading bar and the order ticket for it */
  trade?: { acc: string; name: string; demo: boolean } | null;
  acc?: { list: { id: string; label: string; state: string }[]; sel: string; all: any } | null }
export const posView = writable<PosView>({ data: null, deals: null, opt: { onChart: true, hist: false, days: 7 }, mt5: {}, same: () => false, m: null });

/** Broker symbol specs the EA (≥ 1.04) sent with a position/order, in the MT5 account currency. Read by the planner. */
export interface EaSpec { s: string; tv: number; tsz: number; cs?: number; dg?: number; cur: string }
let specs: EaSpec[] = [], acct: string | null = null;
export const eaSpecs = {
  set(list: EaSpec[], currency: string | null) { specs = list; acct = currency; },
  /** MT5 account currency (null without account data) */
  currency: (): string | null => acct,
  /** spec for a symbol (same base name: "XAUUSD" ↔ "XAUUSDm"), null when the EA hasn't sent one */
  find(sym: string): EaSpec | null {
    const b = (x: string) => String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    return specs.find((x) => x.s === sym) || specs.find((x) => b(x.s) === b(sym)) || null;
  },
};
