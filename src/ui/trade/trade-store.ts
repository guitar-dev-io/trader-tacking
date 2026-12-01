// State shared by the trading UI (Positions.svelte, OrderTicket.svelte, TradeConfirm.svelte, Settings) and app/trading.ts,
// which owns the logic. Plain stores so the components stay free of IPC code.
import { writable } from 'svelte/store';
import type { TradingSettings } from '../../main/types';
/** trading switches from the main process; null = not read yet / no trading in this build (mobile, web) */
export const tradeCfg = writable<TradingSettings | null>(null);
/** tickets ticked in the positions table (of the account shown there) */
export const tradeSel = writable<number[]>([]);
export interface ConfirmRow { key: string; text: string; /** why this order cannot be sent (nothing is sent while any row has one) */ error: string | null; result?: { ok: boolean; error?: string; unknown?: boolean; ticket?: number } }
export interface ConfirmState {
  title: string; account: string; demo: boolean; rows: ConfirmRow[]; lots: number;
  /** batch-level reason nothing can be sent (empty, over 20, trading off, real account locked…) */
  blocked: string | null;
  /** real account: the word the user must type before "ยืนยัน" works */
  phrase: string | null;
  state: 'confirm' | 'blocked' | 'sending' | 'done';
  summary: string;
}
export const tradeModal = writable<ConfirmState | null>(null);
/** the rules screen (shown before trading can be switched on) */
export const tradeRules = writable<boolean>(false);
