// Several MT5 accounts at the same time (desktop). One MT5 terminal can only be logged into one account, so each
// account is its own terminal in its own portable folder, running the EA (read-only unless trading is switched on) on its own TCP port.
// Everything here is pure (no Electron, no spawning) so it can be unit-tested: the accounts model + migration from the
// single-account settings, port allocation, the per-account startup files (ini + EA preset), which terminals are
// running, and the connection state shown in the status bar. The app never stores MT5 passwords: the user logs in
// inside MT5 itself.
import * as path from 'node:path';

export interface Mt5Account {
  /** stable id ('a1', 'a2', …) — also names the startup ini and the EA preset of this account */
  id: string;
  nickname: string;
  /** TCP port the EA of this account connects to (127.0.0.1) */
  port: number;
  /** portable MT5 folder (contains terminal64.exe); '' = the MT5 found on this computer (account #1 from older versions) */
  mt5Folder: string;
  autoLaunch: boolean;
  enabled: boolean;
  /** the EA of this account has said hello at least once (then MT5 restores its chart + EA by itself) */
  eaSeen?: boolean;
}

export const DEFAULT_PORT = 7788;
export const PORT_MIN = 1024, PORT_MAX = 65535;
export const MAX_ACCOUNTS = 8;

const clampPort = (p: unknown): number | null => {
  const n = typeof p === 'string' ? parseInt(p, 10) : typeof p === 'number' ? Math.round(p) : NaN;
  return Number.isFinite(n) && n >= PORT_MIN && n <= PORT_MAX ? n : null;
};
const str = (x: unknown, max = 200): string => (typeof x === 'string' ? x : '').trim().slice(0, max);

/** Smallest port ≥ base that no account uses and is not in `taken` (e.g. the local API port). */
export function nextFreePort(accounts: Pick<Mt5Account, 'port'>[], { base = DEFAULT_PORT, taken = [] as number[] } = {}): number {
  const used = new Set<number>([...accounts.map((a) => a.port), ...taken]);
  for (let p = Math.max(PORT_MIN, base); p <= PORT_MAX; p++) if (!used.has(p)) return p;
  throw new Error('ไม่มีพอร์ตว่าง');
}
/** Next unused id: a1, a2, … */
export function newAccountId(accounts: Pick<Mt5Account, 'id'>[]): string {
  const ids = new Set(accounts.map((a) => a.id));
  for (let i = 1; ; i++) if (!ids.has('a' + i)) return 'a' + i;
}

/** Clean a stored / received list: valid ids, unique ids and ports (a clash gets the next free port), nicknames. */
export function normalizeAccounts(list: unknown, { taken = [] as number[] } = {}): Mt5Account[] {
  const out: Mt5Account[] = [];
  for (const raw of Array.isArray(list) ? list : []) {
    if (!raw || typeof raw !== 'object' || out.length >= MAX_ACCOUNTS) continue;
    const r = raw as Record<string, unknown>;
    let id = str(r.id, 20).replace(/[^\w-]/g, '');
    if (!id || out.some((a) => a.id === id)) id = newAccountId(out);
    let port = clampPort(r.port);
    if (port == null || out.some((a) => a.port === port) || taken.includes(port)) port = nextFreePort(out, { taken });
    out.push({ id, nickname: str(r.nickname, 40) || 'บัญชี ' + (out.length + 1), port, mt5Folder: str(r.mt5Folder, 1000),
      autoLaunch: r.autoLaunch !== false, enabled: r.enabled !== false, ...(r.eaSeen ? { eaSeen: true } : {}) });
  }
  return out;
}

export interface LegacyMt5 { port?: number; autoLaunch?: boolean; eaSeen?: boolean }
/** Settings from before multi-account (one `mt5.port`) → account #1. Idempotent: an existing list is only normalized. */
export function migrateAccounts(s: { accounts?: unknown; mt5?: LegacyMt5 }, opts: { taken?: number[] } = {}): { accounts: Mt5Account[]; changed: boolean } {
  if (Array.isArray(s.accounts) && s.accounts.length) {
    const accounts = normalizeAccounts(s.accounts, opts);
    return { accounts, changed: JSON.stringify(accounts) !== JSON.stringify(s.accounts) };
  }
  const m = s.mt5 || {};
  const first: Mt5Account = { id: 'a1', nickname: 'บัญชีหลัก', port: clampPort(m.port) ?? DEFAULT_PORT, mt5Folder: '', autoLaunch: m.autoLaunch !== false, enabled: true, ...(m.eaSeen ? { eaSeen: true } : {}) };
  return { accounts: [first], changed: true };
}

