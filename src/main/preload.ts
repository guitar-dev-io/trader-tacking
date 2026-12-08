// Main window preload: exposes window.vcg to the renderer. Every call goes through the typed IPC map (./ipc.ts),
// so a wrong channel name or payload is a compile error here and in main.ts.
// Runs sandboxed: this file is bundled into one script (gen/main/preload.js) and only imports 'electron'.
import { contextBridge, ipcRenderer } from 'electron';
import type { InvokeArgs, InvokeChannel, InvokeResult, PushMap, SendMap } from './ipc';
import type { LogLevel, SettingsPatch, ChartRequest, ApiCmdResult } from './types';
import type { Annotation } from '../core/journal-insights';

const invoke = <K extends InvokeChannel>(ch: K, ...args: InvokeArgs<K>): Promise<InvokeResult<K>> => ipcRenderer.invoke(ch, ...args) as Promise<InvokeResult<K>>;
const send = <K extends keyof SendMap>(ch: K, ...args: SendMap[K]): void => ipcRenderer.send(ch, ...args);
const on = <K extends keyof PushMap>(ch: K, cb: (d: PushMap[K]) => void): void => { ipcRenderer.on(ch, (_e, d: PushMap[K]) => cb(d)); };

// OS class on <html> (os-darwin / os-win32) + Windows title bar: no traffic lights on the left,
// window buttons (titleBarOverlay) on the right.
window.addEventListener('DOMContentLoaded', () => {
  document.documentElement.classList.add('os-' + process.platform);
  if (process.platform !== 'darwin') {
    const st = document.createElement('style');
    st.textContent = '#titlebar{padding:0 150px 0 14px !important}';
    document.head.appendChild(st);
  }
});

