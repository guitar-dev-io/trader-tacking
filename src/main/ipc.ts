// The IPC contract between the window (preload → window.vcg) and the Electron main process.
// One map per direction; main.ts registers handlers through handle()/listen(), preload.ts calls through invoke()/send()
// and subscribes through on(). A channel name or payload that doesn't match is a compile error on both sides.
import type {
  AccountStatus, AppStatus, ApiCmd, ApiCmdResult, ChartMsg, ChartRequest, ClaudeSetupResult, ClaudeStatus, EaUpdateEvent, LogEntry,
  KnownAccount, LogLevel, NetReport, Quote, RemotePairResult, RemoteSettings, RemoteStatus, SettingsPatch, SettingsView, StepsResult, TradingPatch, TradingSettings,
} from './types';
import type { Mt5Account } from './mt5-accounts';
import type { Account, Deal, PendingOrder, Position } from '../core/mt5-protocol';
import type { Annotation } from '../core/journal-insights';
import type { NotesView } from './journal-notes';
import type { ImportProgress } from './journal-import';
import type { WireObj } from '../core/mt5-drawings';
import type { SymbolCatalog } from '../core/symbol-catalog';
import type { TradeItem, TradeResult } from '../core/mt5-trade';

export interface PositionsSnapshot { at: number; acct: Account; positions: Position[]; orders: PendingOrder[] }
export interface JournalStatus { state: 'idle' | 'ready' | 'old-ea' | 'backfill' | 'ok' | 'error' | 'offline'; msg: string }
export interface JournalAccount {
  key?: string; broker?: string; server?: string; hasLogin?: boolean; balanceDeals?: boolean; currency?: string; demo?: boolean; leverage?: number;
}
export interface Snapshot { time: number; balance: number; equity: number }
export interface JournalView {
  account: JournalAccount | null; deals: Deal[]; snapshots: Snapshot[]; from: number | null; syncedAt: number | null; status: JournalStatus; syncing: boolean;
  /** multi-account: the accounts whose deals are in `deals` (each deal carries `acc`) */
  accounts?: { id: string; nickname: string; currency?: string }[];
}
/** every MT5 account's link state and its last positions snapshot (null = no data) */
export interface AccountsView { list: AccountStatus[]; positions: Record<string, PositionsSnapshot | null> }
export type AccountOp =
  | { op: 'add'; account?: Partial<Mt5Account> }
  | { op: 'update'; id: string; patch: Partial<Omit<Mt5Account, 'id'>> }
  | { op: 'remove'; id: string }
  /** start this account's terminal now (in front, so the user can log in) */
  | { op: 'launch'; id: string };
/** drawings → MT5 (phase 1, app → MT5): `account` empty = every enabled account */
export type DrawOp =
  | { op: 'sync'; symbol: string; objs: WireObj[]; account?: string; force?: boolean }
  | { op: 'clear'; symbol?: string; account?: string };
export interface DrawAccountResult { id: string; nickname: string; ok: boolean; charts?: number; del?: number; sent?: number; unchanged?: boolean; error?: string }
export interface DrawResult { accounts: DrawAccountResult[] }
/** orders → MT5 (app → EA ≥ 1.10): `accounts` must name every target explicitly (tickets belong to one account; there is no "all accounts") */
export interface TradeRequest { items: TradeItem[]; accounts: string[] }
export interface TradeAccountResult {
  id: string; nickname: string; ok: boolean; /** the account was a demo account (unknown counts as real) */ demo?: boolean;
  /** why nothing was sent for this account (trading off, real account refused, EA too old, invalid batch…) */
  error?: string; results: TradeResult[];
}
export interface TradeReply { accounts: TradeAccountResult[] }
export interface Mt5EaInfo { bundled: number | null; running: number | null; auto: boolean }
export interface SaveFileOptions { title: string; defaultName: string; content: string; ext: string; filterName: string }
export interface OpenFileOptions { title: string; ext: string; filterName: string }
export interface Mt5BottleStatus { mac: boolean; wine: string | null; prefix: string | null; installed: boolean; installDir: string; busy: boolean; inUse: boolean }
export interface Mt5LaunchOptions { symbol?: string; period?: string; force?: boolean; /** account id (default: the primary account) */ account?: string }

