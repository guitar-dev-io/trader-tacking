// Pending orders from the chart: right-click (or long-press) a price → "Buy Limit / Sell Stop @ price" (below the market)
// or "Sell Limit / Buy Stop @ price" (above it). The lot is the Buy | Sell panel's lot (OneClick.svelte, 'oneClickLot').
// Sent like every order (app/trading.ts): the confirmation window, or at once when ⚡ one-click mode is on.
import { get } from 'svelte/store';
import { tradeCfg } from './trade-store';
import { posView } from '../tabs/positions-view';
import { ui } from '../registry';
import { S, mt5Like } from '../../state';
import { store } from '../../app/app-core';
import { MAX_LOTS } from '../../core/mt5-trade';
import type { TradeItem } from '../../core/mt5-trade';

export interface PendingChoice { side: 'buy' | 'sell'; type: 'limit' | 'stop'; label: string }

/** trading is on for the shown MT5 account (same rule as the Buy | Sell panel) */
export function tradeReady(): boolean { const c = get(tradeCfg), v = get(posView); return !!c && c.enabled && !!v.trade && mt5Like(); }
/** the panel's lot, or null when it is not a valid lot */
export function chartLot(): number | null {
  const n = Number(String(store.get('oneClickLot', '0.01')).trim());
  return n > 0 && n <= MAX_LOTS && Math.abs(n * 100 - Math.round(n * 100)) < 1e-9 ? n : null;
}
const quote = () => { const x = (S.quotes || {})[S.symbol] as { bid?: number; ask?: number; digits?: number } | undefined; return x && x.bid && x.ask ? { bid: x.bid, ask: x.ask, dg: x.digits ?? 2 } : null; };
/** the two pending orders a price allows: below the bid → Buy Limit / Sell Stop; above the ask → Sell Limit / Buy Stop; inside the spread → none */
export function choicesAt(price: number): { price: number; list: PendingChoice[]; why?: string } {
  const q = quote(); if (!q) return { price, list: [], why: 'ยังไม่มีราคาสด' };
  const p = +price.toFixed(q.dg);
  if (p < q.bid) return { price: p, list: [{ side: 'buy', type: 'limit', label: 'Buy Limit' }, { side: 'sell', type: 'stop', label: 'Sell Stop' }] };
  if (p > q.ask) return { price: p, list: [{ side: 'sell', type: 'limit', label: 'Sell Limit' }, { side: 'buy', type: 'stop', label: 'Buy Stop' }] };
  return { price: p, list: [], why: 'ราคานี้อยู่ในช่วง bid–ask ใช้ปุ่ม BUY / SELL แทน' };
}
/** send one pending order at the price (checks of app/trading.ts still apply) */
export function placePending(c: PendingChoice, price: number): boolean {
  const vol = chartLot(); if (!vol || !S.symbol || !ui.trading) return false;
  const item: TradeItem = { op: 'open', symbol: S.symbol, side: c.side, type: c.type, vol, price, sl: 0, tp: 0, comment: 'PT' };
  return ui.trading.open([item], [`${c.label} ${S.symbol} ${vol} lot @ ${price}`], !!store.get('oneClickInstant', false));
}
