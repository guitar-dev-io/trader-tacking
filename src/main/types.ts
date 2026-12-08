// Shapes shared by the Electron main process, the preload bridge and (as types only) the renderer.
import type { ConnState, Mt5Account } from './mt5-accounts';

/** A live quote (bid/ask) for one symbol, as the window and the API see it. */
export interface Quote {
  symbol: string;
  time: string;              // ISO
  bid: number;
  ask: number;
  digits: number;
  spread: number;
  change: number | null;
  changePct: number | null;
  /** set by the MT5 link on the broker's own name (XAUUSDbrex.) of a watchlist symbol (XAUUSD); not stored or sent on */
  watched?: boolean;
}

/** 'vcg' exists only in the Android / web builds (src/platform/bridge.ts); the desktop main process uses MT5 only. */
export type Source = 'vcg' | 'mt5';

export interface ApiSettings { enabled: boolean; port: number; token: string; lan: boolean }
export interface ClaudeSettings { enabled: boolean; token: string }
export interface WebhookSettings { url: string; onSignal: boolean; onAlert: boolean }
export interface TelegramSettings { botToken: string; chatId: string; onSignal: boolean; onAlert: boolean }
export interface NetSettings { slowMs: number; delayMs: number; staleSec: number; stuckSec: number; notify: boolean }
export interface Mt5Settings {
  port: number;
  autoUpdateEA: boolean;
  /** account key → bundled EA build already attempted */
  eaAttempted: Record<string, number>;
  autoLaunch: boolean;
  closeOnQuit: boolean;
  eaSeen: boolean;
  /** macOS: run MT5 inside one Wine virtual desktop window (one Dock icon) instead of one icon per Windows process; default on */
  macDesktop?: boolean;
  /** macOS: the app's own Wine (mt5-bottle.ts) — used for every MT5 it starts; unset = look for MetaQuotes' / system wine */
  wine?: string;
  /** macOS: the app's own Wine bottle (WINEPREFIX) once set up */
  bottle?: string;
  /** macOS, app's own MT5: link through the Python bridge (mt5/pt_bridge.py) instead of the EA; default on once set up */
  pyBridge?: boolean;
  /** broker servers that logged in fine (offered in the login form) */
  servers?: string[];
  /** accounts the app's MT5 logged in to (login + server only, never a password): the switch-account menu.
   *  saved = MT5 should still have its password (cleared by sign-out, which makes MT5 forget them). */
  known?: KnownAccount[];
}
/** Sending orders to MT5 (EA ≥ 1.10). Everything is off by default: `enabled` unlocks demo accounts (and needs the rules accepted: `terms` = the
 *  TERMS_VERSION the user accepted, 0 = never), `live` additionally unlocks real-money accounts, `maxExposure` = most lots open at once (0 = no limit). */
export interface TradingSettings { enabled: boolean; live: boolean; terms: number; maxExposure: number }
/** what the settings dialog changes (`trade-settings`): `acceptTerms` records the current rules version */
export interface TradingPatch { enabled?: boolean; live?: boolean; acceptTerms?: boolean; maxExposure?: number }
/** Phone link (remote channel, src/main/remote.ts): off by default. Only these non-secret switches live in settings.json;
 *  the host key pair and the paired devices are in userData/remote.json (secret key encrypted by the OS).
 *  allowTrade: a paired phone may send orders (still through runTrade with the trading switches above); off by default. */
export interface RemoteSettings { enabled: boolean; port: number; allowTrade: boolean }
export interface RemoteDeviceView { id: string; name: string; createdAt: number; lastSeen: number }
export interface RemoteStatus { enabled: boolean; listening: boolean; port: number; addresses: string[]; devices: RemoteDeviceView[]; error: string | null; pairing: boolean; pairLocked: boolean; allowTrade: boolean; webApp: boolean }
export type RemotePairResult = { ok: true; code: string; link: string; links: string[]; expiresAt: number } | { ok: false; error: string };
export interface WindowBounds { x?: number; y?: number; width: number; height: number }

/** settings.json */
export interface Settings {
  symbols: string[];
  traySymbol: string;
  csv: boolean;
  api: ApiSettings;
  claude: ClaudeSettings;
  webhook: WebhookSettings;
  telegram: TelegramSettings;
  net: NetSettings;
  openAtLogin: boolean;
  source: Source;
  mt5: Mt5Settings;
  trading: TradingSettings;
  remote: RemoteSettings;
  /** MT5 accounts (one terminal + EA port each); account #1 is migrated from `mt5.port` */
  accounts: Mt5Account[];
  /** one-time notices for the window (e.g. 'vcg-removed': the saved VCG source was switched to MT5) */
  notices?: string[];
  siteBounds?: WindowBounds;
}

