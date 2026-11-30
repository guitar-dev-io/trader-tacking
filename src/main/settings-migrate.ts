// settings.json as read from disk → the Settings the app runs with, plus the one-time migrations for files written by
// older versions. Pure (no electron / fs / logger) so tests/unit/upgrade-settings.test.js can run it on a v2.16.3 file.
import * as ACC from './mt5-accounts';
import type { Settings } from './types';
/** `defaults` = the built-in settings, `s` = the parsed file (null on first run). `changed` = the file should be saved again. */
export function applySavedSettings(defaults: Settings, s: Partial<Settings> | null): { settings: Settings; changed: boolean; vcgRemoved: boolean } {
  let settings = defaults, changed = false, vcgRemoved = false;
  if (s) settings = { ...settings, ...s, api: { ...settings.api, ...s.api }, webhook: { ...settings.webhook, ...s.webhook }, telegram: { ...settings.telegram, ...s.telegram }, claude: { ...settings.claude, ...s.claude }, net: { ...settings.net, ...s.net }, mt5: { ...settings.mt5, ...s.mt5 } };
  // the desktop app no longer has the VCG WebTrader source (legal review): a saved VCG choice (or the old default) → MT5,
  // with a one-time notice in the window explaining why
  if (s && (s.source as string | undefined) !== 'mt5') {
    settings.source = 'mt5'; settings.notices = [...new Set([...(settings.notices || []), 'vcg-removed'])]; changed = true; vcgRemoved = true;
  }
  settings.source = 'mt5';
  // multi-account: the single `mt5.port` of older versions becomes account #1
  const m = ACC.migrateAccounts(settings, { taken: [settings.api.port] });
  settings.accounts = m.accounts;
  if (m.changed) changed = true;
  return { settings, changed, vcgRemoved };
}
