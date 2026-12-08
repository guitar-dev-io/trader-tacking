// Price Tracker — desktop app (macOS + Windows)
// Live prices, charts and analysis from the user's own MetaTrader 5 terminals: the EA
// (mt5/PriceTrackerBridge.mq5) in each terminal connects to this app over TCP on 127.0.0.1 — one port per MT5
// account (src/main/mt5-accounts.ts). The app can send orders (close / open / SL-TP) only when the user turned trading on in
// Settings (demo accounts; real accounts need a second switch, see src/main/trade-run.ts) and it never stores passwords
// (the user logs in inside MT5). The desktop build has no web-page price source: the VCG WebTrader source lives only in the Android / web
// builds (src/platform/bridge.ts) and none of its code is bundled here.

import { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, shell, Notification, net as enet, dialog, safeStorage } from 'electron';
import type { IpcMainEvent, IpcMainInvokeEvent, MenuItem } from 'electron';
import * as path from 'node:path';
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { spawn, execFile, execFileSync } from 'node:child_process';
import log from './logger';
import api from './api';
import type { ApiHooks } from './api';
import notify from './notify';
import * as mt5mod from './mt5';
import type { Bridge, LaunchPlan, Mt5Hooks, Mt5Info } from './mt5';
import * as ACC from './mt5-accounts';
import { applySavedSettings } from './settings-migrate';
import { backupBeforeMigrate } from './settings-backup';
import { sanitizeObjs } from '../core/mt5-drawings';
import { runTrade, runPhoneTrade } from './trade-run';
import { createRemote } from './remote';
import { createRemoteStore } from './remote-store';
import type { HistoryArgs } from '../core/remote-proto';
import { TERMS_VERSION } from '../core/mt5-trade';
import type { Mt5Account } from './mt5-accounts';
import * as mt5Auto from './mt5-auto';
import * as bottle from './mt5-bottle';
import * as appUpd from './app-update';
import { Readable } from 'node:stream';
import * as eaUpd from './ea-update';
import { createJournal } from './journal-store';
import type { Journal } from './journal-store';
import { createJournalNotes, fromDataUrl, positionsHook, sameSymbol } from './journal-notes';
import type { JournalNotes } from './journal-notes';
import * as JI from '../core/journal-insights';
import * as J from '../core/journal';
import type { AccountsView, DrawAccountResult, Mt5LaunchOptions, InvokeArgs, InvokeChannel, InvokeResult, JournalView, PositionsSnapshot, PushMap, SendMap } from './ipc';
import type { LogEntry } from './types';
import type { AccountStatus, AppStatus, ApiCmdResult, ChartMsg, ChartRequest, ClaudeSetupResult, LogLevel, McpEntry, NetLevel, NetReport, Quote, Settings, SettingsPatch, Step, StepsResult } from './types';

// compiled to <app>/gen/main/main.js: app files (renderer build, EA source, icons) live two folders up
const ROOT = path.join(__dirname, '..', '..');
// typed IPC (see ./ipc.ts): channel names and payloads must match the preload side
function handle<K extends InvokeChannel>(ch: K, fn: (e: IpcMainInvokeEvent, ...args: InvokeArgs<K>) => InvokeResult<K> | Promise<InvokeResult<K>>): void {
  ipcMain.handle(ch, (e, ...args) => fn(e, ...(args as InvokeArgs<K>)));
}
function listen<K extends keyof SendMap>(ch: K, fn: (e: IpcMainEvent, ...args: SendMap[K]) => void): void {
  ipcMain.on(ch, (e, ...args) => fn(e, ...(args as SendMap[K])));
}
const IS_WIN = process.platform === 'win32', IS_MAC = process.platform === 'darwin';

// Portable Windows build: keep settings/logs/login next to the .exe instead of %APPDATA%.
//  - portable .exe: electron-builder sets PORTABLE_EXECUTABLE_DIR
//  - zip: create a folder named "Price Tracker Data" next to Price Tracker.exe to make it portable
(() => {
  const base = process.env.PORTABLE_EXECUTABLE_DIR || (IS_WIN && path.dirname(process.execPath));
  if (!base) return;
  const dir = path.join(base, 'Price Tracker Data');
  if (process.env.PORTABLE_EXECUTABLE_DIR || fs.existsSync(dir)) {
    try { fs.mkdirSync(dir, { recursive: true }); app.setPath('userData', dir); } catch (_) {}
  }
})();
// one copy only: opening the app again just brings the running window back (it lives in the tray)
if (!app.requestSingleInstanceLock()) app.exit(0);
app.on('second-instance', () => showMain());

// Look like normal Chrome so sign-in pages (incl. Google) accept the browser.
app.userAgentFallback = app.userAgentFallback
  .replace(/\sElectron\/\S+/, '')
  .replace(/\svcg-price-ticker\/\S+/i, '')
  .replace(/\sVCG Price Ticker\/\S+/i, '')
  .replace(/\sPrice Tracker\/\S+/i, '')
  .replace(/\sprice-tracker\/\S+/i, '');

let mainWin: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

const state = {
  connected: false,             // the primary MT5 account's EA is connected
  loggedIn: false,
  invalid: new Set<string>(),   // symbols the source never accepted
  quotes: {} as Record<string, Quote>,          // symbol -> latest quote
  lastTick: 0,
  ticks: 0,
  chart: { symbol: null, tf: null, candles: [] } as unknown,   // pushed by the window, served by the API
  analysis: null as unknown,                                     // pushed by the window, served by the API
};

// ---------------- settings ----------------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings: Settings = {
  symbols: ['XAUUSD', 'EURUSD', 'BTCUSD'], traySymbol: 'XAUUSD', csv: false,
  api: { enabled: false, port: 8787, token: '', lan: false },
  claude: { enabled: false, token: '' },   // Claude (MCP) access: keeps the local API on for 127.0.0.1 with its own token, independent of the API settings form
  webhook: { url: '', onSignal: true, onAlert: true },
  telegram: { botToken: '', chatId: '', onSignal: true, onAlert: true },
  net: { slowMs: 800, delayMs: 3000, staleSec: 45, stuckSec: 60, notify: true },
  openAtLogin: false,
  source: 'mt5',            // desktop: always MT5 (Demo is handled in the window)
  mt5: { port: 7788, autoUpdateEA: true, eaAttempted: {}, autoLaunch: true, closeOnQuit: mt5Auto.DEFAULT_CLOSE_ON_QUIT, eaSeen: false },
  trading: { enabled: false, live: false, terms: 0, maxExposure: 0 },
  remote: { enabled: false, port: 8788, allowTrade: false },   // phone link: off; phone orders: off (Settings → มือถือ)   // sending orders is opt-in (Settings); live (real money) needs its own switch
  accounts: [],
};
function loadSettings() {
  let s: Partial<Settings> | null = null;
  try { s = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) as Partial<Settings>; } catch (_) { /* first run */ }
  const r = applySavedSettings(settings, s);   // migrations of older settings files: ./settings-migrate.ts
  settings = r.settings;
  if (r.vcgRemoved) log.info('source', 'เปลี่ยนแหล่งราคาจาก VCG เป็น MT5 (แอปบนคอมไม่มีการเชื่อมต่อ VCG WebTrader แล้ว)');
  if (r.changed && s) {
    try { if (backupBeforeMigrate(settingsFile())) log.info('settings', 'สำรอง settings.json เดิมไว้ที่ settings.json.v2.16.bak ก่อนย้ายข้อมูล'); } catch (e) { log.error('settings', 'backup: ' + (e as Error).message); }
    saveSettings();
  }
}
function saveSettings() {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch (e) { log.error('settings', (e as Error).message); }
}

// Quotes are batched and sent to the window every 100 ms (prevents UI lag on fast markets).
let pendingQuotes: Record<string, Quote> = {};
setInterval(() => {
  const list = Object.values(pendingQuotes); if (!list.length) return;
  pendingQuotes = {};
  send('quotes', list);
}, 100);

// Quotes come from the primary MT5 account's EA (see startMt5).
function acceptQuote(q0: Quote): void {
  {
    // MT5 also reports the broker's exact name (XAUUSDbrex.) next to the watchlist name (XAUUSD or XAUUSDBREX.): keep both,
    // so a chart opened with the exact name gets live prices too. `watched` marks that broker name (it may differ from
    // the watchlist name by more than case); any other name must be on the watchlist (a late tick of a removed symbol is dropped).
    const { watched, ...q } = q0;
    if (!watched && !settings.symbols.includes(q.symbol) && !settings.symbols.some((x) => x.toUpperCase() === String(q.symbol).toUpperCase())) return;
    state.quotes[q.symbol] = q;
    if (state.invalid.has(q.symbol)) state.invalid.delete(q.symbol);
    if (!feedReadyAt) feedReadyAt = Date.now();
    state.lastTick = Date.now(); state.ticks++;
    const dl = Date.now() - Date.parse(q.time); if (isFinite(dl)) { netState.delays.push(dl); if (netState.delays.length > 40) netState.delays.shift(); netState.base.push(dl); if (netState.base.length > 600) netState.base.shift(); }
    pendingQuotes[q.symbol] = q;
    api.broadcast('quote', q);
    remote.push(q);
    writeCsv(q);
    if (q.symbol === settings.traySymbol) updateTray();
  }
}

// ---------------- CSV ----------------
const csvDir = () => path.join(app.getPath('documents'), 'Price Tracker');
function writeCsv(q: Quote): void {
  if (!settings.csv) return;
  try {
    fs.mkdirSync(csvDir(), { recursive: true });
    const f = path.join(csvDir(), `prices-${new Date().toISOString().slice(0, 10)}.csv`);
    const header = fs.existsSync(f) ? '' : 'time,symbol,bid,ask,spread,change,change_pct\n';
    fs.appendFileSync(f, header + [q.time, q.symbol, q.bid, q.ask, q.spread, q.change, q.changePct].join(',') + '\n');
  } catch (e) { log.error('csv', (e as Error).message); }
}

// ---------------- UI helpers ----------------
function send<K extends keyof PushMap>(ch: K, data: PushMap[K]): void {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send(ch, data);
}
function statusObj(): AppStatus {
  return { version: app.getVersion(), stage: state.connected ? 'connected' : state.loggedIn ? 'connecting' : 'login', connected: state.connected, loggedIn: state.loggedIn, csv: settings.csv, symbols: settings.symbols,
    traySymbol: settings.traySymbol, lastTick: state.lastTick, ticks: state.ticks, api: { ...settings.api, token: settings.api.token ? '***' : '' }, invalid: [...state.invalid], net: { level: netState.level, detail: netState.detail, pingMs: netState.rtt }, arch: process.arch, rosetta: !!app.runningUnderARM64Translation, bootSec: feedReadyAt ? +((feedReadyAt - BOOT) / 1000).toFixed(1) : null, source: settings.source, mt5: mt5.status(), accounts: accountStatuses() };
}
function sendStatus(): void { send('status', statusObj()); }
function updateTray(): void {
  if (!tray) return;
  const q = state.quotes[settings.traySymbol];
  const label = settings.traySymbol.replace(/USD$/, '');
  const txt = q ? `${label} ${q.bid.toFixed(q.digits)}` : `${label} …`;
  if (IS_MAC) tray.setTitle(' ' + txt); else tray.setToolTip('Price Tracker — ' + txt);
}
function buildTrayMenu(): Menu {
  return Menu.buildFromTemplate([
    { label: 'Show Prices', click: showMain },
    { type: 'separator' },
    { label: 'Menu bar symbol', submenu: settings.symbols.map((s) => ({
      label: s, type: 'radio', checked: s === settings.traySymbol,
      click: () => { settings.traySymbol = s; saveSettings(); updateTray(); sendStatus(); },
    })) },
    { label: 'Log ticks to CSV', type: 'checkbox', checked: settings.csv,
      click: (i: MenuItem) => { settings.csv = i.checked; saveSettings(); sendStatus(); } },
    { label: 'Open log file', click: () => { const f = log.file(); if (f) void shell.openPath(f); } },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } },
  ]);
}
function refreshTrayMenu(): void { if (tray) tray.setContextMenu(buildTrayMenu()); }

function showMain(): void { if (mainWin) { mainWin.show(); mainWin.focus(); } }

// ---------------- windows ----------------
function createMain(): void {
  const win = new BrowserWindow({
    width: 1440, height: 880, minWidth: 980, minHeight: 600,
    title: 'Price Tracker', backgroundColor: '#0f1115',
    ...(IS_MAC ? { titleBarStyle: 'hiddenInset' } : { titleBarStyle: 'hidden', titleBarOverlay: { color: '#0f1115', symbolColor: '#d6d9e0', height: 38 }, autoHideMenuBar: true, icon: path.join(ROOT, 'assets', 'tray@2x.png') }),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true },
  });
  mainWin = win;
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) void shell.openExternal(url); return { action: 'deny' }; });
  // renderer: Vite dev server in `npm run dev`, otherwise the built files (npm run build:renderer → dist-renderer/)
  if (process.env.VITE_DEV_SERVER_URL) void win.loadURL(process.env.VITE_DEV_SERVER_URL);
  else void win.loadFile(path.join(ROOT, 'dist-renderer', 'index.html'));
  win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); } });
  win.webContents.on('did-finish-load', () => {
    sendStatus();
    send('quotes', Object.values(state.quotes));
    send('logs', log.recent(500));
  });
  win.webContents.on('render-process-gone', (_e, d) => log.error('ui', 'หน้าต่างหลักล่ม', d));
}

const BOOT = Date.now();
let feedReadyAt = 0;
const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e));

// ---------------- symbols ----------------
function addSymbol(sym: unknown): void {
  const s = String(sym || '').trim().toUpperCase();
  if (s && !mt5mod.isSafeSymbol(s)) { log.warn('watchlist', 'ชื่อสัญลักษณ์ไม่ถูกต้อง ไม่เพิ่ม'); return; }
  state.invalid.delete(s);
  if (s && !settings.symbols.includes(s)) { settings.symbols.push(s); saveSettings(); refreshTrayMenu(); log.info('watchlist', 'เพิ่ม ' + s); watchAll(); }
  sendStatus();
}
function removeSymbol(sym: unknown): void {
  const s = String(sym || '').toUpperCase();
  settings.symbols = settings.symbols.filter((x) => x !== s);
  delete state.quotes[s];
  if (settings.traySymbol === s) settings.traySymbol = settings.symbols[0] || '';
  saveSettings(); refreshTrayMenu(); updateTray(); sendStatus(); log.info('watchlist', 'ลบ ' + s);
  watchAll();
}

