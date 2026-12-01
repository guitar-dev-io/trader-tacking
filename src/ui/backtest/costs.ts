// Cost assumptions for the honest back-test numbers (spread / commission / slippage, price units), saved locally.
// Spread "auto" = the live median spread of the symbol (src/app/data-trust.ts) when it is known.
import { writable, get } from 'svelte/store';
import { store } from '../../state';
import { ui } from '../registry';
import type { Costs } from '../../core/backtest-stats';

export interface CostCfg { spread: number | null; commission: number; slippage: number }
const saved = store.get<Partial<CostCfg>>('bt.costs', {});
export const costCfg = writable<CostCfg>({ spread: null, commission: 0, slippage: 0, ...saved });
costCfg.subscribe((v) => store.set('bt.costs', v));

/** the costs to use now for `symbol` + where the spread came from */
export function resolveCosts(symbol?: string): { costs: Costs; spreadFrom: 'live' | 'manual' | 'none' } {
  const c = get(costCfg);
  if (c.spread != null && isFinite(c.spread)) return { costs: { spread: c.spread, commission: c.commission || 0, slippage: c.slippage || 0 }, spreadFrom: 'manual' };
  const med = ui.trust?.medianSpread(symbol) ?? null;
  return { costs: { spread: med ?? 0, commission: c.commission || 0, slippage: c.slippage || 0 }, spreadFrom: med != null ? 'live' : 'none' };
}
