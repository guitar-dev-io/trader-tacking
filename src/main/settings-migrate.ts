// settings.json as read from disk → the Settings the app runs with, plus the one-time migrations for files written by
// older versions. Pure (no electron / fs / logger) so tests/unit/upgrade-settings.test.js can run it on a v2.16.3 file.
import * as ACC from './mt5-accounts';
import { TERMS_VERSION } from '../core/mt5-trade';
import type { Settings } from './types';
/** `defaults` = the built-in settings, `s` = the parsed file (null on first run). `changed` = the file should be saved again. */
export function applySavedSettings(defaults: Settings, s: Partial<Settings> | null): { settings: Settings; changed: boolean; vcgRemoved: boolean } {
  let settings = defaults, changed = false, vcgRemoved = false;
  if (s) settings = { ...settings, ...s, api: { ...settings.api, ...s.api }, webhook: { ...settings.webhook, ...s.webhook }, telegram: { ...settings.telegram, ...s.telegram }, claude: { ...settings.claude, ...s.claude }, net: { ...settings.net, ...s.net }, mt5: { ...settings.mt5, ...s.mt5 } };
  // trading is opt-in: anything that is not exactly `true` in the file (missing, corrupt, a string) stays off, and it stays off
  // until the user accepted the current rules (a newer rules version switches it off again)
  const t = s?.trading, accepted = !!t && t.terms === TERMS_VERSION, on = accepted && t?.enabled === true;
  settings.trading = { enabled: on, live: on && t?.live === true, terms: accepted ? TERMS_VERSION : 0, maxExposure: t && typeof t.maxExposure === 'number' && t.maxExposure > 0 && t.maxExposure < 1e6 ? t.maxExposure : 0 };
  // phone link (remote channel): off unless the file says exactly `true`; phone orders likewise; a bad port → the default.
  // (The host keys and paired devices are not in settings: userData/remote.json, secret key encrypted by the OS.)
  const rs = s?.remote, rp = rs && typeof rs.port === 'number' && Number.isInteger(rs.port) && rs.port >= 1024 && rs.port <= 65535 ? rs.port : 8788;
  settings.remote = { enabled: rs?.enabled === true, port: rp, allowTrade: rs?.enabled === true && rs?.allowTrade === true };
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