/** Add an account with the next free port (or the requested one when it is free). */
export function addAccount(accounts: Mt5Account[], a: Partial<Mt5Account> = {}, { taken = [] as number[] } = {}): Mt5Account[] {
  if (accounts.length >= MAX_ACCOUNTS) throw new Error(`เพิ่มได้สูงสุด ${MAX_ACCOUNTS} บัญชี`);
  const want = clampPort(a.port);
  const port = want != null && !accounts.some((x) => x.port === want) && !taken.includes(want) ? want : nextFreePort(accounts, { taken });
  const id = newAccountId(accounts);
  return [...accounts, { id, nickname: str(a.nickname, 40) || 'บัญชี ' + (accounts.length + 1), port, mt5Folder: str(a.mt5Folder, 1000),
    autoLaunch: a.autoLaunch !== false, enabled: a.enabled !== false }];
}
/** Change one account. A port already used by another account is refused (throws). */
export function updateAccount(accounts: Mt5Account[], id: string, patch: Partial<Omit<Mt5Account, 'id'>>, { taken = [] as number[] } = {}): Mt5Account[] {
  const cur = accounts.find((a) => a.id === id); if (!cur) throw new Error('ไม่พบบัญชี ' + id);
  const next: Mt5Account = { ...cur };
  if (patch.nickname !== undefined) next.nickname = str(patch.nickname, 40) || cur.nickname;
  if (patch.port !== undefined) {
    const p = clampPort(patch.port);
    if (p == null) throw new Error(`พอร์ตต้องอยู่ระหว่าง ${PORT_MIN}–${PORT_MAX}`);
    if (accounts.some((a) => a.id !== id && a.port === p) || taken.includes(p)) throw new Error(`พอร์ต ${p} ถูกใช้อยู่แล้ว`);
    next.port = p;
  }
  if (patch.mt5Folder !== undefined) next.mt5Folder = str(patch.mt5Folder, 1000);
  if (typeof patch.autoLaunch === 'boolean') next.autoLaunch = patch.autoLaunch;
  if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
  if (patch.eaSeen) next.eaSeen = true;
  return accounts.map((a) => (a.id === id ? next : a));
}
/** Remove an account (the last one stays: the app always has account #1). */
export function removeAccount(accounts: Mt5Account[], id: string): Mt5Account[] {
  if (accounts.length <= 1) throw new Error('ต้องมีอย่างน้อย 1 บัญชี');
  return accounts.filter((a) => a.id !== id);
}

// ------------------------------------------------------------ per-account startup files
/** EA preset (MQL5/Presets/<name>) that sets this account's port. MT5 reads it through ExpertParameters= in the ini. */
export const presetName = (a: Pick<Mt5Account, 'id'>): string => `PriceTrackerBridge-${a.id}.set`;
export function presetText(a: Pick<Mt5Account, 'port'>): string {
  return ['InpHost=127.0.0.1', 'InpPort=' + a.port, 'InpTimerMs=100', ''].join('\r\n');
}
/** MT5 writes .set files as UTF-16LE with a BOM; write ours the same way. */
export const presetBytes = (a: Pick<Mt5Account, 'port'>): Buffer => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(presetText(a), 'utf16le')]);

/** MT5 "/config:" startup file: open a chart with the EA (its port from the account preset). Read-only: trading off. */
export function accountIni(a: Pick<Mt5Account, 'id' | 'port'>, { symbol, period = 'M5' }: { symbol?: string; period?: string } = {}): string {
  return ['[StartUp]', 'Expert=PriceTrackerBridge', 'ExpertParameters=' + presetName(a), symbol ? 'Symbol=' + symbol : '', 'Period=' + period,
    '[Experts]', 'Enabled=1', 'AllowLiveTrading=0', 'AllowDllImport=0', 'WebRequest=1', 'WebRequestUrl=http://127.0.0.1', '']
    .filter((l) => l !== '').join('\r\n') + '\r\n';
}
/** Where the ini and the preset of an account go, inside the MT5 data folder (= the portable folder). */
export function accountFiles(dataDir: string, a: Pick<Mt5Account, 'id'>): { iniPath: string; presetPath: string } {
  return { iniPath: path.join(dataDir, 'config', `pricetracker-${a.id}.ini`), presetPath: path.join(dataDir, 'MQL5', 'Presets', presetName(a)) };
}

// ------------------------------------------------------------ copying an MT5 install for a new account
/** What NOT to copy from the user's MT5 folder into a new account's folder:
 *  - saved logins (config/accounts.dat): the new terminal must start logged out, the user logs in there themselves
 *  - chart profiles (they contain the EA of the existing account on ITS port → two EAs on one port)
 *  - price history, logs and tester caches (big, rebuilt by MT5) */
export function skipOnCopy(rel: string): boolean {
  const r = rel.split(/[\\/]+/).filter(Boolean).map((x) => x.toLowerCase());
  const j = r.join('/');
  return /^(bases|logs|tester|profiles)(\/|$)/.test(j) || /^mql5\/(logs|profiles|files)(\/|$)/.test(j)
    || j === 'config/accounts.dat' || /^config\/pricetracker-.*\.ini$/.test(j) || /^mql5\/presets\/pricetrackerbridge-/.test(j)
    || /\.(lock|tmp)$/.test(j) || j === 'origin.txt';
}
/** Folder for a new account: Windows → %USERPROFILE%\MT5-Accounts\<id>; macOS → <wine prefix>/drive_c/MT5-Accounts/<id>
 *  (it must stay inside drive_c so the bottle's wine can run it). */
