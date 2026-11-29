// The user's personal risk rules (src/core/risk-rules.ts), saved locally (localStorage "risk.rules").
// Settings (RiskRules.svelte) writes them; the Positions panel, the planner and the notifier read them.
import { writable, get } from 'svelte/store';
import { store } from '../../state';
import { normalizeRules } from '../../core/risk-rules';
import type { RiskRules } from '../../core/risk-rules';

export const riskRules = writable<RiskRules>(normalizeRules(store.get('risk.rules', null)));
let first = true;
riskRules.subscribe((r) => { if (first) { first = false; return; } store.set('risk.rules', r); });
export const getRiskRules = (): RiskRules => get(riskRules);
export const setRiskRules = (r: unknown): void => riskRules.set(normalizeRules(r));

/** Live MT5 account money for the planner (same currency check as the EA tick value) — set by positions.ts. */
let live: { balance: number | null; currency: string | null } = { balance: null, currency: null };
export const liveAccount = {
  set(balance: number | null, currency: string | null) { live = { balance, currency }; },
  get: () => live,
};