/** window → main, request/response (ipcRenderer.invoke ↔ ipcMain.handle): [args, result] */
export interface InvokeMap {
  'save-ea': [[], string | null];
  'fetch-json': [[url: string], unknown];
  'fetch-text': [[url: string], string];
  'sign-out': [[], boolean];
  'claude-setup': [[opts?: { desktop?: boolean }], ClaudeSetupResult];
  'claude-status': [[], ClaudeStatus];
  'claude-disable': [[], boolean];
  'mt5-install-ea': [[], { installed: string[]; failed: string[] }];
  'mt5-ea-source': [[], string];
  'mt5-launch': [[opt?: Mt5LaunchOptions], StepsResult];
  /** macOS: download Wine + MT5 into the app and switch the primary account to it (long: minutes) */
  'mt5-bottle-setup': [[], StepsResult];
  'mt5-bottle-status': [[], Mt5BottleStatus];
  /** Python bridge: log an account's MT5 in (the password is passed on once, never stored) */
  'mt5-login': [[o: { account?: string; login: string; server: string; password: string }], { ok: boolean; msg: string }];
  'mt5-show': [[o: { account?: string; on: boolean }], boolean];
  'mt5-servers': [[], string[]];
  /** accounts the app's MT5 has logged in to, newest first (no passwords) */
  'mt5-known': [[], KnownAccount[]];
  /** log the account's MT5 in to another known account, with the password MT5 saved */
  'mt5-switch': [[o: { account?: string; login: number | string; server: string }], { ok: boolean; msg: string; needPassword?: boolean }];
  /** sign out: stop the bridge + MT5 and make MT5 forget the saved accounts/passwords (the app's own MT5 only) */
  'mt5-logout': [[o: { account?: string }], { ok: boolean; msg: string }];
  /** download + install the newest GitHub release for this computer; ok → the app quits and the new one starts */
  'app-update': [[], { ok: boolean; msg: string; url?: string }];
  'open-site': [[url: string], boolean | 'external'];
  'mt5-auto-now': [[], boolean];
  'mt5-update-ea': [[account?: string], StepsResult];
  'mt5-ea-info': [[], Mt5EaInfo];
  'mt5-open-editor': [[account?: string], boolean | 'folder'];
  'mt5-accounts': [[], AccountsView];
  'mt5-accounts-set': [[op: AccountOp], Mt5Account[]];
  /** "add account": copy the MT5 install into a new portable folder, install + compile the EA, next free port, start it */
  'mt5-account-add': [[o?: { nickname?: string }], StepsResult & { account?: Mt5Account }];
  /** a one-time notice was shown (e.g. 'vcg-removed') */
  'notice-ack': [[id: string], boolean];
  'journal-get': [[], JournalView];
  'journal-sync': [[], { added: number } & JournalStatus];
  /** "ดึงประวัติทั้งหมดตั้งแต่เปิดบัญชี": page back month by month until a stop rule (journal-import.ts) */
  'journal-import-all': [[], ImportProgress];
  'journal-import-cancel': [[], boolean];
  'journal-export': [[csv: string], string | null];
  'save-file': [[o: SaveFileOptions], string | null];
  /** pick a text file through the OS open dialog → its name and content, or null when cancelled */
  'open-file': [[o: OpenFileOptions], { name: string; content: string } | null];
  /** journal v2: my notes, SL/TP plans, setup tags and which trades have screenshots (current / last account) */
  'journal-notes-get': [[], NotesView];
  /** save (or with null / empty: delete) my note for the position `pos` → the stored note */
  'journal-annotate': [[pos: number, a: Partial<Annotation> | null], Annotation | null];
  'journal-tags': [[tags: string[]], string[]];
  'journal-shots-on': [[on: boolean], boolean];
  /** a screenshot of a position as a data URL ('entry' / 'exit' or the id of one of my own pictures), or null */
  'journal-shot': [[pos: number, kind: string], string | null];
  /** add my own picture to a position: an image data URL (pasted / dropped), or null = capture the chart now → its id */
  'journal-shot-add': [[pos: number, img: string | null], string];
  'journal-shot-del': [[pos: number, id: string], boolean];
  /** save a text file through the OS save dialog → the chosen path, or null when cancelled */
  'mt5-positions': [[on: boolean], PositionsSnapshot | null];
  'mt5-draw': [[op: DrawOp], DrawResult];
  /** send one or many orders; the main process re-validates every item and refuses unless trading is enabled (and live for a real account) */
  'mt5-trade': [[req: TradeRequest], TradeReply];
  /** trading switches: no argument = read, a patch = change (enabled needs the accepted rules, live needs enabled) */
  'trade-settings': [[patch?: TradingPatch], TradingSettings];
  /** phone link (remote channel): state; switches; one-time pairing code + QR link (shown in the window only, never logged or stored);
   *  revoke one device / every device ("ยกเลิกการเชื่อมต่อมือถือ") */
  'remote-status': [[], RemoteStatus];
  'remote-set': [[patch: Partial<RemoteSettings>], RemoteStatus];
  'remote-pair-start': [[], RemotePairResult];
  'remote-pair-cancel': [[], RemoteStatus];
  'remote-revoke': [[id: string], RemoteStatus];
  'remote-revoke-all': [[], RemoteStatus];
  'mt5-deals': [[from: number, to?: number, account?: string], Deal[]];
  /** every symbol the MT5 account offers (EA ≥ 1.09), else its Market Watch names */
  'mt5-symbols': [[account?: string], SymbolCatalog];
  'notify': [[msg: { event: string; payload: unknown; text: string }], number];
  'get-settings': [[], SettingsView];
  'set-settings': [[patch: SettingsPatch], boolean];
}