const api = {
  platform: 'desktop' as const,
  os: process.platform,
  // no VCG WebTrader source in the desktop app (Android / web only); several MT5 accounts at once
  capabilities: { vcg: false, api: true, csv: true, files: true, mt5: true, accounts: true, remote: false },   // remote: the phone-side 'host' source (web / Android); this app is the host instead
  setSource: (src: string) => send('set-source', src),
  saveEA: () => invoke('save-ea'),
  fetchJSON: (url: string) => invoke('fetch-json', url),
  fetchText: (url: string) => invoke('fetch-text', url),
  onQuotes: (cb: (d: PushMap['quotes']) => void) => on('quotes', cb),
  onStatus: (cb: (d: PushMap['status']) => void) => on('status', cb),
  onChart: (cb: (d: PushMap['chart']) => void) => on('chart', cb),
  onNet: (cb: (d: PushMap['net']) => void) => on('net', cb),
  onLogs: (cb: (d: PushMap['logs']) => void) => on('logs', cb),
  requestChart: (o: ChartRequest) => send('chart-request', o),
  pushChart: (d: unknown) => send('chart-data', d),
  pushAnalysis: (a: unknown) => send('analysis', a),
  onApiCmd: (cb: (d: PushMap['api-cmd']) => void) => on('api-cmd', cb),
  apiResult: (r: ApiCmdResult) => send('api-cmd-result', r),
  claudeSetup: (o?: InvokeArgs<'claude-setup'>[0]) => invoke('claude-setup', o),
  claudeStatus: () => invoke('claude-status'),
  mt5InstallEA: () => invoke('mt5-install-ea'),
  mt5EASource: () => invoke('mt5-ea-source'),
  mt5Launch: (o?: InvokeArgs<'mt5-launch'>[0]) => invoke('mt5-launch', o),
  mt5BottleSetup: () => invoke('mt5-bottle-setup'),
  mt5BottleStatus: () => invoke('mt5-bottle-status'),
  mt5Login: (o: InvokeArgs<'mt5-login'>[0]) => invoke('mt5-login', o),
  mt5Show: (o: InvokeArgs<'mt5-show'>[0]) => invoke('mt5-show', o),
  mt5Servers: () => invoke('mt5-servers'),
  mt5Known: () => invoke('mt5-known'),
  mt5Switch: (o: InvokeArgs<'mt5-switch'>[0]) => invoke('mt5-switch', o),
  mt5Logout: (o: InvokeArgs<'mt5-logout'>[0]) => invoke('mt5-logout', o),
  openSite: (url: string) => invoke('open-site', url),
  onMt5Auto: (cb: (d: PushMap['mt5-auto']) => void) => on('mt5-auto', cb),
  mt5AutoNow: () => invoke('mt5-auto-now'),
  mt5UpdateEA: (account?: string) => invoke('mt5-update-ea', account),
  mt5EAInfo: () => invoke('mt5-ea-info'),
  mt5OpenEditor: (account?: string) => invoke('mt5-open-editor', account),
  mt5Accounts: () => invoke('mt5-accounts'),
  mt5AccountsSet: (op: InvokeArgs<'mt5-accounts-set'>[0]) => invoke('mt5-accounts-set', op),
  mt5AccountAdd: (o?: InvokeArgs<'mt5-account-add'>[0]) => invoke('mt5-account-add', o),
  onAccounts: (cb: (d: PushMap['accounts']) => void) => on('accounts', cb),
  ackNotice: (id: string) => invoke('notice-ack', id),
  onEAUpdate: (cb: (d: PushMap['ea-update']) => void) => on('ea-update', cb),
  appUpdate: () => invoke('app-update'),
  onAppUpdate: (cb: (d: PushMap['app-update']) => void) => on('app-update', cb),
  journalGet: () => invoke('journal-get'),
  journalSync: () => invoke('journal-sync'),
  journalImportAll: () => invoke('journal-import-all'),
  journalImportCancel: () => invoke('journal-import-cancel'),
  onJournalImport: (cb: (p: PushMap['journal-import']) => void) => on('journal-import', cb),
  journalExport: (csv: string) => invoke('journal-export', csv),
  saveFile: (o: InvokeArgs<'save-file'>[0]) => invoke('save-file', o),
  openFile: (o: InvokeArgs<'open-file'>[0]) => invoke('open-file', o),
  journalNotesGet: () => invoke('journal-notes-get'),
  journalAnnotate: (pos: number, a: Partial<Annotation> | null) => invoke('journal-annotate', pos, a),
  journalTags: (tags: string[]) => invoke('journal-tags', tags),
  journalShotsOn: (on: boolean) => invoke('journal-shots-on', on),
  journalShot: (pos: number, kind: string) => invoke('journal-shot', pos, kind),
  journalShotAdd: (pos: number, img: string | null) => invoke('journal-shot-add', pos, img),
  journalShotDel: (pos: number, id: string) => invoke('journal-shot-del', pos, id),
  onJournalTradeClosed: (cb: (t: { pos: number; s: string }) => void) => on('journal-trade-closed', cb),
  onJournal: (cb: () => void) => on('journal-changed', () => cb()),
  mt5Positions: (on_: boolean) => invoke('mt5-positions', on_),
  mt5Draw: (op: InvokeArgs<'mt5-draw'>[0]) => invoke('mt5-draw', op),
  mt5Trade: (req: InvokeArgs<'mt5-trade'>[0]) => invoke('mt5-trade', req),
  tradeSettings: (patch?: InvokeArgs<'trade-settings'>[0]) => invoke('trade-settings', patch),
  // phone link (desktop = host): Settings → มือถือ
  remoteHostStatus: () => invoke('remote-status'),
  remoteHostSet: (patch: InvokeArgs<'remote-set'>[0]) => invoke('remote-set', patch),
  remotePairStart: () => invoke('remote-pair-start'),
  remotePairCancel: () => invoke('remote-pair-cancel'),
  remoteRevoke: (id: string) => invoke('remote-revoke', id),
  remoteRevokeAll: () => invoke('remote-revoke-all'),
  mt5Deals: (from: number, to?: number, account?: string) => invoke('mt5-deals', from, to, account),
  mt5Symbols: (account?: string) => invoke('mt5-symbols', account),
  onPositions: (cb: (d: PushMap['positions']) => void) => on('positions', cb),
  claudeDisable: () => invoke('claude-disable'),
  log: (level: LogLevel, msg: string, data?: unknown, source = 'ui') => send('log', { level, msg, data, source }),
  notify: (event: string, payload: unknown, text: string) => invoke('notify', { event, payload, text }),
  getSettings: () => invoke('get-settings'),
  setSettings: (s: SettingsPatch) => invoke('set-settings', s),
  openLogFile: () => send('open-log-file'),
  openLogFolder: () => send('open-log-folder'),
  addSymbol: (s: string) => send('add-symbol', s),
  removeSymbol: (s: string) => send('remove-symbol', s),
  setTray: (s: string) => send('set-tray', s),
  toggleCsv: () => send('toggle-csv'),
  openCsv: () => send('open-csv'),
  /** reconnect the MT5 links */
  reloadTrader: () => send('reload-trader'),
};

/** The type of `window.vcg` on the desktop app (the renderer can `import type { VcgDesktopApi }`). */
export type VcgDesktopApi = typeof api;

contextBridge.exposeInMainWorld('vcg', api);