/** What the settings dialog reads (`get-settings`). */
export interface SettingsView {
  mt5: Mt5Settings; source: Source; api: ApiSettings; webhook: WebhookSettings; telegram: TelegramSettings; net: NetSettings;
  openAtLogin: boolean; version: string; logFile: string | null; userData: string;
  accounts?: Mt5Account[]; notices?: string[];
}
/** What the settings dialog writes (`set-settings`). */
export interface SettingsPatch {
  api: Partial<ApiSettings> & { port?: number | string };
  webhook?: Partial<WebhookSettings>;
  telegram?: Partial<TelegramSettings>;
  net?: Partial<NetSettings>;
  mt5?: Partial<Pick<Mt5Settings, 'autoUpdateEA' | 'autoLaunch' | 'closeOnQuit' | 'macDesktop'>> & { port?: number | string };
  openAtLogin?: boolean;
}

export type LogLevel = 'info' | 'warn' | 'error' | 'debug';
export interface LogEntry { t: string; level: LogLevel; source: string; msg: string; data?: string }

export interface Mt5Status {
  listening: boolean; connected: boolean; broker: string | null; server: string | null; symbols: string[];
  /** the EA / bridge is on the line (connected = linked AND, for the Python bridge, the terminal is logged in to an account) */
  linked?: boolean;
  eaVersion: number | null; eaBuild: number | null; unknown: string[]; port: number; lastTick: number;
  /** read-only account info from the EA hello (login number, currency, company) */
  login?: number | string | null; currency?: string | null; company?: string | null;
  /** broker server time − UTC (seconds) from the EA hello; the candle countdown uses it for the D1 / W1 / MN boundary */
  offset?: number | null;
  /** EA ≥ 1.09: how many symbols the broker offers (0 = not loaded / old EA) */
  catalog?: number;
}
/** One MT5 account's link, for the status bar and the account pickers (`status.accounts`). */
export interface KnownAccount { login: number; server: string; company?: string; at: number; saved: boolean }
export interface AccountStatus extends Mt5Status {
  id: string; nickname: string; enabled: boolean; autoLaunch: boolean; mt5Folder: string;
  /** connected / EA old / MT5 closed / reconnecting / waiting for the EA / disabled */
  state: ConnState;
  /** this account feeds the watchlist and the charts that did not choose an account */
  primary: boolean;
  /** macOS: runs the app's own MT5 through the Python bridge (login from the app, show/hide the MT5 window) */
  py?: boolean;
}
export interface NetStatusLine { level: NetLevel; detail: string; pingMs: number | null }
export type NetLevel = 'ok' | 'slow' | 'stale' | 'down' | 'offline';

/** `status` push + GET /api/status */
export interface AppStatus {
  version: string; stage: 'connected' | 'connecting' | 'login'; connected: boolean; loggedIn: boolean; csv: boolean;
  symbols: string[]; traySymbol: string; lastTick: number; ticks: number; api: ApiSettings; invalid: string[];
  net: NetStatusLine; arch: string; rosetta: boolean; bootSec: number | null; source: Source; mt5: Mt5Status;
  /** every MT5 account (desktop); `mt5` above is the primary one */
  accounts?: AccountStatus[];
  /** web / Android 'host' source: state of the paired desktop (src/platform/remote-client.ts) */
  host?: Record<string, any>;
}

/** `net` push (every 2 s) */
export interface NetReport {
  cpu: { app: number | null; ui: number | null; webtrader: number | null; gpu: number | null } | null;
  level: NetLevel; detail: string; rtt: number | null; feedDelay: number | null; lastTickAgo: number | null; reconnects: number; connected: boolean;
}

/** One candle as both sources hand it to the window (VCG and MT5 use the same shape). */
export interface WireCandle { timeSeconds: number; open: number; high: number; low: number; close: number; /** MT5: tick volume (EA 1.08+) */ volume?: number }
/** `chart` push: candles / updates / errors for a chart slot ('main', 'mtf', 'w1'…) */
export interface ChartMsg { type: string; slot?: string; data?: unknown; /** MT5 account that sent it */ acc?: string }
/** `chart-request` from the window */
export interface ChartRequest { symbol: string; candleType: number; limit?: number; to: string; inclusive?: boolean; slot?: string; /** MT5 account to read from (default: the primary account) */ account?: string }

/** `api-cmd` (main → window) and its result */
export interface ApiCmd { id: number; name: string; args: Record<string, unknown> }
export interface ApiCmdResult { id: number; data?: unknown; error?: string }

/** One step of a multi-step action shown in the UI (EA install, MT5 launch) */
export interface Step { ok: boolean; t: string }
export interface StepsResult { ok: boolean; steps: Step[]; manual?: boolean; running?: boolean; reattach?: boolean; log?: string }

export interface EaUpdateEvent { state: 'start' | 'ok' | 'fail'; msg: string; steps?: Step[]; manual?: boolean }
export interface ClaudeSetupResult {
  ok: boolean; entry: McpEntry; codeCmd: string; desktopConfig: string; wroteDesktop: boolean; error?: string;
}
export interface McpEntry { command: string; args: string[]; env: Record<string, string> }
export interface ClaudeStatus { api: boolean; claude: boolean; port: number; desktop: boolean; mac: boolean; listening: boolean }