/** window → main, fire-and-forget (ipcRenderer.send ↔ ipcMain.on) */
export interface SendMap {
  'set-source': [src: string];
  'chart-request': [req: ChartRequest];
  'chart-data': [d: unknown];
  'analysis': [a: unknown];
  'api-cmd-result': [r: ApiCmdResult];
  'log': [e: { level?: LogLevel; msg: string; data?: unknown; source?: string }];
  'open-log-file': [];
  'open-log-folder': [];
  'add-symbol': [s: string];
  'remove-symbol': [s: string];
  'set-tray': [s: string];
  'toggle-csv': [];
  'open-csv': [];
  /** reconnect: restart the MT5 links (the channel keeps its old name) */
  'reload-trader': [];
}

/** main → window pushes (webContents.send ↔ ipcRenderer.on) */
export interface PushMap {
  'quotes': Quote[];
  'status': AppStatus;
  'chart': ChartMsg;
  'net': NetReport;
  'logs': LogEntry[];
  'api-cmd': ApiCmd;
  'mt5-auto': { state: 'launching' } | { state: 'setup'; text: string };
  'ea-update': EaUpdateEvent;
  'app-update': { pct: number; msg: string };
  'journal-changed': null;
  /** a position just closed (seen through the positions push) → offer to tag it */
  'journal-trade-closed': { pos: number; s: string };
  /** progress of the full-history import */
  'journal-import': ImportProgress;
  'positions': PositionsSnapshot | null;
  /** every MT5 account: link state + positions (per-account and "all accounts" views, status bar) */
  'accounts': AccountsView;
}

export type InvokeChannel = keyof InvokeMap;
export type InvokeArgs<K extends InvokeChannel> = InvokeMap[K][0];
export type InvokeResult<K extends InvokeChannel> = InvokeMap[K][1];