// ---------------- API ----------------
const apiHooks: ApiHooks = {
  status: statusObj,
  quotes: () => state.quotes,
  symbols: () => settings.symbols,
  addSymbol, removeSymbol,
  chart: () => state.chart,
  positions: async () => {
    if (!mt5.getPositions()) { mt5.positions(true); for (let i = 0; i < 20 && !mt5.getPositions(); i++) await new Promise((r) => setTimeout(r, 100)); }
    return mt5.getPositions() || { note: settings.source === 'mt5' ? 'ยังไม่มีข้อมูล — เปิดแท็บราคาในแอป หรือ EA ใน MT5 เป็นรุ่นเก่า' : 'ใช้ได้เมื่อเลือก MT5 เป็นแหล่งราคา' };
  },
  deals: (from: number, to: number) => mt5.deals(from, to),
  journal: () => {
    const g = mt5.status().connected ? journal().get() : journal().openLast();
    const s = J.stats(J.trades(g.deals), { balanceOps: J.balanceOps(g.deals) });
    const { curve: _curve, byHour: _byHour, ...rest } = s;
    const nv = notes().view(g.account?.key || null);
    const ins = JI.insights(J.trades(g.deals), nv.notes, nv.plans);
    const recent = J.trades(g.deals).slice(-30).map((t) => ({ pos: t.pos, s: t.s, side: t.side, net: t.net, close: t.close, r: JI.rMultiple(t, nv.plans[String(t.pos)]), note: nv.notes[String(t.pos)] || null }));
    return { account: g.account, syncedAt: g.syncedAt, status: g.status, deals: g.deals.length, stats: { ...rest, byDay: s.byDay.slice(-60) },
      lastSnapshot: g.snapshots[g.snapshots.length - 1] || null,
      // journal v2: my own notes per trade (setup, emotion, mistakes, followed plan) and what they say about my results
      insights: ins, recentTrades: recent };
  },
  analysis: () => state.analysis || { note: 'ยังไม่มีผลวิเคราะห์ (เปิดกราฟในแอปก่อน)' },
  command: rendererCommand,
  screenshot: chartScreenshot,
};

// ---------------- commands for the local API / Claude (MCP): run inside the app window ----------------
interface CmdWaiter { resolve(v: unknown): void; reject(e: Error): void; t: ReturnType<typeof setTimeout> }
let cmdSeq = 0; const cmdWait = new Map<number, CmdWaiter>();
listen('api-cmd-result', (_e, r) => { const w = cmdWait.get(r.id); if (w) { cmdWait.delete(r.id); clearTimeout(w.t); r.error ? w.reject(new Error(r.error)) : w.resolve(r.data); } });
function rendererCommand(name: string, args: Record<string, unknown> = {}, timeoutMs = 20000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const w = mainWin;
    if (!w || w.isDestroyed()) { reject(new Error('หน้าต่างแอปไม่ได้เปิดอยู่')); return; }
    const id = ++cmdSeq;
    cmdWait.set(id, { resolve, reject, t: setTimeout(() => { cmdWait.delete(id); reject(new Error('แอปไม่ตอบ (timeout) — ' + name)); }, timeoutMs) });
    w.webContents.send('api-cmd', { id, name, args });
  });
}
interface Rect { x: number; y: number; width: number; height: number }
async function chartScreenshot(): Promise<{ mimeType: string; data: string; view: unknown }> {
  const r = await rendererCommand('chart_rect') as Rect | null;
  const w = mainWin; if (!w) throw new Error('หน้าต่างแอปไม่ได้เปิดอยู่');
  const img = await w.webContents.capturePage(r && r.width ? { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) } : undefined);
  const out = img.getSize().width > 1400 ? img.resize({ width: 1400 }) : img;
  return { mimeType: 'image/png', data: out.toPNG().toString('base64'), view: await rendererCommand('view') };
}