export function newAccountFolder({ platform, home, sourceDir, id }: { platform: string; home: string; sourceDir: string; id: string }): string | null {
  if (platform === 'darwin') {
    const i = sourceDir.indexOf(path.sep + 'drive_c' + path.sep);
    if (i < 0) return null;
    return path.join(sourceDir.slice(0, i + 8), 'MT5-Accounts', id);
  }
  return path.join(home, 'MT5-Accounts', id);
}

// ------------------------------------------------------------ which terminals are running
export interface Proc { pid: number; cmd: string }
/** Parse the process list: Windows `pid|C:\…\terminal64.exe` lines (PowerShell), macOS `pgrep -fl` lines (`pid command…`). */
export function parseProcs(text: string): Proc[] {
  const out: Proc[] = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.trim().match(/^(\d+)[|\s]+(.*)$/);
    if (m && /terminal64/i.test(m[2] || '')) out.push({ pid: +(m[1] as string), cmd: m[2] as string });
  }
  return out;
}
const norm = (s: string): string => s.toLowerCase().replace(/\//g, '\\').replace(/\\+/g, '\\');
/** The terminal64.exe path of a folder as it shows in the process list (on a Mac: the Windows path inside the bottle). */
export function terminalKey(folder: string, platform: string): string | null {
  if (!folder) return null;
  if (platform === 'darwin') {
    const i = folder.indexOf(path.sep + 'drive_c' + path.sep); if (i < 0) return null;
    return norm('c:' + folder.slice(i + 8) + '\\terminal64.exe');
  }
  return norm(path.join(folder, 'terminal64.exe'));
}
/** For each account: the running terminal process (pid) or null. An account without a folder (the MT5 found on this
 *  computer) is matched by any terminal that belongs to no other account. */
export function runningFor(accounts: Pick<Mt5Account, 'id' | 'mt5Folder'>[], procs: Proc[], platform: string): Record<string, number | null> {
  const out: Record<string, number | null> = {}, used = new Set<number>();
  for (const a of accounts) {
    const k = terminalKey(a.mt5Folder, platform); if (!k) continue;
    const p = procs.find((x) => norm(x.cmd).includes(k));
    out[a.id] = p ? p.pid : null; if (p) used.add(p.pid);
  }
  for (const a of accounts) {
    if (a.id in out) continue;
    const p = procs.find((x) => !used.has(x.pid));
    out[a.id] = p ? p.pid : null;
  }
  return out;
}

// ------------------------------------------------------------ connection state (status bar)
export type ConnState = 'connected' | 'ea-old' | 'mt5-closed' | 'reconnecting' | 'waiting' | 'off';
export const CONN_TH: Record<ConnState, string> = {
  connected: 'เชื่อมต่อแล้ว', 'ea-old': 'EA รุ่นเก่า', 'mt5-closed': 'MT5 ปิดอยู่', reconnecting: 'กำลังต่อใหม่…', waiting: 'รอ EA', off: 'ปิดใช้',
};
export interface ConnInput { enabled: boolean; connected: boolean; eaBuild: number | null; bundled: number | null; backoffUntil: number; lostAt: number; running: boolean | null; now: number }
/** The state of one account's link: EA connected (current or old build), the port is retrying (backoff) or the EA just
 *  dropped (it reconnects every 3 s), MT5 not running, or MT5 running without the EA. */
export function connState(s: ConnInput): ConnState {
  if (!s.enabled) return 'off';
  if (s.connected) return s.bundled && s.eaBuild != null && s.eaBuild < s.bundled ? 'ea-old' : 'connected';
  if (s.backoffUntil > s.now || (s.lostAt && s.now - s.lostAt < 30000)) return 'reconnecting';
  if (s.running === false) return 'mt5-closed';
  return 'waiting';
}
/** Retry delay after the port could not be opened (EADDRINUSE …): 1 s, 2 s, 4 s … up to 60 s. */
export const backoffMs = (attempt: number): number => Math.min(60000, 1000 * 2 ** Math.max(0, Math.min(16, attempt)));

/** The account that feeds the watchlist and charts by default: the first enabled account that is connected, else the
 *  first enabled one. `want` (a chart's / widget's choice) wins when that account is enabled. */
export function pickAccount<A extends Pick<Mt5Account, 'id' | 'enabled'>>(accounts: A[], connected: (id: string) => boolean, want?: string | null): A | null {
  const en = accounts.filter((a) => a.enabled);
  if (want) { const w = en.find((a) => a.id === want); if (w) return w; }
  return en.find((a) => connected(a.id)) || en[0] || null;
}
