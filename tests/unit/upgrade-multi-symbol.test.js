// Upgrade path for multi-symbol: the watchlist in settings.json (symbols / traySymbol) of a v3.0.0 install is read as it is —
// same order, same case (broker names like XAUUSDBREX. included); nothing is rewritten. No stored shape changed, so no migration
// code: this test proves that. The renderer side (localStorage symbol / dash.layout / alerts / drawings) is tests/ui/multi-symbol-scenario.js.
const test = require('node:test'), assert = require('node:assert'), path = require('node:path');
const { buildSync } = require('esbuild');
const bundle = (rel) => { const m = { exports: {} }; new Function('module', 'exports', 'require', buildSync({ entryPoints: [path.join(__dirname, '../..', rel)], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(m, m.exports, require); return m.exports; };
// the built-in defaults of this version (src/main/main.ts `settings`)
const DEFAULTS = () => ({
  symbols: ['XAUUSD', 'EURUSD', 'BTCUSD'], traySymbol: 'XAUUSD', csv: false,
  api: { enabled: false, port: 8787, token: '', lan: false }, claude: { enabled: false, token: '' },
  webhook: { url: '', onSignal: true, onAlert: true }, telegram: { botToken: '', chatId: '', onSignal: true, onAlert: true },
  net: { slowMs: 800, delayMs: 3000, staleSec: 45, stuckSec: 60, notify: true }, openAtLogin: false, source: 'mt5',
  mt5: { port: 7788, autoUpdateEA: true, eaAttempted: {}, autoLaunch: true, closeOnQuit: false, eaSeen: false }, accounts: [],
});
// settings.json as v3.0.0 writes it (accounts[] already migrated)
const V300 = () => ({
  source: 'mt5', symbols: ['XAUUSD', 'EURUSD', 'XAUUSDBREX.', 'USOIL'], traySymbol: 'EURUSD',
  mt5: { port: 7788, autoUpdateEA: true, eaAttempted: {}, autoLaunch: true, closeOnQuit: false, eaSeen: true },
  accounts: [{ id: 'a1', nickname: 'บัญชีหลัก', port: 7788, mt5Folder: '', autoLaunch: true, enabled: true, eaSeen: true }],
});
test('settings.json v3.0.0: the watchlist symbols (order, case) and the menu-bar symbol are kept; nothing to rewrite', () => {
  const { applySavedSettings } = bundle('src/main/settings-migrate.ts');
  const r = applySavedSettings(DEFAULTS(), V300());
  assert.deepEqual(r.settings.symbols, ['XAUUSD', 'EURUSD', 'XAUUSDBREX.', 'USOIL']);
  assert.equal(r.settings.traySymbol, 'EURUSD');
  assert.equal(r.changed, false, 'no migration: the file is not written again');
  assert.equal(r.vcgRemoved, false);
  assert.deepEqual(r.settings.accounts, V300().accounts);
});
test('settings.json v3.0.0 without a symbols key: the built-in default watchlist', () => {
  const { applySavedSettings } = bundle('src/main/settings-migrate.ts');
  const file = V300(); delete file.symbols;
  const r = applySavedSettings(DEFAULTS(), file);
  assert.deepEqual(r.settings.symbols, ['XAUUSD', 'EURUSD', 'BTCUSD']);
  assert.equal(r.settings.traySymbol, 'EURUSD');
  assert.equal(r.changed, false);
});