// ---------------- Claude (MCP) setup: local API on 127.0.0.1 + token, MCP script, Claude Desktop config ----------------
const claudeConfigFile = () => path.join(app.getPath('appData'), 'Claude', 'claude_desktop_config.json');   // mac: ~/Library/Application Support · win: %APPDATA%
function mcpEntry(): McpEntry {
  const script = path.join(app.getPath('userData'), 'claude', 'price-tracker-mcp.js');
  fs.mkdirSync(path.dirname(script), { recursive: true });
  fs.writeFileSync(script, fs.readFileSync(path.join(__dirname, 'price-tracker-mcp.js')));   // gen/main/price-tracker-mcp.js
  return { command: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: [script], env: { ELECTRON_RUN_AS_NODE: '1', PT_API_URL: `http://127.0.0.1:${settings.api.port}`, PT_API_TOKEN: settings.claude.token } };
}
function ensureClaudeApi(): void {
  const c = settings.claude; let changed = false;
  if (!c.enabled) { c.enabled = true; changed = true; }
  if (!c.token) { c.token = crypto.randomBytes(18).toString('base64url'); changed = true; }
  if (changed) { saveSettings(); restartApi(); }
}
// v2.7.0 put Claude's token in the API settings (and saving the settings form could switch it off again):
// adopt the token already written into Claude Desktop's config so the user doesn't have to set it up again
interface ClaudeDesktopConfig { mcpServers?: Record<string, McpEntry | undefined> }
const readClaudeConfig = (): ClaudeDesktopConfig => JSON.parse(fs.readFileSync(claudeConfigFile(), 'utf8')) as ClaudeDesktopConfig;
function adoptClaudeConfig(): void {
  if (settings.claude.enabled) return;
  try {
    const e = (readClaudeConfig().mcpServers || {})['price-tracker'];
    if (e && e.env && e.env.PT_API_TOKEN) {
      settings.claude = { enabled: true, token: e.env.PT_API_TOKEN };
      const port = +((e.env.PT_API_URL || '').split(':').pop() || 0); if (port && port !== settings.api.port && !settings.api.enabled) settings.api.port = port;
      saveSettings(); mcpEntry(); log.info('claude', 'ใช้การเชื่อมต่อ Claude Desktop เดิม');
    }
  } catch (_) { /* no Claude Desktop config */ }
}
handle('claude-setup', (_e, opts = {}) => {
  ensureClaudeApi();
  const entry = mcpEntry();
  const q = (s: unknown): string => `'${String(s).replace(/'/g, `'\\''`)}'`;
  const codeCmd = `claude mcp add price-tracker -s user -e ELECTRON_RUN_AS_NODE=1 -e PT_API_URL=${entry.env.PT_API_URL} -e PT_API_TOKEN=${entry.env.PT_API_TOKEN} -- ${q(entry.command)} ${q(entry.args[0])}`;
  const res: ClaudeSetupResult = { ok: true, entry, codeCmd, desktopConfig: claudeConfigFile(), wroteDesktop: false };
  if (opts.desktop) {
    const f = claudeConfigFile();
    let cfg: ClaudeDesktopConfig = {};
    try { if (fs.existsSync(f)) { cfg = JSON.parse(fs.readFileSync(f, 'utf8') || '{}') as ClaudeDesktopConfig; fs.copyFileSync(f, f + '.backup-' + Date.now()); } }
    catch (e) { return { ...res, ok: false, error: 'อ่านไฟล์ตั้งค่า Claude ไม่ได้: ' + errMsg(e) }; }
    cfg.mcpServers = { ...(cfg.mcpServers || {}), 'price-tracker': entry };
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(cfg, null, 2));
    res.wroteDesktop = true;
    log.info('claude', 'เพิ่ม Price Tracker ใน Claude Desktop แล้ว (' + f + ')');
  }
  return res;
});
handle('claude-disable', () => { settings.claude.enabled = false; saveSettings(); restartApi(); log.info('claude', 'ปิดการเข้าถึงของ Claude'); return true; });
handle('claude-status', () => {
  let desktop = false;
  try { desktop = !!(readClaudeConfig().mcpServers || {})['price-tracker']; } catch (_) { /* no config */ }
  return { api: settings.claude.enabled || settings.api.enabled, claude: settings.claude.enabled, port: settings.api.port, desktop, mac: process.platform === 'darwin', listening: api.listening() };
});
function restartApi(): void {
  const a = settings.api, c = settings.claude;
  // the server runs if the user enabled the API or Claude access; Claude's token is always accepted
  api.start({ ...a, enabled: !!(a.enabled || c.enabled), lan: !!(a.enabled && a.lan),
    tokens: [a.enabled ? a.token : null, c.enabled ? c.token : null].filter((t): t is string => t !== null), openNoToken: a.enabled && !a.token }, apiHooks);
}

// ---------------- phone link (remote channel): encrypted, same Wi-Fi, off by default ----------------
// "เชื่อมมือถือ": a paired phone uses the same MT5 account as this computer. Same sources as the local API (apiHooks): nothing is
// copied. The host secret key is stored only through the OS key store. Orders from the phone: hooks.trade below.
const remoteCrypto = {
  // on Linux without a keyring Electron falls back to a fixed password ('basic_text'): that is not protection, so treat it as unavailable
  available: () => { try { return safeStorage.isEncryptionAvailable() && !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text'); } catch (_) { return false; } },
  encrypt: (s: string) => safeStorage.encryptString(s),
  decrypt: (b: Buffer) => safeStorage.decryptString(b),
};
// candles for the phone: a HIST request on a slot of its own ('remote-<n>', not inclusive → no live SUB that would move the
// desktop chart), answered through the account hooks' chart callback (remoteHistDone) instead of going to the window
const remoteHist = new Map<string, { symbol: string; resolve(v: unknown): void; reject(e: Error): void; t: ReturnType<typeof setTimeout> }>();
const REMOTE_SLOTS = ['remote-1', 'remote-2', 'remote-3', 'remote-4'];   // a fixed pool: the bridge keeps a little state per slot name
function remoteHistDone(m: ChartMsg): void {
  const w = remoteHist.get(m.slot || ''); if (!w) return;
  const sym = (m.data as { symbol?: string } | undefined)?.symbol;
  if (m.type === 'chart' && sym && sym !== w.symbol) return;   // a late answer for an earlier request on this pooled slot
  remoteHist.delete(m.slot || ''); clearTimeout(w.t);
  if (m.type === 'chart') w.resolve(m.data); else w.reject(new Error(String((m.data as { message?: string } | undefined)?.message || 'MT5 ส่งแท่งเทียนไม่ได้')));
}
function remoteHistory(o: HistoryArgs): Promise<unknown> {
  const slot = REMOTE_SLOTS.find((x) => !remoteHist.has(x));
  if (!slot) return Promise.reject(new Error('busy'));
  if (!mt5.status().connected) return Promise.reject(new Error('MT5 บนคอมยังไม่ได้เชื่อมต่อ'));
  return new Promise((resolve, reject) => {
    remoteHist.set(slot, { symbol: o.symbol, resolve, reject, t: setTimeout(() => { remoteHist.delete(slot); reject(new Error('EA ไม่ตอบ (timeout)')); }, 15000) });
    requestChart({ symbol: o.symbol, candleType: o.candleType, limit: o.limit, to: o.to, slot });
  });
}
/** the trading switches as a phone sees them: "enabled" only while trading is on here AND phone orders are allowed */
const remoteTradeView = () => ({ ...settings.trading, enabled: settings.trading.enabled && settings.remote.allowTrade });
const remote = createRemote({
  store: createRemoteStore({ file: path.join(app.getPath('userData'), 'remote.json'), crypto: remoteCrypto }),
  wwwRoot: path.join(ROOT, 'www'),
  hooks: {
    quotes: () => apiHooks.quotes(),
    symbols: () => apiHooks.symbols(),
    status: () => apiHooks.status(),
    positions: () => (apiHooks.positions ? apiHooks.positions() : Promise.reject(new Error('no positions'))),
    deals: (from, to) => (apiHooks.deals ? apiHooks.deals(from, to) : Promise.reject(new Error('no deals'))),
    history: remoteHistory,
    tradeSettings: remoteTradeView,
    // Orders from a paired phone: refused unless "phone may send orders" is on; then exactly the desktop's gate (runTrade):
    // trading enabled + accepted rules, demo / live switch, re-validation against the account's own positions, exposure cap.
    // The phone shows the same confirmation window first (src/app/trading.ts, one-click is never used for the phone).
    trade: (req, deviceId) => runPhoneTrade(req, { allowPhone: settings.remote.enabled && settings.remote.allowTrade, device: deviceId, trading: settings.trading,
      accounts: enabledAccounts().map((a) => ({ id: a.id, nickname: a.nickname })), bridgeOf: (id) => bridges.get(id) }),
  },
});
function remoteStatus() { return { ...remote.status(settings.remote), allowTrade: settings.remote.allowTrade, webApp: fs.existsSync(path.join(ROOT, 'www', 'index.html')) }; }
function restartRemote(): Promise<boolean> { return remote.start(settings.remote); }
handle('remote-status', () => remoteStatus());
handle('remote-set', async (_e, patch) => {
  const r = settings.remote, was = { ...r };
  if (patch.port !== undefined) {
    const port = Math.floor(+patch.port), taken = [settings.api.port, ...settings.accounts.map((a) => a.port)];
    if (!(port >= 1024 && port <= 65535)) log.warn('remote', 'พอร์ตต้องอยู่ระหว่าง 1024-65535');
    else if (taken.includes(port)) log.warn('remote', `พอร์ต ${port} ถูกใช้โดย API หรือบัญชี MT5`);
    else r.port = port;
  }
  if (typeof patch.enabled === 'boolean') r.enabled = patch.enabled;
  if (typeof patch.allowTrade === 'boolean') r.allowTrade = patch.allowTrade;
  if (!r.enabled) r.allowTrade = false;   // switching the link off also switches phone orders off
  saveSettings();
  if (r.allowTrade !== was.allowTrade) log.warn('remote', `ออเดอร์จากมือถือ: ${r.allowTrade ? 'อนุญาต' : 'ไม่อนุญาต'}`);
  if (r.enabled !== was.enabled || r.port !== was.port) await restartRemote();
  return remoteStatus();
});
handle('remote-pair-start', async () => {
  // one button: turns the link on when it is off, then makes a fresh one-time code
  if (!settings.remote.enabled || !remote.listening()) { settings.remote.enabled = true; saveSettings(); await restartRemote(); }
  return remote.pairStart();
});
handle('remote-pair-cancel', () => { remote.cancelPair(); return remoteStatus(); });
handle('remote-revoke', (_e, id) => { remote.revoke(String(id)); return remoteStatus(); });
handle('remote-revoke-all', () => { remote.revokeAll(); return remoteStatus(); });

// ---------------- IPC ----------------
listen('add-symbol', (_e, s) => addSymbol(s));
listen('remove-symbol', (_e, s) => removeSymbol(s));
listen('set-tray', (_e, s) => { settings.traySymbol = s; saveSettings(); refreshTrayMenu(); updateTray(); sendStatus(); });
listen('toggle-csv', () => { settings.csv = !settings.csv; saveSettings(); refreshTrayMenu(); sendStatus(); log.info('csv', settings.csv ? 'เปิดบันทึก CSV' : 'ปิดบันทึก CSV'); });
listen('open-csv', () => { fs.mkdirSync(csvDir(), { recursive: true }); void shell.openPath(csvDir()); });
// "reconnect" (connect screen / settings): restart every MT5 link — the EAs reconnect within 3 s
listen('reload-trader', () => { log.info('mt5', 'ผู้ใช้สั่งเชื่อมต่อใหม่'); startMt5(); });
// a chart / widget may choose which MT5 account feeds it (default: the primary account)
listen('chart-request', (_e, o) => requestChart(o));
listen('set-source', (_e, src) => {
  if (src !== 'mt5' || src === settings.source) return;   // desktop: MT5 only (Demo is handled in the window)
  settings.source = 'mt5'; saveSettings(); state.quotes = {};
  log.info('source', 'แหล่งข้อมูล: MT5 (EA)');
  startMt5();
  sendStatus();
});
/** Save dialog attached to the main window when it exists. */
const showSave = (o: Electron.SaveDialogOptions): Promise<Electron.SaveDialogReturnValue> => (mainWin ? dialog.showSaveDialog(mainWin, o) : dialog.showSaveDialog(o));
const showOpen = (o: Electron.OpenDialogOptions): Promise<Electron.OpenDialogReturnValue> => (mainWin ? dialog.showOpenDialog(mainWin, o) : dialog.showOpenDialog(o));
handle('save-file', async (_e, o) => {
  const ext = String(o.ext || 'txt').replace(/[^\w]/g, '');
  const name = path.basename(String(o.defaultName || 'export.' + ext)).replace(/[\\/:*?"<>|]/g, '_');
  const r = await showSave({ title: String(o.title || ''), defaultPath: path.join(app.getPath('downloads'), name), filters: [{ name: String(o.filterName || ext), extensions: [ext] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, String(o.content ?? ''));
  return r.filePath;
});
handle('open-file', async (_e, o) => {
  const ext = String(o.ext || 'txt').replace(/[^\w]/g, '');
  const r = await showOpen({ title: String(o.title || ''), properties: ['openFile'], filters: [{ name: String(o.filterName || ext), extensions: [ext] }] });
  const f = !r.canceled && r.filePaths[0];
  if (!f) return null;
  if (fs.statSync(f).size > 20 * 1024 * 1024) throw new Error('ไฟล์ใหญ่เกิน 20 MB');
  return { name: path.basename(f), content: fs.readFileSync(f, 'utf8') };
});
handle('save-ea', async () => {
    const r = await showSave({ title: 'บันทึก EA สำหรับ MT5', defaultPath: path.join(app.getPath('downloads'), 'PriceTrackerBridge.mq5') });
  if (r.canceled || !r.filePath) return null;
  fs.copyFileSync(path.join(ROOT, 'mt5', 'PriceTrackerBridge.mq5'), r.filePath);
  shell.showItemInFolder(r.filePath);
  return r.filePath;
});
// ---------------- MT5 accounts: one TCP link (bridge) + one terminal per account ----------------
// Find MT5 "Experts" folders on this computer:
//  macOS: MetaTrader runs in a Wine bottle under ~/Library/Application Support/<bottle>/drive_c/…
//  Windows: %APPDATA%\MetaQuotes\Terminal\<id>\MQL5\Experts and Program Files installs
const mt5Bundles = (): string[] => ['/Applications/MetaTrader 5.app', path.join(app.getPath('home'), 'Applications', 'MetaTrader 5.app')].filter((b) => fs.existsSync(b));
const findMt5ExpertDirs = (): string[] => mt5mod.findExpertDirs({ home: app.getPath('home'), appData: app.getPath('appData'), platform: process.platform, env: process.env });
const bridges = new Map<string, Bridge>(), bridgePort = new Map<string, number>();
const accPositions: Record<string, PositionsSnapshot | null> = {};
const slotOwner: Record<string, string> = {};       // chart slot → account that feeds it (its live bars are the only ones shown)
const idle = mt5mod.createBridge('none');           // never started: "not connected" answers when no account is enabled
const acct = (id?: string | null): Mt5Account | undefined => settings.accounts.find((a) => a.id === id);
const enabledAccounts = (): Mt5Account[] => settings.accounts.filter((a) => a.enabled);
const isConn = (id: string): boolean => !!bridges.get(id)?.status().connected;
/** the account that feeds the watchlist and the charts that did not choose one: first enabled + connected, else first enabled */
const primary = (): Mt5Account | null => ACC.pickAccount(settings.accounts, isConn);
const bridgeOf = (id?: string | null): Bridge => { const a = ACC.pickAccount(settings.accounts, isConn, id); return (a && bridges.get(a.id)) || idle; };
const prim = (): Bridge => bridgeOf();
/** The primary account through the single-link API the rest of this file (journal, API, Claude) uses. */
const mt5 = {
  status: () => prim().status(),
  /** positions push on/off for EVERY account (per-account and "all accounts" views); returns the primary snapshot */
  positions: (on: boolean): PositionsSnapshot | null => { for (const b of bridges.values()) b.positions(on); return prim().getPositions(); },
  getPositions: () => prim().getPositions(),
  deals: (from: number, to = 0) => prim().deals(from, to),
  stop: (): void => { for (const b of bridges.values()) b.stop(); },
};
function watchAll(): void { for (const b of bridges.values()) b.watch(settings.symbols); }
function requestChart(o: ChartRequest): void {
  const a = ACC.pickAccount(settings.accounts, isConn, o.account);
  if (!a) return;
  slotOwner[o.slot || 'main'] = a.id;
  (bridges.get(a.id) || idle).request(o);
}

// which terminals are running (per account: matched by its portable folder) — checked only while an account is not connected
const RUN = { procs: [] as ACC.Proc[], at: 0 };
function listProcs(): Promise<ACC.Proc[]> {
  const [cmd, args] = IS_WIN
    ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Get-Process terminal64 -ErrorAction SilentlyContinue | ForEach-Object { '' + $_.Id + '|' + $_.Path }"]] as const
    : ['pgrep', ['-fl', 'terminal64']] as const;
  return new Promise((res) => {
    execFile(cmd, [...args], { encoding: 'utf8', timeout: 8000, windowsHide: true }, (_err, out) => res(ACC.parseProcs(String(out || ''))));   // pgrep exits 1 when nothing runs
  });
}
function listProcsSync(): ACC.Proc[] {
  try {
    return ACC.parseProcs(IS_WIN ? String(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "Get-Process terminal64 -ErrorAction SilentlyContinue | ForEach-Object { '' + $_.Id + '|' + $_.Path }"], { encoding: 'utf8', timeout: 6000, windowsHide: true }))
      : String(execFileSync('pgrep', ['-fl', 'terminal64'], { encoding: 'utf8', timeout: 4000 })));
  } catch (_) { return []; }
}
function accountStatuses(): AccountStatus[] {
  const run = ACC.runningFor(settings.accounts, RUN.procs, process.platform), p = primary()?.id;
  return settings.accounts.map((a) => {
    const b = bridges.get(a.id), s = (b || idle).status(), l = b ? b.link() : { backoffUntil: 0, lostAt: 0 };
    const state = ACC.connState({ enabled: a.enabled, connected: s.connected, eaBuild: s.eaBuild, bundled: EA_BUNDLED, backoffUntil: l.backoffUntil, lostAt: l.lostAt,
      running: RUN.at ? run[a.id] != null : null, now: Date.now() });
    return { ...s, port: a.port, id: a.id, nickname: a.nickname, enabled: a.enabled, autoLaunch: a.autoLaunch, mt5Folder: a.mt5Folder, state, primary: a.id === p, py: pyMode(a) };
  });
}
let accountsT: ReturnType<typeof setTimeout> | undefined;
function sendAccounts(): void {
  if (accountsT) return;
  accountsT = setTimeout(() => { accountsT = undefined; const v = { list: accountStatuses(), positions: { ...accPositions } }; send('accounts', v); api.broadcast('accounts', v); }, 100);
}

/** MQL5/Experts of an account: its portable folder, or (account without a folder) the MT5 found on this computer
 *  that no other account uses. */
function expertsDirsOf(a: Mt5Account): string[] {
  if (a.mt5Folder) { const d = path.join(a.mt5Folder, 'MQL5', 'Experts'); try { fs.mkdirSync(d, { recursive: true }); } catch (_) { /* reported by the caller */ } return [d]; }
  const others = settings.accounts.filter((x) => x.mt5Folder).map((x) => path.resolve(x.mt5Folder).toLowerCase() + path.sep);
  return findMt5ExpertDirs().filter((d) => !others.some((o) => (path.resolve(d).toLowerCase() + path.sep).startsWith(o)));
}
/** planLaunch for one account: its folder + a per-account ini whose EA preset sets the EA port input. */
function planFor(a: Mt5Account, o: { symbol?: string; period?: string } = {}): LaunchPlan | null {
  const dir = expertsDirsOf(a)[0]; if (!dir) return null;
  return mt5mod.planLaunch({ expertsDir: dir, platform: process.platform, appBundles: mt5Bundles(), symbol: o.symbol, period: o.period || 'M5', account: a, wine: settings.mt5.wine || null });
}
function writeStartFiles(plan: LaunchPlan): void {
  fs.mkdirSync(path.dirname(plan.iniPath), { recursive: true }); fs.writeFileSync(plan.iniPath, plan.ini);
  if (plan.preset) { fs.mkdirSync(path.dirname(plan.preset.path), { recursive: true }); fs.writeFileSync(plan.preset.path, plan.preset.bytes); }
}
const chartSymbol = (id?: string): string | undefined => (bridgeOf(id).status().symbols.find((x) => /^XAUUSD/i.test(x)));

handle('mt5-install-ea', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'mt5', 'PriceTrackerBridge.mq5'));
  const dirs = [...new Set([...findMt5ExpertDirs(), ...settings.accounts.flatMap((a) => (a.mt5Folder ? expertsDirsOf(a) : []))])], done: string[] = [], failed: string[] = [];
  for (const d of dirs) { try { fs.writeFileSync(path.join(d, 'PriceTrackerBridge.mq5'), src); done.push(d); } catch (e) { failed.push(d + ': ' + errMsg(e)); } }
  log.info('mt5', done.length ? 'ติดตั้ง EA ลง MT5: ' + done.join(' | ') : 'ไม่พบโฟลเดอร์ MT5 ในเครื่อง', failed.length ? failed : undefined);
  if (done[0]) shell.showItemInFolder(path.join(done[0], 'PriceTrackerBridge.mq5'));
  return { installed: done, failed };
});
/** Run MetaEditor's command-line compile; the result is read from its log by the caller. */
function compileEA(plan: LaunchPlan, env: NodeJS.ProcessEnv): Promise<number | null> {
  const c = plan.compile; if (!c) return Promise.resolve(null);
  return new Promise<number | null>((res) => { const p = spawn(c.cmd, c.args, { env }); const t = setTimeout(() => { try { p.kill(); } catch (_) { /* gone */ } res(-1); }, 90000); p.on('error', () => { clearTimeout(t); res(-2); }); p.on('exit', (code) => { clearTimeout(t); res(code); }); });
}
// One-click: copy the EA, compile it with MetaEditor, then start MT5 (of one account) with the EA already on a chart.
handle('mt5-launch', (_e, opt = {}) => launchWithEA(opt));
async function launchWithEA(opt: Mt5LaunchOptions = {}): Promise<StepsResult> {
  const steps: Step[] = [], ok = (t: string): void => { steps.push({ ok: true, t }); }, bad = (t: string): void => { steps.push({ ok: false, t }); };
  const a = acct(opt.account) || primary();
  if (!a) { bad('ยังไม่มีบัญชี MT5 ในแอป'); return { ok: false, steps }; }
  if (pyMode(a)) {
    RUN.procs = await listProcs(); RUN.at = Date.now();
    if (RUN.procs.some((x) => /pt_bridge\.py/i.test(x.cmd))) { ok('ตัวเชื่อม MT5 (Python) ทำงานอยู่แล้ว'); return { ok: true, steps }; }
    if (startBridge(a)) { ok(`กำลังเปิดตัวเชื่อม MT5 (Python) — ไม่ต้องติด EA (พอร์ต ${a.port})…`); return { ok: true, steps }; }
    bad('เปิดตัวเชื่อม MT5 (Python) ไม่ได้ — ดูแท็บ Log'); return { ok: false, steps };
  }
  const dir = expertsDirsOf(a)[0];
  if (!dir) { bad('ไม่พบ MT5 ในเครื่อง — ติดตั้ง MT5 แล้วเปิดโปรแกรม 1 ครั้งก่อน'); return { ok: false, steps }; }
  try { fs.writeFileSync(path.join(dir, 'PriceTrackerBridge.mq5'), fs.readFileSync(path.join(ROOT, 'mt5', 'PriceTrackerBridge.mq5'))); ok('คัดลอก EA ลง MT5 แล้ว'); }
  catch (e) { bad('คัดลอก EA ไม่ได้: ' + errMsg(e)); return { ok: false, steps }; }
  const plan = planFor(a, { symbol: opt.symbol || chartSymbol(a.id), period: opt.period || 'M5' });
  log.info('mt5', 'แผนเปิด MT5 · ' + a.nickname, plan && { launch: plan.launch, compile: plan.compile, missing: plan.missing, iniPath: plan.iniPath, port: a.port });
  const launch = plan && !plan.missing ? plan.launch : undefined;
  if (!plan || !launch) { bad('หาโปรแกรม MT5 (' + ((plan && plan.missing) || 'terminal64.exe') + ') ไม่เจอ — เปิด MT5 เองแล้วลาก EA ลงกราฟ'); return { ok: false, steps, manual: true }; }
  RUN.procs = await listProcs(); RUN.at = Date.now();
  const running = ACC.runningFor(settings.accounts, RUN.procs, process.platform)[a.id] != null;
  if (running && !opt.force) { bad(`MT5 ของ "${a.nickname}" เปิดอยู่ — ปิด MT5 นั้นก่อน (${IS_MAC ? 'Cmd+Q' : 'Alt+F4'}) แล้วกดใหม่ ให้ MT5 เปิดพร้อม EA`); return { ok: false, steps, running: true }; }
  const env = { ...process.env, ...plan.env };
  if (plan.compile) {
    const code = await compileEA(plan, env);
    let logTxt = ''; try { logTxt = fs.readFileSync(path.join(dir, 'PriceTrackerBridge.log'), 'utf16le'); } catch (_) { /* no log */ }
    const m = logTxt.match(/(\d+)\s+errors?,\s*(\d+)\s+warnings?/i), ex5 = fs.existsSync(path.join(dir, 'PriceTrackerBridge.ex5'));
    log.info('mt5', 'compile EA', { code, result: m ? m[0] : null });
    if (m && +(m[1] || 0) > 0) { bad('compile ไม่ผ่าน: ' + m[0] + ' — ดูรายละเอียดใน Log'); log.warn('mt5', 'compile log', logTxt.slice(-3000)); return { ok: false, steps }; }
    if (ex5) ok('compile EA แล้ว' + (m ? ` (${m[0]})` : '')); else bad('ยังไม่เห็นไฟล์ .ex5 — MT5 จะ compile ให้ตอนเปิด หรือเปิด MetaEditor แล้วกด F7');
  }
  try { writeStartFiles(plan); } catch (e) { bad('เขียนไฟล์ตั้งค่าไม่ได้: ' + errMsg(e)); return { ok: false, steps }; }
  // macOS: in front (the user may have to log in) but inside the app's one Wine desktop window, like auto-launch
  const c = IS_MAC ? mt5Auto.startCmd(plan as LaunchPlan & { launch: NonNullable<LaunchPlan['launch']> }, process.platform, { withEA: true, min: false, desktop: settings.mt5.macDesktop !== false }) : { cmd: launch.cmd, args: launch.args };
  try { const p = spawn(c.cmd, c.args, { env, detached: true, stdio: 'ignore' }); p.unref(); autoOf(a.id).launchedByApp = true; ok(`กำลังเปิด MT5 พร้อม EA (พอร์ต ${a.port})…`); }
  catch (e) { bad('เปิด MT5 ไม่ได้: ' + errMsg(e)); return { ok: false, steps }; }
  return { ok: true, steps };
}
// ---------------- macOS: the app's own Wine + MT5 (no MetaTrader 5.app needed) — see mt5-bottle.ts ----------------
let bottleBusy = false;
const bp = (): bottle.BottlePaths => bottle.bottlePaths(app.getPath('userData'));
/** This account runs the app's own MT5 through the Python bridge (mt5/pt_bridge.py) instead of the EA. */
function pyMode(a: Mt5Account): boolean {
  if (!IS_MAC || settings.mt5.pyBridge === false || !bottle.isFile(settings.mt5.wine) || !a.mt5Folder) return false;
  // the app's MT5 (account #1) or a copy of it for another account (drive_c/MT5-Accounts/<id>): any terminal inside our bottle
  const p = bp(); return !!bottle.winPath(p, a.mt5Folder) && bottle.isFile(path.join(a.mt5Folder, 'terminal64.exe')) && bottle.pyReady(p);
}
/** this account's processes in the bottle (macOS pids): its Python bridge (by port) and its terminal (by folder) */
function pyProcs(a: Mt5Account, procs: ACC.Proc[] = listProcsSync()): { bridge: number[]; terminal: number[] } {
  const port = new RegExp('--port\\s+' + a.port + '(\\s|$)'), key = ACC.terminalKey(a.mt5Folder, process.platform);
  const norm = (c: string): string => c.toLowerCase().replace(/\//g, '\\').replace(/\\+/g, '\\');
  return { bridge: procs.filter((x) => /pt_bridge\.py/i.test(x.cmd) && port.test(x.cmd)).map((x) => x.pid),
    terminal: procs.filter((x) => !/pt_bridge\.py/i.test(x.cmd) && !!key && norm(x.cmd).includes(key)).map((x) => x.pid) };
}
const killPids = (pids: number[], sig: NodeJS.Signals = 'SIGKILL'): void => { for (const pid of pids) { try { process.kill(pid, sig); } catch (_) { /* gone */ } } };
/** stop only THIS account's bridge (other accounts keep theirs) */
const stopBridge = (a: Mt5Account): void => killPids(pyProcs(a).bridge);
/** A bridge started by an older app version keeps running after an update: stop it (only python in OUR bottle), and
 *  auto-launch starts the bundled script again. */
function restartOldBridge(info: Mt5Info, accId: string): void {
  if ((info.pyv || 0) >= bottle.PY_BRIDGE_VERSION || !bottle.isFile(settings.mt5.wine)) return;
  log.info('mt5', `ตัวเชื่อม Python รุ่นเก่า (v${info.pyv || 1}) — เปิดตัวใหม่ (v${bottle.PY_BRIDGE_VERSION})`);
  const s = autoOf(accId); s.tries = []; s.gaveUp = false;
  const a = acct(accId); if (a) stopBridge(a);
}
/** A bridge process that runs but never links to the app (an older script waiting on a terminal with no account,
 *  or a hung one) is stopped after 2 minutes; auto-launch then starts the bundled script again. */
function watchBridge(a: Mt5Account, running: boolean): void {
  const s = autoOf(a.id), linked = !!bridges.get(a.id)?.status().linked, now = Date.now();
  if (!running || linked) { s.stuckSince = undefined; return; }
  if (!s.stuckSince) { s.stuckSince = now; return; }
  if (now - s.stuckSince < 120000 || (s.killedAt && now - s.killedAt < 300000) || !bottle.isFile(settings.mt5.wine)) return;
  s.killedAt = now; s.stuckSince = undefined; s.tries = []; s.gaveUp = false;
  log.warn('mt5', `ตัวเชื่อม MT5 (Python) ของ "${a.nickname}" ไม่ตอบ 2 นาที — เปิดใหม่`);
  stopBridge(a);
}
/** Start the Python bridge for one account: it starts (and hides) the terminal itself and links to the app's port. */
function startBridge(a: Mt5Account): boolean {
  const p = bp(), s = autoOf(a.id), wine = settings.mt5.wine as string;
  try { fs.copyFileSync(path.join(ROOT, 'mt5', 'pt_bridge.py'), p.bridge); } catch (e) { log.warn('mt5', 'คัดลอกตัวเชื่อม Python ไม่ได้: ' + errMsg(e)); return false; }
  const args = bottle.bridgeArgs(p, { port: a.port, hide: settings.mt5.macDesktop !== false, dir: a.mt5Folder });
  try { if (bottle.setAlgoTrading(a.mt5Folder)) log.info('mt5', `เปิด Algo Trading ใน MT5 ของ "${a.nickname}" (ให้ส่งออเดอร์จากแอปได้เมื่อเปิดใช้ในตั้งค่า)`); } catch (e) { log.warn('mt5', 'ตั้ง Algo Trading ไม่ได้: ' + errMsg(e)); }
  s.tries.push(Date.now()); s.launching = true; s.launchedByApp = true;
  log.info('mt5', `เปิดตัวเชื่อม MT5 (Python) "${a.nickname}" (พอร์ต ${a.port})`, { cmd: wine, args });
  try { const c = spawn(wine, args, { env: { ...process.env, ...bottle.wineEnv(p) }, detached: true, stdio: 'ignore' }); c.on('error', (e) => log.warn('mt5', 'เปิดตัวเชื่อม Python ไม่ได้: ' + e.message)); c.unref(); }
  catch (e) { log.warn('mt5', 'เปิดตัวเชื่อม Python ไม่ได้: ' + errMsg(e)); return false; }
  clearTimeout(s.t); s.t = setTimeout(() => { s.launching = false; }, 90000);          // python + terminal under wine: up to ~60 s on first start
  send('mt5-auto', { state: 'launching' });
  return true;
}
async function downloadTo(url: string, file: string, progress: (got: number, total: number) => void): Promise<void> {
  const r = await enet.fetch(url, { redirect: 'follow' });
  if (!r.ok || !r.body) throw new Error('HTTP ' + r.status);
  const total = +(r.headers.get('content-length') || 0);
  let got = 0;
  await new Promise<void>((res, rej) => {
    const out = fs.createWriteStream(file);
    const src = Readable.fromWeb(r.body as any);
    src.on('data', (b: Buffer) => { got += b.length; progress(got, total); });
    src.on('error', rej); out.on('error', rej); out.on('finish', () => res());
    src.pipe(out);
  });
}
const bottleDeps: bottle.SetupDeps = {
  download: downloadTo,
  run: (cmd, args, env, timeoutMs) => new Promise((res) => {
    let done = false, t: ReturnType<typeof setTimeout> | undefined;
    const fin = (r: bottle.RunResult): void => { if (done) return; done = true; if (t) clearTimeout(t); res(r); };
    const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: 'ignore' });
    if (timeoutMs) t = setTimeout(() => { try { p.kill(); } catch (_) { /* gone */ } fin({ code: null, timedOut: true }); }, timeoutMs);
    p.on('error', () => fin({ code: -2 })); p.on('exit', (code) => fin({ code }));
  }),
  start: (cmd, args, env) => { const p = spawn(cmd, args, { env: { ...process.env, ...env }, detached: true, stdio: 'ignore' }); p.on('error', (e) => log.warn('mt5', 'เปิดโปรแกรมไม่ได้: ' + e.message)); p.unref(); },
  progress: (t) => { log.info('mt5', 'MT5 ในแอป: ' + t); send('mt5-auto', { state: 'setup', text: t }); },
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};
handle('mt5-bottle-setup', async () => {
  if (!IS_MAC) return { ok: false, steps: [{ ok: false, t: 'ใช้ได้เฉพาะบน Mac — บน Windows ติดตั้ง MT5 ตามปกติ' }] };
  if (bottleBusy) return { ok: false, steps: [{ ok: false, t: 'กำลังติดตั้งอยู่แล้ว' }] };
  bottleBusy = true;
  try {
    const r = await bottle.runSetup({ userData: app.getPath('userData'), arch: process.arch, wine: settings.mt5.wine, deps: bottleDeps });
    if (!r.ok || !r.wine || !r.installDir) return { ok: false, steps: r.steps };
    settings.mt5.wine = r.wine; settings.mt5.bottle = r.prefix; settings.mt5.pyBridge = true;
    // account #1 (or the primary one) now runs the app's own MT5; a fresh MT5 has no EA on a chart yet
    const a = primary() || settings.accounts[0];
    if (a && a.mt5Folder !== r.installDir) {
      settings.accounts = settings.accounts.map((x) => (x.id === a.id ? { ...x, mt5Folder: r.installDir as string, autoLaunch: true, eaSeen: false } : x));
      log.info('mt5', `บัญชี "${a.nickname}" ใช้ MT5 ในแอปแล้ว: ${r.installDir}`);
    }
    saveSettings(); sendAccounts();
    if (!a) return { ok: true, steps: r.steps };
    const l = await launchWithEA({ account: a.id, force: true });
    const first = !pyMode(settings.accounts.find((x) => x.id === a.id) as Mt5Account)
      ? 'login บัญชีโบรกเกอร์ในหน้าต่าง MT5 ที่เปิดขึ้นมา (ครั้งแรกครั้งเดียว) — หลังจากนั้นแอปเปิด/ซ่อน MT5 ให้เอง'
      : 'ขั้นต่อไป: login บัญชีโบรกเกอร์ในหน้าแรก หรือ Settings → บัญชี MT5 (ครั้งเดียว) — หลังจากนั้นแอปเปิด MT5 แบบซ่อนให้เอง';
    return { ok: l.ok, steps: [...r.steps, ...l.steps, ...(l.ok ? [{ ok: true, t: first }] : [])] };
  } catch (e) { return { ok: false, steps: [{ ok: false, t: 'ติดตั้งไม่สำเร็จ: ' + errMsg(e) }] }; }
  finally { bottleBusy = false; }
});
const rememberServer = (s?: string | null): void => {
  const v = String(s || '').trim(); if (!v) return;
  const list = settings.mt5.servers || [];
  if (!list.includes(v)) { settings.mt5.servers = [v, ...list].slice(0, 30); saveSettings(); }
};
/** MT5's own error text → what to do, in Thai (the code/text stay in the log) */
function loginMessage(r: { ok: boolean; code?: number; msg?: string }): string {
  if (r.ok) return 'login สำเร็จ';
  const m = String(r.msg || '');
  if (r.code === -6 || /authori[sz]ation failed/i.test(m)) return 'login ไม่ผ่าน — เลขบัญชี รหัสผ่าน หรือชื่อ server ไม่ถูกต้อง (ชื่อ server ดูได้จากอีเมลเปิดบัญชี หรือแอป MT5 บนมือถือ)';
  if (r.code === -10005 || /timeout/i.test(m)) return 'MT5 ไม่ตอบ — ลองใหม่อีกครั้ง หรือกดแสดงหน้าต่าง MT5 ดูว่าค้างอยู่ไหม';
  return 'login ไม่ผ่าน: ' + (m || 'ไม่ทราบสาเหตุ') + (r.code != null ? ` (${r.code})` : '');
}
/** accounts the app's MT5 logged in to (no passwords): newest first, at most 20 */
function rememberAccount(login: unknown, server: unknown, company?: string | null): void {
  const n = Number(login), s = String(server || '').trim(); if (!n || !s) return;
  const list = (settings.mt5.known || []).filter((k) => !(k.login === n && k.server === s));
  settings.mt5.known = [{ login: n, server: s, ...(company ? { company } : {}), at: Date.now(), saved: true }, ...list].slice(0, 20);
  rememberServer(s); saveSettings();
}
/** wait until the account's bridge is on the line (first start: Wine + MT5 + Python can take a minute) */
async function linkedBridge(a: Mt5Account, ms = 180000): Promise<Bridge | null> {
  const until = Date.now() + ms;
  for (;;) {
    const b = bridges.get(a.id);
    if (b && b.status().linked) return b;
    if (Date.now() > until) return null;
    await new Promise((r) => setTimeout(r, 1000));
  }
}
async function loginVia(a: Mt5Account, o: { login: string; server: string; password: string }): Promise<{ ok: boolean; msg: string; needPassword?: boolean }> {
  const b = await linkedBridge(a);
  if (!b) return { ok: false, msg: 'ตัวเชื่อม MT5 ยังไม่พร้อม — ถ้าเพิ่งติดตั้ง รออีกครู่แล้วลองใหม่ (ดูความคืบหน้าในแท็บ Log)' };
  try {
    const r = await b.login(o);
    log.info('mt5', `login "${a.nickname}" #${o.login} @ ${o.server}${o.password ? '' : ' (รหัสที่ MT5 จำไว้)'}: ${r.ok ? 'สำเร็จ' : 'ไม่ผ่าน'}`, r.ok ? undefined : { code: r.code, msg: r.msg });
    if (r.ok) { rememberAccount(r.login || o.login, r.server || o.server, r.company); return { ok: true, msg: 'login สำเร็จ' }; }
    if (!o.password) {
      // MT5 did not have (or no longer has) this account's password: mark it and ask for it
      settings.mt5.known = (settings.mt5.known || []).map((k) => (String(k.login) === String(o.login) && k.server === o.server ? { ...k, saved: false } : k)); saveSettings();
      return { ok: false, needPassword: true, msg: 'MT5 ไม่ได้จำรหัสผ่านของบัญชีนี้ — กรอกรหัสผ่านอีกครั้ง' };
    }
    return { ok: false, msg: loginMessage(r) };
  } catch (e) { return { ok: false, msg: errMsg(e) }; }
}
handle('mt5-login', async (_e, o) => {
  const a = acct(o && o.account) || primary();
  if (!a) return { ok: false, msg: 'ยังไม่มีบัญชี MT5 ในแอป' };
  if (!String(o.password || '')) return { ok: false, msg: 'ใส่รหัสผ่าน' };
  return loginVia(a, { login: String(o.login || '').trim(), server: String(o.server || '').trim(), password: String(o.password) });
});
handle('mt5-known', () => [...(settings.mt5.known || [])].sort((x, y) => y.at - x.at));
handle('mt5-switch', async (_e, o) => {
  const a = acct(o && o.account) || primary();
  if (!a) return { ok: false, msg: 'ยังไม่มีบัญชี MT5 ในแอป' };
  return loginVia(a, { login: String(o.login || '').trim(), server: String(o.server || '').trim(), password: '' });
});
handle('mt5-logout', async (_e, o) => {
  const a = acct(o && o.account) || primary();
  if (!a || !pyMode(a)) return { ok: false, msg: 'ออกจากระบบได้เฉพาะ MT5 ในแอป' };
  const s = autoOf(a.id); s.launching = true;                    // keep auto-launch away until MT5 has forgotten the accounts
  try {
    // only THIS account's bridge + terminal: other accounts keep running
    bridges.get(a.id)?.quit();
    await new Promise((r) => setTimeout(r, 1500));
    stopBridge(a); killPids(pyProcs(a).terminal, 'SIGTERM');
    for (let i = 0; i < 15 && pyProcs(a).terminal.length; i++) await new Promise((r) => setTimeout(r, 1000));
    const left = pyProcs(a); killPids([...left.terminal, ...left.bridge]);
    // MT5 keeps every saved account + password in Config/accounts.dat: removing it is the only way to make it forget
    for (const f of [path.join(a.mt5Folder, 'Config', 'accounts.dat'), path.join(a.mt5Folder, 'config', 'accounts.dat')]) { try { fs.rmSync(f, { force: true }); } catch (_) { /* not there */ } }
    settings.mt5.known = (settings.mt5.known || []).map((k) => ({ ...k, saved: false })); saveSettings();
    log.info('mt5', `ออกจากระบบ "${a.nickname}" แล้ว — MT5 ในแอปลืมบัญชีและรหัสผ่านที่จำไว้`);
    return { ok: true, msg: 'ออกจากระบบแล้ว — MT5 ลืมรหัสผ่านที่จำไว้ทั้งหมด' };
  } catch (e) { return { ok: false, msg: 'ออกจากระบบไม่สำเร็จ: ' + errMsg(e) }; }
  finally { s.launching = false; s.tries = []; s.gaveUp = false; AUTO.started = Date.now() - 5000; sendAccounts(); }
});
let updating = false;
handle('app-update', async () => {
  if (updating) return { ok: false, msg: 'กำลังอัปเดตอยู่' };
  updating = true;
  try {
    const ctx: appUpd.UpdateCtx = { version: app.getVersion(), platform: process.platform, arch: process.arch, exe: app.getPath('exe'), pid: process.pid,
      dir: path.join(app.getPath('userData'), 'updates'), portable: !!process.env.PORTABLE_EXECUTABLE_DIR };
    const r = await appUpd.install(ctx, {
      fetchJson: async (url) => { const x = await enet.fetch(url, { headers: { 'User-Agent': 'PriceTracker/' + app.getVersion(), Accept: 'application/vnd.github+json' } }); if (!x.ok) throw new Error('GitHub HTTP ' + x.status); return x.json(); },
      download: downloadTo,
      run: (cmd, args) => new Promise((res) => { const c = spawn(cmd, args, { stdio: 'ignore' }); c.on('exit', (code) => res(code)); c.on('error', () => res(null)); }),
      spawnDetached: (cmd, args) => { spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref(); },
      log: (lv, m) => (lv === 'warn' ? log.warn('update', m) : log.info('update', m)),
    }, (pct, msg) => send('app-update', { pct, msg }));
    if (r.ok) { setTimeout(() => { quitting = true; app.quit(); }, 800); return { ok: true, msg: r.msg }; }
    return r;
  } catch (e) { log.warn('update', 'อัปเดตแอปไม่สำเร็จ: ' + errMsg(e)); return { ok: false, msg: 'อัปเดตไม่สำเร็จ: ' + errMsg(e) }; }
  finally { updating = false; }
});
handle('mt5-show', (_e, o) => { const a = acct(o && o.account) || primary(); const b = a && bridges.get(a.id); return !!(b && b.show(!!(o && o.on))); });
handle('mt5-servers', () => [...new Set([...(settings.mt5.servers || []), ...settings.accounts.map((a) => bridges.get(a.id)?.info()?.server || '').filter(Boolean)])]);
handle('mt5-bottle-status', () => {
  const p = bottle.bottlePaths(app.getPath('userData'));
  return { mac: IS_MAC, wine: bottle.isFile(settings.mt5.wine) ? settings.mt5.wine as string : null, prefix: bottle.prefixReady(p) ? p.prefix : null,
    installed: bottle.isFile(p.terminal), installDir: p.installDir, busy: bottleBusy,
    inUse: settings.accounts.some((a) => a.mt5Folder === p.installDir) };
});
// External sites shown inside the app (their own pages, nothing copied): currently Forex Factory.
const SITE_HOSTS = /^(www\.)?forexfactory\.com$/i;
let siteWin: BrowserWindow | null = null;
handle('open-site', (_e, url) => {
  let u: URL; try { u = new URL(url); } catch (_) { return false; }
  if (u.protocol !== 'https:' || !SITE_HOSTS.test(u.hostname)) { void shell.openExternal(u.href); return 'external'; }
  if (siteWin && !siteWin.isDestroyed()) { void siteWin.loadURL(u.href); siteWin.show(); siteWin.focus(); return true; }
  const b = settings.siteBounds || { width: 1280, height: 860 };
  const win = new BrowserWindow({ ...b, minWidth: 700, minHeight: 500, title: 'Forex Factory', backgroundColor: '#ffffff', autoHideMenuBar: true,
    webPreferences: { partition: 'persist:sites', contextIsolation: true, sandbox: true } });
  siteWin = win;
  // stay on the allowed site; anything else (ads, other sites) opens in the normal browser
  const keep = (to: string): boolean => { try { const h = new URL(to); return h.protocol === 'https:' && SITE_HOSTS.test(h.hostname); } catch (_) { return false; } };
  win.webContents.setWindowOpenHandler(({ url: to }) => { if (keep(to)) void win.loadURL(to); else if (/^https?:/.test(to)) void shell.openExternal(to); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (ev, to) => { if (!keep(to)) { ev.preventDefault(); if (/^https?:/.test(to)) void shell.openExternal(to); } });
  win.on('close', () => { settings.siteBounds = win.getBounds(); saveSettings(); });
  win.on('closed', () => { siteWin = null; });
  void win.loadURL(u.href);
  log.info('ui', 'เปิด ' + u.hostname);
  return true;
});
handle('mt5-positions', (_e, on) => mt5.positions(on));
/** App drawings → the PTD_* objects on the MT5 charts of the chosen account(s). Chart objects only: nothing here can trade. */
handle('mt5-draw', async (_e, op) => {
  const want = op && typeof op.account === 'string' && op.account ? op.account : '';
  const targets = enabledAccounts().filter((a) => !want || a.id === want);
  const sym = typeof op?.symbol === 'string' ? op.symbol.slice(0, 40) : '';
  const objs = op?.op === 'sync' ? sanitizeObjs(op.objs) : [];
  const accounts = await Promise.all(targets.map(async (a): Promise<DrawAccountResult> => {
    const b = bridges.get(a.id), base = { id: a.id, nickname: a.nickname };
    if (!b) return { ...base, ok: false, error: 'ไม่ได้เชื่อมต่อ' };
    try {
      if (op?.op === 'sync') { if (!sym) throw new Error('ไม่มี symbol'); return { ...base, ok: true, ...(await b.drawSync(sym, objs, !!op.force)) }; }
      if (op?.op === 'clear') return { ...base, ok: true, ...(await b.drawClear(sym || undefined)) };
      throw new Error('คำสั่งไม่ถูกต้อง');
    } catch (e) { return { ...base, ok: false, error: errMsg(e) }; }
  }));
  return { accounts };
});
/** Orders → the MT5 account(s) named in the request. Gated and re-validated in runTrade (trade-run.ts): off by default, demo first, real accounts need their own switch. */
// Design decision: the confirmation window and the typed LIVE word are enforced in the renderer only (sandboxed, local app). Main re-validates every order and
// enforces the gate (trading on, terms accepted, live switch, account type) but does not verify that a confirmation happened.
handle('mt5-trade', (_e, req) => runTrade(req, { trading: settings.trading, accounts: enabledAccounts().map((a) => ({ id: a.id, nickname: a.nickname })), bridgeOf: (id) => bridges.get(id) }));
/** trading switches: no argument = read. Rules: `enabled` needs the current rules accepted; `live` can only be on while `enabled` is on;
 *  turning `enabled` off also turns `live` off; a new rules version switches everything off until it is accepted again. */
handle('trade-settings', (_e, patch) => {
  if (patch && typeof patch === 'object') {
    const was = settings.trading, terms = patch.acceptTerms === true ? TERMS_VERSION : was.terms === TERMS_VERSION ? TERMS_VERSION : 0;
    const enabled = terms === TERMS_VERSION && (typeof patch.enabled === 'boolean' ? patch.enabled : was.enabled);
    const live = enabled && (typeof patch.live === 'boolean' ? patch.live : was.live);
    const mx = typeof patch.maxExposure === 'number' && Number.isFinite(patch.maxExposure) ? (patch.maxExposure > 0 && patch.maxExposure < 1e6 ? patch.maxExposure : 0) : was.maxExposure;
    if (enabled !== was.enabled || live !== was.live || terms !== was.terms || mx !== was.maxExposure) {
      settings.trading = { enabled, live, terms, maxExposure: mx }; saveSettings();
      log.warn('trade', `การส่งออเดอร์: ${enabled ? 'เปิด' : 'ปิด'}${enabled ? ' · บัญชีจริง ' + (live ? 'เปิด' : 'ปิด') : ''}${terms !== was.terms ? ' · ยอมรับข้อกำหนด v' + terms : ''}${mx ? ' · วงเงินรวม ' + mx + ' lot' : ''}`);
    }
  }
  return { ...settings.trading };
});
handle('mt5-deals', (_e, from, to, account) => (account ? bridgeOf(account) : prim()).deals(from, to));
handle('mt5-symbols', (_e, account) => bridgeOf(account).symbols());
handle('mt5-ea-source', () => fs.readFileSync(path.join(ROOT, 'mt5', 'PriceTrackerBridge.mq5'), 'utf8'));
// the hooks of the primary account (watchlist quotes, positions push, journal); every account gets its own link
let primaryHooks: Mt5Hooks | null = null, lastPrimary: string | null = null, ctxAcc: string | null = null;
function markSeen(id: string): void {
  const a = acct(id);
  if (a && !a.eaSeen) { settings.accounts = ACC.updateAccount(settings.accounts, id, { eaSeen: true }); saveSettings(); }
  if (id === settings.accounts[0]?.id && !settings.mt5.eaSeen) { settings.mt5.eaSeen = true; saveSettings(); }
}
function primaryChanged(): void {
  const p = primary()?.id ?? null;
  if (p === lastPrimary) return;
  lastPrimary = p; state.quotes = {};
  if (p) log.info('mt5', 'บัญชีหลัก (ราคาใน watchlist): ' + (acct(p)?.nickname || p));
  const snap = prim().getPositions(); send('positions', snap); api.broadcast('positions', snap); send('journal-changed', null);
}
/** Hooks of one account's link: the primary account goes through `primaryHooks`, the others only feed their own
 *  journal, positions and status. Chart data of a slot comes only from the account that slot asked. */
function hooksFor(id: string): Mt5Hooks {
  const isPrim = (): boolean => (lastPrimary ?? primary()?.id) === id;
  const as = (f: () => void): void => { const prev = ctxAcc; ctxAcc = id; try { f(); } finally { ctxAcc = prev; } };
  return {
    symbols: () => settings.symbols,
    quote: (q) => { if (isPrim() && primaryHooks) primaryHooks.quote(q); },
    chart: (m) => { if (m.slot && remoteHist.has(m.slot)) { remoteHistDone(m); return; } if ((slotOwner[m.slot || 'main'] || lastPrimary) === id) send('chart', { ...m, acc: id }); },
    status: () => { primaryChanged(); state.connected = mt5.status().connected; state.loggedIn = state.connected; sendStatus(); sendAccounts(); },
    positions: (p) => { accPositions[id] = p; if (isPrim()) primaryHooks?.positions?.(p); else if (p) journalOf(id).onPositions(p); sendAccounts(); },
    hello: (info) => {
      markSeen(id);
      as(() => {
        if (isPrim() && primaryHooks?.hello) primaryHooks.hello(info);
        else { eaHello(info); journalOf(id).onConnect(info); if ((info.caps || []).includes('pos')) bridges.get(id)?.positions(true); send('journal-changed', null); }
      });
      sendAccounts();
    },
    disconnect: () => { accPositions[id] = null; if (isPrim()) primaryHooks?.disconnect?.(); else journalOf(id).onDisconnect(); primaryChanged(); sendAccounts(); setTimeout(() => logMt5Tail(id), 3000); },
  };
}
/** After the EA drops: copy the end of MT5's own logs (terminal journal + Experts log) into the app log, so the reason
 *  (EA removed, chart closed, socket error, …) is visible in the app's Log tab without opening MT5. Portable folders only. */
function logMt5Tail(id: string): void {
  const a = acct(id); if (!a || !a.mt5Folder || isConn(id)) return;
  const newest = (dir: string): string | null => {
    try { const f = fs.readdirSync(dir).filter((n) => /\.log$/i.test(n)).map((n) => ({ n, t: fs.statSync(path.join(dir, n)).mtimeMs })).sort((x, y) => y.t - x.t)[0]; return f ? path.join(dir, f.n) : null; } catch (_) { return null; }
  };
  const read = (f: string): string => { const b = fs.readFileSync(f); return (b[0] === 0xff && b[1] === 0xfe) || b.indexOf(0) >= 0 ? b.toString('utf16le').replace(/^\uFEFF/, '') : b.toString('utf8'); };
  for (const [what, dir] of [['Journal', path.join(a.mt5Folder, 'logs')], ['Experts', path.join(a.mt5Folder, 'MQL5', 'Logs')]] as const) {
    const f = newest(dir); if (!f) continue;
    try { const lines = read(f).split(/\r?\n/).filter((l) => l.trim()).slice(-25); log.warn('mt5', `MT5 ${what} (ท้ายไฟล์ ${path.basename(f)}) หลัง EA หลุด`, lines.join('\n')); }
    catch (e) { log.warn('mt5', `อ่าน log ของ MT5 (${what}) ไม่ได้: ` + errMsg(e)); }
  }
}
/** One link per enabled account; restarts a link whose port changed (or all with `force`). */
function syncBridges(force = false): void {
  for (const [id, b] of bridges) {
    const a = acct(id);
    if (settings.source !== 'mt5' || !a || !a.enabled) { b.stop(); bridges.delete(id); bridgePort.delete(id); accPositions[id] = null; for (const k of Object.keys(slotOwner)) if (slotOwner[k] === id) delete slotOwner[k]; }
  }
  if (settings.source === 'mt5') {
    for (const a of enabledAccounts()) {
      let b = bridges.get(a.id);
      if (!b) { b = mt5mod.createBridge(a.id); bridges.set(a.id, b); }
      if (force || bridgePort.get(a.id) !== a.port) { b.start(a.port, hooksFor(a.id)); bridgePort.set(a.id, a.port); }
    }
  }
  primaryChanged(); sendStatus(); sendAccounts();
}
function startMt5(): void {
  primaryHooks = {
    symbols: () => settings.symbols,
    quote: (q) => { if (settings.source === 'mt5') acceptQuote(q); },
    chart: (m) => { if (settings.source === 'mt5') send('chart', m); },
    status: () => sendStatus(),
    positions: (p) => { send('positions', p); api.broadcast('positions', p); journal().onPositions(p); notesOnPositions(p); },
    hello: (info) => { eaHello(info); journal().onConnect(info); if ((info.caps || []).includes('pos')) mt5.positions(true); send('journal-changed', null); },
    disconnect: () => { journal().onDisconnect(); notes().reset(); },
  };
  syncBridges(true);
}
// ---------------- MT5 auto-launch (per account): start MT5 minimized when needed, close the copies we started on quit ----------------
interface AutoAcc { launchedByApp: boolean; launching: boolean; tries: number[]; gaveUp: boolean; noPlan: boolean; t?: ReturnType<typeof setTimeout>; stuckSince?: number; killedAt?: number }
const AUTO = { started: Date.now(), timer: null as ReturnType<typeof setInterval> | null, busy: false, acc: new Map<string, AutoAcc>() };
const autoOf = (id: string): AutoAcc => { let x = AUTO.acc.get(id); if (!x) { x = { launchedByApp: false, launching: false, tries: [], gaveUp: false, noPlan: false }; AUTO.acc.set(id, x); } return x; };
/** A launch plan that found MT5 (launch command present). */
type ReadyPlan = LaunchPlan & { launch: NonNullable<LaunchPlan['launch']> };
function readyPlan(a: Mt5Account, withEA: boolean): ReadyPlan | null {
  const plan = planFor(a, { symbol: chartSymbol(a.id) || chartSymbol(), period: 'M5' });
  if (!plan || plan.missing || !plan.launch) return null;
  if (withEA) { try { writeStartFiles(plan); } catch (_) { /* MT5 opens without the startup chart */ } }
  return plan as ReadyPlan;
}
/** Start one account's terminal: minimized (auto-launch) or in front (a new account: the user logs in there). */
function launchAccount(a: Mt5Account, { withEA, min }: { withEA: boolean; min: boolean }): boolean {
  if (pyMode(a)) return startBridge(a);
  const s = autoOf(a.id), plan = readyPlan(a, withEA);
  if (!plan) { if (!s.noPlan) { s.noPlan = true; log.warn('mt5', `เปิด MT5 ของ "${a.nickname}" ไม่ได้: หาโปรแกรม MT5 ไม่เจอ`); } return false; }
  const c = mt5Auto.startCmd(plan, process.platform, { withEA, min, desktop: settings.mt5.macDesktop !== false });
  s.tries.push(Date.now()); s.launching = true; s.launchedByApp = true;
  log.info('mt5', `เปิด MT5 "${a.nickname}" (พอร์ต ${a.port})${min ? ' แบบย่อหน้าต่าง' : ''}${withEA ? ' พร้อมติด EA' : ''}`, { cmd: c.cmd, args: c.args });
  try { const p = spawn(c.cmd, c.args, { env: { ...process.env, ...c.env }, detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: !!c.verbatim }); p.on('error', (e) => log.warn('mt5', 'เปิด MT5 ไม่ได้: ' + e.message)); p.unref(); }
  catch (e) { log.warn('mt5', 'เปิด MT5 ไม่ได้: ' + errMsg(e)); }
  clearTimeout(s.t); s.t = setTimeout(() => { s.launching = false; }, 60000);           // MT5 under wine can take ~30-60 s to come up
  send('mt5-auto', { state: 'launching' });
  return true;
}
async function mt5AutoCheck(): Promise<void> {
  if (AUTO.busy) return;
  AUTO.busy = true;
  try {
    const en = enabledAccounts();
    if (en.some((a) => !isConn(a.id))) { RUN.procs = await listProcs(); RUN.at = Date.now(); }
    const run = ACC.runningFor(settings.accounts, RUN.procs, process.platform);
    for (const a of en) {
      const s = autoOf(a.id), connected = isConn(a.id);
      const running = pyMode(a) ? pyProcs(a, RUN.procs).bridge.length > 0 : run[a.id] != null;
      if (pyMode(a)) watchBridge(a, running);
      const d = mt5Auto.decide({ source: settings.source, enabled: settings.mt5.autoLaunch !== false && a.autoLaunch, connected, running: connected || running,
        launching: s.launching, tries: s.tries, now: Date.now(), sinceStart: Date.now() - AUTO.started, eaSeen: !!a.eaSeen });
      if (d.act !== 'launch') { if (d.why === 'gave-up' && !s.gaveUp) { s.gaveUp = true; log.warn('mt5', `เปิด MT5 "${a.nickname}" อัตโนมัติไม่สำเร็จ 3 ครั้งใน 1 ชม. — หยุดลองแล้ว เปิด MT5 เองได้`); } continue; }
      launchAccount(a, { withEA: d.withEA, min: true });
    }
  } finally { AUTO.busy = false; sendAccounts(); }
}
function mt5AutoStart(): void {
  // users from before this version already have the EA on a chart (MT5 restores it): don't add a second one
  if (!settings.mt5.eaSeen && (Object.keys(settings.mt5.eaAttempted || {}).length || fs.existsSync(path.join(app.getPath('userData'), 'journal')))) { settings.mt5.eaSeen = true; saveSettings(); }
  const first = settings.accounts[0];
  if (first && settings.mt5.eaSeen && !first.eaSeen && !first.mt5Folder) { settings.accounts = ACC.updateAccount(settings.accounts, first.id, { eaSeen: true }); saveSettings(); }
  if (AUTO.timer) clearInterval(AUTO.timer);
  AUTO.started = Date.now(); AUTO.timer = setInterval(() => { void mt5AutoCheck(); }, 5000);
  // still not connected a while after start: show why from MT5's own logs (see logMt5Tail)
  setTimeout(() => { for (const a of enabledAccounts()) logMt5Tail(a.id); }, 90000);
}
function mt5AutoQuit(): void {
  if (AUTO.timer) clearInterval(AUTO.timer);
  if (settings.mt5.closeOnQuit === false) return;
  // Python-bridge accounts: stop the bridge first (it would start the terminal again), then close that account's terminal
  for (const a of settings.accounts.filter((x) => pyMode(x) && AUTO.acc.get(x.id)?.launchedByApp)) {
    bridges.get(a.id)?.quit(); const pp = pyProcs(a); killPids(pp.bridge); killPids(pp.terminal, 'SIGTERM');
    log.info('mt5', `ปิด MT5 "${a.nickname}" ที่แอปเปิดไว้`);
  }
  const ours = settings.accounts.filter((a) => AUTO.acc.get(a.id)?.launchedByApp && !pyMode(a));
  if (!ours.length) return;
  const procs = listProcsSync(), run = ACC.runningFor(settings.accounts, procs, process.platform);
  const ourPids = new Set(ours.map((a) => run[a.id]).filter((p): p is number => p != null));
  const all = procs.every((p) => ourPids.has(p.pid));           // macOS: every terminal in the bottle is ours → one graceful taskkill
  let closedAll = false;
  for (const a of ours) {
    const plan = readyPlan(a, false); if (!plan || closedAll) continue;
    const c = mt5Auto.closeOne(plan, process.platform, { pid: run[a.id] ?? null, all: IS_MAC && all });
    if (!c) continue;
    if (IS_MAC && all) closedAll = true;
    try { spawn(c.cmd, c.args, { env: { ...process.env, ...c.env }, detached: true, stdio: 'ignore', windowsHide: true }).unref(); log.info('mt5', `ปิด MT5 "${a.nickname}" ที่แอปเปิดไว้`); } catch (_) { /* MT5 already gone */ }
  }
}
handle('mt5-auto-now', () => { for (const s of AUTO.acc.values()) { s.tries = []; s.gaveUp = false; } AUTO.started = 0; void mt5AutoCheck(); return true; });
// ---------------- EA auto-update (per account): copy + compile the bundled EA when MT5 runs an older one ----------------
const eaUpdating = new Set<string>(), eaWaiters = new Map<string, (info: Mt5Info | null) => void>();
const eaSource = (): Buffer => fs.readFileSync(path.join(ROOT, 'mt5', 'PriceTrackerBridge.mq5'));
const EA_BUNDLED = eaUpd.bundledBuild(fs.readFileSync(path.join(ROOT, 'mt5', 'PriceTrackerBridge.mq5'), 'utf8'));
const fmtBuild = (b: number | null): string => (b == null ? '?' : (b / 100).toFixed(2));
/** EA hello of an account (`accId`: the account whose hook is running). */
function eaHello(info: Mt5Info, accId: string = ctxAcc || primary()?.id || 'a1'): void {
  if (info.bridge === 'python') { restartOldBridge(info, accId); if (info.loggedIn !== false && info.login) rememberAccount(info.login, info.server, info.company); return; }     // no EA to update: the bridge is a script the app copies at start
  if (!settings.mt5.eaSeen) { settings.mt5.eaSeen = true; saveSettings(); }
  const w = eaWaiters.get(accId);
  if (w && EA_BUNDLED && eaUpd.helloBuild(info) >= EA_BUNDLED) { eaWaiters.delete(accId); w(info); }
  const account = String(info.server || '') + '|' + (info.login || '');
  const d = eaUpd.shouldUpdate({ info, bundled: EA_BUNDLED, enabled: settings.mt5.autoUpdateEA !== false, attempted: settings.mt5.eaAttempted || {}, account, running: eaUpdating.has(accId) });
  if (d.ok) updateEA({ accId, account, from: d.have }).catch((e: unknown) => log.warn('mt5', 'อัปเดต EA ล้มเหลว: ' + errMsg(e)));
}
async function updateEA({ accId = primary()?.id || 'a1', account = '', from = null, force = false }: { accId?: string; account?: string; from?: number | null; force?: boolean } = {}): Promise<StepsResult> {
  const a = acct(accId);
  if (!a) return { ok: false, steps: [{ ok: false, t: 'ไม่พบบัญชี' }] };
  if (eaUpdating.has(a.id)) return { ok: false, steps: [{ ok: false, t: 'กำลังอัปเดตอยู่' }] };
  eaUpdating.add(a.id);
  const who = settings.accounts.length > 1 ? ` (${a.nickname})` : '';
  try {
    log.info('mt5', `อัปเดต EA${who}: ${from ? fmtBuild(from) : '?'} → ${fmtBuild(EA_BUNDLED)}${force ? ' (สั่งเอง)' : ''}`);
    send('ea-update', { state: 'start', msg: `กำลังอัปเดต EA ใน MT5${who} เป็น ${fmtBuild(EA_BUNDLED)}…` });
    if (EA_BUNDLED) { settings.mt5.eaAttempted = { ...(settings.mt5.eaAttempted || {}), [account]: EA_BUNDLED }; saveSettings(); }
    const dirs = expertsDirsOf(a), first = dirs[0];
    const plan = first ? mt5mod.planLaunch({ expertsDir: first, platform: process.platform, appBundles: mt5Bundles() }) : null;
    if (plan && plan.wine) log.info('mt5', 'อัปเดต EA: ใช้ wine ' + plan.wine);
    const r = await eaUpd.install({ dirs, source: eaSource(), plan, deps: { spawn, log } });
    if (!r.ok) { send('ea-update', { state: 'fail', msg: `อัปเดต EA${who} อัตโนมัติไม่สำเร็จ — ` + r.steps.filter((x) => !x.ok).map((x) => x.t).join(' · '), steps: r.steps, manual: true }); return r; }
    // MT5 reloads the running EA when its .ex5 changes → wait for its hello with the new build
    const got = await new Promise<Mt5Info | null>((res) => { eaWaiters.set(a.id, res); setTimeout(() => { if (eaWaiters.get(a.id) === res) { eaWaiters.delete(a.id); res(null); } }, 60000); });
    if (got) { log.info('mt5', `อัปเดต EA${who} สำเร็จ: ` + fmtBuild(EA_BUNDLED)); send('ea-update', { state: 'ok', msg: `อัปเดต EA${who} เป็น ${fmtBuild(EA_BUNDLED)} แล้ว` }); return { ...r, ok: true }; }
    send('ea-update', { state: 'fail', msg: `compile แล้ว แต่ EA บนกราฟ${who}ยังเป็นรุ่นเดิม — ลาก PriceTrackerBridge ลงกราฟใหม่ใน MT5`, steps: r.steps });
    return { ...r, ok: false, reattach: true };
  } finally { eaUpdating.delete(a.id); }
}
handle('mt5-update-ea', (_e, account) => { const b = bridgeOf(account), a = acct(account) || primary(); return updateEA({ accId: a?.id, account: String(b.status().server || ''), from: b.status().eaBuild, force: true }); });
handle('mt5-ea-info', () => ({ bundled: EA_BUNDLED, running: mt5.status().connected ? eaUpd.helloBuild({ build: mt5.status().eaBuild, v: mt5.status().eaVersion ?? undefined }) : null, auto: settings.mt5.autoUpdateEA !== false }));
handle('mt5-open-editor', (_e, account) => {
  const a = acct(account) || primary(); const dir = a ? expertsDirsOf(a)[0] : findMt5ExpertDirs()[0]; if (!dir) return false;
  try { fs.writeFileSync(path.join(dir, 'PriceTrackerBridge.mq5'), eaSource()); } catch (_) { /* opens the old copy */ }
  const plan = mt5mod.planLaunch({ expertsDir: dir, platform: process.platform, appBundles: mt5Bundles() });
  if (!plan || !plan.editor) { shell.showItemInFolder(path.join(dir, 'PriceTrackerBridge.mq5')); return 'folder'; }
  const p = spawn(plan.editor.cmd, plan.editor.args, { env: { ...process.env, ...(plan.env || {}) }, detached: true, stdio: 'ignore' }); p.unref();
  log.info('mt5', 'เปิด MetaEditor', plan.editor);
  return true;
});
// ---------------- accounts: list / change / remove, and "add account" (a new portable MT5 terminal) ----------------
const accountsView = (): AccountsView => ({ list: accountStatuses(), positions: { ...accPositions } });
handle('mt5-accounts', () => accountsView());
handle('mt5-accounts-set', (_e, op) => {
  const taken = [settings.api.port];
  if (op.op === 'update') settings.accounts = ACC.updateAccount(settings.accounts, op.id, op.patch, { taken });
  else if (op.op === 'remove') { settings.accounts = ACC.removeAccount(settings.accounts, op.id); journals.delete(op.id); }
  else if (op.op === 'add') settings.accounts = ACC.addAccount(settings.accounts, op.account || {}, { taken });
  else if (op.op === 'launch') { const a = acct(op.id); if (a) launchAccount(a, { withEA: !a.eaSeen, min: false }); }
  saveSettings(); syncBridges();
  log.info('mt5', 'บัญชี MT5: ' + op.op + (('id' in op && op.id) ? ' ' + op.id : ''));
  return settings.accounts;
});
/** The user's MT5 install folder to copy for a new account (the folder with terminal64.exe). */
function mt5InstallDir(): string | null {
  for (const d of findMt5ExpertDirs()) {
    const data = path.dirname(path.dirname(d));
    let inst = data;
    if (IS_WIN) { try { const o = fs.readFileSync(path.join(data, 'origin.txt'), 'utf16le').replace(/^﻿/, '').trim(); if (o && /terminal/i.test(data)) inst = o; } catch (_) { /* portable install */ } }
    if (fs.existsSync(path.join(inst, 'terminal64.exe'))) return inst;
  }
  return null;
}
handle('mt5-account-add', async (_e, o = {}) => {
  const steps: Step[] = [], ok = (t: string): void => { steps.push({ ok: true, t }); log.info('mt5', 'เพิ่มบัญชี: ' + t); }, bad = (t: string): void => { steps.push({ ok: false, t }); log.warn('mt5', 'เพิ่มบัญชี: ' + t); };
  if (settings.accounts.length >= ACC.MAX_ACCOUNTS) { bad(`เพิ่มได้สูงสุด ${ACC.MAX_ACCOUNTS} บัญชี`); return { ok: false, steps }; }
  // macOS with the app's own MT5: copy it for the new account and run it through its own Python bridge (no EA, no MT5 window)
  const pb = bp();
  if (IS_MAC && settings.mt5.pyBridge !== false && bottle.isFile(settings.mt5.wine) && bottle.isFile(pb.terminal) && bottle.pyReady(pb)) {
    const taken = [settings.api.port], next = ACC.addAccount(settings.accounts, { nickname: o.nickname }, { taken }), a = next[next.length - 1] as Mt5Account;
    const dest = ACC.newAccountFolder({ platform: process.platform, home: app.getPath('home'), sourceDir: pb.installDir, id: a.id }) as string;
    try {
      if (!fs.existsSync(path.join(dest, 'terminal64.exe'))) {
        send('ea-update', { state: 'start', msg: 'กำลังเตรียม MT5 สำหรับบัญชีใหม่… (อาจใช้เวลา 1–2 นาที)' });
        await fs.promises.cp(pb.installDir, dest, { recursive: true, filter: (f) => !ACC.skipOnCopy(path.relative(pb.installDir, f)) });
      }
      ok('เตรียม MT5 ของบัญชีใหม่แล้ว');
    } catch (e) { bad('คัดลอก MT5 ไม่ได้: ' + errMsg(e)); send('ea-update', { state: 'fail', msg: 'เพิ่มบัญชีไม่สำเร็จ' }); return { ok: false, steps }; }
    a.mt5Folder = dest; a.autoLaunch = true; a.eaSeen = true;
    settings.accounts = [...settings.accounts, a]; saveSettings(); syncBridges();
    if (startBridge(a)) ok(`เปิด MT5 ของ "${a.nickname}" แบบซ่อนแล้ว — login บัญชีโบรกเกอร์ในการ์ดของบัญชีนี้`);
    send('ea-update', { state: 'ok', msg: `เพิ่มบัญชี "${a.nickname}" แล้ว — login ได้เลย` });
    sendAccounts();
    return { ok: true, steps, account: a };
  }
  // 1. the MT5 folder to copy: Windows → the user picks it (we suggest the one we found); macOS → the MT5 inside the Wine bottle
  let src = mt5InstallDir();
  if (IS_WIN || !src) {
    const r = await showOpen({ title: 'เลือกโฟลเดอร์ MT5 ที่ติดตั้งไว้ (ที่มีไฟล์ terminal64.exe)', defaultPath: src || process.env.ProgramFiles || app.getPath('home'), properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) { bad('ยกเลิก — ยังไม่ได้เลือกโฟลเดอร์ MT5'); return { ok: false, steps }; }
    src = r.filePaths[0];
  }
  if (!fs.existsSync(path.join(src, 'terminal64.exe'))) { bad('โฟลเดอร์นี้ไม่มี terminal64.exe — เลือกโฟลเดอร์ที่ติดตั้ง MT5'); return { ok: false, steps }; }
  ok('ใช้ MT5 จาก ' + src);
  // 2. a new portable folder (copy without saved logins, chart profiles, history and logs)
  const taken = [settings.api.port], next = ACC.addAccount(settings.accounts, { nickname: o.nickname }, { taken }), a = next[next.length - 1] as Mt5Account;
  const dest = ACC.newAccountFolder({ platform: process.platform, home: app.getPath('home'), sourceDir: src, id: a.id });
  if (!dest) { bad('MT5 นี้ไม่ได้อยู่ใน drive_c ของ Wine — สร้างโฟลเดอร์ใหม่ให้ไม่ได้'); return { ok: false, steps }; }
  try {
    if (!fs.existsSync(path.join(dest, 'terminal64.exe'))) {
      send('ea-update', { state: 'start', msg: 'กำลังคัดลอก MT5 สำหรับบัญชีใหม่… (อาจใช้เวลา 1–2 นาที)' });
      await fs.promises.cp(src, dest, { recursive: true, filter: (f) => !ACC.skipOnCopy(path.relative(src as string, f)) });
    }
    ok('สร้างโฟลเดอร์ MT5 ใหม่: ' + dest);
  } catch (e) { bad('คัดลอก MT5 ไม่ได้: ' + errMsg(e)); return { ok: false, steps }; }
  a.mt5Folder = dest; a.autoLaunch = true;
  // 3. EA into the new folder + compile there
  const exp = path.join(dest, 'MQL5', 'Experts');
  try { fs.mkdirSync(exp, { recursive: true }); } catch (_) { /* reported by install */ }
  const plan0 = mt5mod.planLaunch({ expertsDir: exp, platform: process.platform, appBundles: mt5Bundles() });
  const r = await eaUpd.install({ dirs: [exp], source: eaSource(), plan: plan0, deps: { spawn, log } });
  steps.push(...r.steps);
  // 4. the account (next free port) + its link, then 5. start the terminal so the user logs in there themselves
  settings.accounts = [...settings.accounts, a]; saveSettings(); syncBridges();
  ok(`บัญชี "${a.nickname}" ใช้พอร์ต ${a.port}`);
  if (launchAccount(a, { withEA: true, min: false })) ok('เปิด MT5 ของบัญชีใหม่แล้ว — login บัญชีโบรกเกอร์ในหน้าต่าง MT5 นั้นเอง');
  else bad('เปิด MT5 ไม่ได้ — เปิด ' + path.join(dest, 'terminal64.exe') + ' /portable เอง');
  send('ea-update', { state: 'ok', msg: `เพิ่มบัญชี "${a.nickname}" แล้ว (พอร์ต ${a.port})` });
  return { ok: steps.every((x) => x.ok) || r.ok, steps, account: a };
});
handle('notice-ack', (_e, id) => { settings.notices = (settings.notices || []).filter((n) => n !== id); saveSettings(); return true; });

// ---------------- trading journal (my MT5 history, stored on this computer only — one per account) ----------------
let _journal: Journal | null = null;
const journals = new Map<string, Journal>();
function journalOf(id: string): Journal {
  let j = journals.get(id);
  if (!j) {
    const b = (): Bridge => bridges.get(id) || idle;
    j = createJournal({ dir: path.join(app.getPath('userData'), 'journal'), mt5: { connected: () => b().status().connected, deals: (a: number, c: number) => b().deals(a, c) }, log, accountId: id });
    journals.set(id, j);
  }
  return j;
}
/** the primary account's journal */
function journal(): Journal { return (_journal = journalOf(primary()?.id || settings.accounts[0]?.id || 'a1')); }
/** every account's deals (each carries `acc`) so the journal page can show all accounts or one */
function journalView(): JournalView {
  const p = primary()?.id, base = mt5.status().connected ? journal().get() : journal().openLast();
  const deals = [...base.deals], accounts: JournalView['accounts'] = [];
  for (const a of settings.accounts) {
    const v = a.id === p ? base : journals.get(a.id)?.get();
    if (!v || !v.account) continue;
    accounts.push({ id: a.id, nickname: a.nickname, currency: v.account.currency });
    if (a.id !== p) deals.push(...v.deals);
  }
  if (accounts.length > 1) deals.sort((x, y) => x.time - y.time);
  return { ...base, deals, accounts };
}
app.on('before-quit', () => { for (const j of journals.values()) j.flush(); });
handle('journal-get', () => journalView());
handle('journal-sync', async () => { const r = await journal().sync(); send('journal-changed', null); return { ...r, ...journal().get().status }; });
handle('journal-import-all', async () => { const r = await journal().importAll((p) => send('journal-import', p)); send('journal-changed', null); return r; });
handle('journal-import-cancel', () => journal().cancelImport());
handle('journal-export', async (_e, csvText) => {
    const r = await showSave({ title: 'ส่งออกประวัติการเทรด (CSV)', defaultPath: path.join(app.getPath('downloads'), `trades-${new Date().toISOString().slice(0, 10)}.csv`), filters: [{ name: 'CSV', extensions: ['csv'] }] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, '\ufeff' + String(csvText || ''));     // BOM: Excel opens Thai/UTF-8 correctly
  shell.showItemInFolder(r.filePath);
  return r.filePath;
});
// journal v2: my notes per trade, the SL/TP plan seen when a position opened, screenshots at entry and exit
let _notes: JournalNotes | null = null;
function notes(): JournalNotes {
  if (!_notes) _notes = createJournalNotes({ dir: path.join(app.getPath('userData'), 'journal'), log });
  return _notes;
}
const notesKey = (): string | null => (mt5.status().connected ? journal().get() : journal().openLast()).account?.key || null;
function notesOnPositions(p: PositionsSnapshot | null): void {
  const key = journal().get().account?.key; if (!key) return;
  void positionsHook(notes(), key, p, {
    log,
    onClosed: (c) => send('journal-trade-closed', { pos: c.pos, s: c.s }),
    // light: only when the window is on screen and the chart shows that symbol
    canShoot: (sym) => { const w = mainWin; return !!w && !w.isDestroyed() && w.isVisible() && !w.isMinimized() && sameSymbol((state.chart as { symbol?: string } | null)?.symbol, sym); },
    // chart hidden (another page in front) → no picture rather than a picture of the wrong page
    capture: async () => { const r = await rendererCommand('chart_rect', {}, 5000) as Rect | null; return r && r.width > 50 && r.height > 50 ? Buffer.from((await chartScreenshot()).data, 'base64') : null; },
  });
}
handle('journal-notes-get', () => notes().view(notesKey()));
handle('journal-annotate', (_e, pos, a) => { const k = notesKey(); if (!k) throw new Error('ยังไม่มีบัญชี MT5 — เชื่อมต่อ EA ก่อน'); return notes().annotate(k, pos, a); });
handle('journal-tags', (_e, tags) => notes().setTags(tags));
handle('journal-shots-on', (_e, on) => notes().setShotsOn(!!on));
handle('journal-shot', (_e, pos, kind) => { const k = notesKey(); return k ? notes().shot(k, pos, String(kind)) : null; });
handle('journal-shot-add', async (_e, pos, img) => {
  const k = notesKey(); if (!k) throw new Error('ยังไม่มีบัญชี MT5 — เชื่อมต่อ EA ก่อน');
  // null → the chart as it is on screen now (the renderer brings the chart page to the front first)
  const buf = img == null ? Buffer.from((await chartScreenshot()).data, 'base64') : fromDataUrl(img);
  if (!buf) throw new Error('ไฟล์นี้ไม่ใช่รูปภาพ');
  return notes().addShot(k, pos, buf);
});
handle('journal-shot-del', (_e, pos, id) => { const k = notesKey(); return k ? notes().delShot(k, pos, String(id)) : false; });
listen('chart-data', (_e, d) => { state.chart = d; });
listen('analysis', (_e, a) => { state.analysis = a; });
listen('log', (_e, e) => { log.write(e.level || 'info', e.source || 'ui', e.msg, e.data); });
listen('open-log-file', () => { const f = log.file(); if (f) void shell.openPath(f); });
listen('open-log-folder', () => { const f = log.file(); if (f) shell.showItemInFolder(f); });
handle('get-settings', () => ({ mt5: settings.mt5, source: settings.source, api: settings.api, webhook: settings.webhook, telegram: settings.telegram, net: settings.net, openAtLogin: settings.openAtLogin, version: app.getVersion(), logFile: log.file(), userData: app.getPath('userData'),
  accounts: settings.accounts, notices: settings.notices || [] }));
handle('set-settings', (_e, s) => {
  const apiChanged = JSON.stringify(s.api) !== JSON.stringify(settings.api);
  settings.api = { ...settings.api, ...s.api, port: Math.max(1024, Math.min(65535, parseInt(String(s.api.port), 10) || 8787)) };
  settings.webhook = { ...settings.webhook, ...s.webhook };
  settings.telegram = { ...settings.telegram, ...s.telegram };
  if (s.net) settings.net = { ...settings.net, ...s.net };
  if (s.mt5 && typeof s.mt5.autoUpdateEA === 'boolean') settings.mt5.autoUpdateEA = s.mt5.autoUpdateEA;
  if (s.mt5 && typeof s.mt5.autoLaunch === 'boolean') settings.mt5.autoLaunch = s.mt5.autoLaunch;
  if (s.mt5 && typeof s.mt5.closeOnQuit === 'boolean') settings.mt5.closeOnQuit = s.mt5.closeOnQuit;
  if (s.mt5 && typeof s.mt5.macDesktop === 'boolean') settings.mt5.macDesktop = s.mt5.macDesktop;
  // the port field of the settings form = account #1's port (other accounts: Settings → MT5 accounts)
  const mt5Port = s.mt5 && s.mt5.port != null ? +s.mt5.port : 0, first = settings.accounts[0];
  if (mt5Port && first && mt5Port !== first.port) {
    try { settings.accounts = ACC.updateAccount(settings.accounts, first.id, { port: mt5Port }, { taken: [settings.api.port] }); settings.mt5.port = mt5Port; syncBridges(); }
    catch (e) { log.warn('settings', errMsg(e)); }
  }
  if (typeof s.openAtLogin === 'boolean' && s.openAtLogin !== settings.openAtLogin) {
    settings.openAtLogin = s.openAtLogin;
    try { app.setLoginItemSettings({ openAtLogin: s.openAtLogin }); } catch (e) { log.warn('settings', 'ตั้งเปิดพร้อมเครื่องไม่สำเร็จ: ' + errMsg(e)); }
  }
  saveSettings(); log.info('settings', 'บันทึกการตั้งค่า API/แจ้งเตือน');
  if (apiChanged) restartApi();
  sendStatus();
  return true;
});
// small allowlisted JSON fetcher for the window (economic calendar, update check, demo data) — no CORS issues here
const FETCH_HOSTS = ['nfs.faireconomy.media', 'api.github.com', 'api.binance.com', 'data-api.binance.vision'];
handle('fetch-json', async (_e, url) => {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !FETCH_HOSTS.includes(u.hostname)) throw new Error('host not allowed: ' + u.hostname);
  const r = await enet.fetch(url, { headers: { 'User-Agent': 'PriceTracker', Accept: 'application/json' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json() as Promise<unknown>;
});
// news feeds (RSS/XML) from a fixed list of publishers — text, not JSON
const FEED_HOSTS = ['www.fxstreet.com', 'www.investing.com', 'www.federalreserve.gov', 'www.ecb.europa.eu', 'www.bls.gov'];
handle('fetch-text', async (_e, url) => {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !FEED_HOSTS.includes(u.hostname)) throw new Error('host not allowed: ' + u.hostname);
  const r = await enet.fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) PriceTracker', Accept: 'application/rss+xml, application/xml, text/xml, */*' } });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return (await r.text()).slice(0, 2e6);
});
handle('notify', async (_e, { event, payload, text }) => {
  api.broadcast(event, payload);
  return notify.send(settings, event, payload, text);
});

// ---------------- connection monitor (MT5 links) ----------------
const netState = { rtt: null as number | null, delays: [] as number[], base: [] as number[], reconnects: 0, level: 'ok' as NetLevel, detail: '', wasConnected: false };
const median = (a: number[]): number | null => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
function fxWeekend(): boolean { const d = new Date(), wd = d.getUTCDay(), h = d.getUTCHours(); return wd === 6 || (wd === 0 && h < 21) || (wd === 5 && h >= 22); }
function evalNet(): void {
  // "delay" = how much later than usual prices arrive now. Raw (now − quote time) also contains the clock
  // difference between this computer and the broker server, so subtract the best (10th percentile) recent value.
  const b = [...netState.base].sort((x, y) => x - y), floor = b.length >= 20 ? b[Math.floor(b.length * 0.1)] : null, med = median(netState.delays);
  const n = settings.net, delay = med == null ? null : floor == null ? null : Math.max(0, Math.round(med - floor)), since = state.lastTick ? (Date.now() - state.lastTick) / 1000 : null;
  let level: NetLevel = 'ok', detail = '';
  const m = mt5.status(), ago = m.lastTick ? (Date.now() - m.lastTick) / 1000 : null;
  if (m.connected !== netState.wasConnected) { if (!m.connected && netState.wasConnected) netState.reconnects++; netState.wasConnected = m.connected; }
  if (!m.connected) { level = 'down'; detail = 'ยังไม่ได้เชื่อมต่อกับ EA ใน MT5'; }
  else if (ago != null && ago > n.staleSec && !fxWeekend()) { level = 'stale'; detail = `MT5 ไม่ส่งราคาใหม่ ${Math.round(ago)} วินาที`; }
  else if (delay != null && delay > n.delayMs) { level = 'slow'; detail = `ราคามาช้ากว่าปกติ ~${delay} ms`; }
  const down = accountStatuses().filter((x) => x.enabled && !x.connected && !x.primary);
  if (level === 'ok' && down.length) detail = 'บัญชีที่ยังไม่เชื่อมต่อ: ' + down.map((x) => x.nickname).join(', ');
  if (Date.now() - BOOT < 30000 && level !== 'ok' && !state.connected) { level = netState.level; detail = 'กำลังเริ่มต้น…'; }   // start-up: not an outage
  if (level !== netState.level) {
    const worse = ['ok', 'slow', 'stale', 'down', 'offline'].indexOf(level) > ['ok', 'slow', 'stale', 'down', 'offline'].indexOf(netState.level);
    log[level === 'ok' ? 'info' : 'warn']('network', level === 'ok' ? 'การเชื่อมต่อกลับมาปกติ' : detail);
    if (worse && n.notify && Notification.isSupported()) new Notification({ title: 'Price Tracker — การเชื่อมต่อ', body: detail }).show();
    netState.level = level;
  }
  netState.detail = detail;
  let cpu: NetReport['cpu'] = null;
  try {
    const ms = app.getAppMetrics(), pid = (w: BrowserWindow | null): number => (w && !w.isDestroyed() ? w.webContents.getOSProcessId() : -1);
    const by = (p: number): number | null => { const x = ms.find((y) => y.pid === p); return x ? Math.round(x.cpu.percentCPUUsage) : null; };
    const browser = ms.find((x) => x.type === 'Browser'), gpu = ms.find((x) => x.type === 'GPU');
    cpu = { app: browser ? Math.round(browser.cpu.percentCPUUsage) : null, ui: by(pid(mainWin)), webtrader: null, gpu: gpu ? Math.round(gpu.cpu.percentCPUUsage) : null };
  } catch (_) { /* metrics unavailable */ }
  const st: NetReport = { cpu, level, detail, rtt: null, feedDelay: delay, lastTickAgo: since, reconnects: netState.reconnects, connected: m.connected };
  send('net', st); api.broadcast('network', st);
}
setInterval(evalNet, 2000);

// forward logs to the window in batches
let pendingLogs: LogEntry[] = [];
log.onLog((e) => { pendingLogs.push(e); api.broadcast('log', e); });
setInterval(() => { if (pendingLogs.length) { send('logs', pendingLogs); pendingLogs = []; } }, 500);

// ---------------- app ----------------
app.whenReady().then(() => {
  log.init(path.join(app.getPath('userData'), 'logs'));
  app.setAboutPanelOptions({ applicationName: 'Price Tracker', applicationVersion: app.getVersion(), authors: ['guitar-dev'],
    credits: 'พัฒนาโดย guitar-dev · อ่านราคาเป็นค่าเริ่มต้น ส่งคำสั่งซื้อขายได้เมื่อผู้ใช้เปิดเองเท่านั้น', copyright: '© guitar-dev', website: 'https://github.com/guitar-dev-io/trader-tacking' });
  loadSettings();
  log.info('app', `เริ่มโปรแกรม v${app.getVersion()} (Electron ${process.versions.electron}, ${process.platform}/${process.arch})`);
  if (app.runningUnderARM64Translation) log.warn('app', 'แอปนี้เป็นรุ่น Intel (x64) แต่ Mac เป็นชิป Apple (M1/M2/M3/M4) — ทำงานผ่าน Rosetta จะช้ากว่า ให้ติดตั้งไฟล์ Price-Tracker-mac-arm64.zip แทน');
  // macOS shows the price as menu-bar text; Windows needs an icon (otherwise the tray is invisible and a
  // closed window could not be reopened) and shows the price in the tooltip.
  tray = new Tray(IS_MAC ? nativeImage.createEmpty() : nativeImage.createFromPath(path.join(ROOT, 'assets', 'tray.png')));
  tray.setToolTip('Price Tracker');
  if (!IS_MAC) { tray.on('click', showMain); tray.on('double-click', showMain); }
  refreshTrayMenu();
  updateTray();
  createMain();
  adoptClaudeConfig();
  restartApi();
  if (settings.remote.enabled) void restartRemote();
  startMt5();
  mt5AutoStart();
});
process.on('uncaughtException', (e) => log.error('app', 'uncaughtException: ' + e.stack));
process.on('unhandledRejection', (e) => log.error('app', 'unhandledRejection: ' + ((e instanceof Error && e.stack) || String(e))));
app.on('activate', showMain);
app.on('before-quit', () => { quitting = true; mt5AutoQuit(); if (_journal) _journal.flush(); if (_notes) _notes.flush(); api.stop(); remote.stop(); mt5.stop(); log.info('app', 'ปิดโปรแกรม'); });
app.on('window-all-closed', () => {});
