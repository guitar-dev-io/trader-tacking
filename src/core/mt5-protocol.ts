// Messages between the MT5 EA (mt5/PriceTrackerBridge.mq5) and the app (mt5.js), one JSON object per line.
// Times are UTC unix seconds unless the name says ms. Only the TRADE command (EA ≥ 1.10, cap 'trade', see src/core/mt5-trade.ts)
// can place, change or close an order, and the EA refuses it unless the user switched trading on in the EA inputs.
// EA ≥ 1.07 can also draw chart objects for the app (OBJ / OBJSYNC / OBJCLR, see src/core/mt5-drawings.ts); older EAs ignore those lines.
// EA ≥ 1.09 (cap 'syms') lists every symbol the account offers on SYMS (read-only, see src/core/symbol-catalog.ts).

export type DealSide = 'buy' | 'sell' | 'balance';
export type DealEntry = 'in' | 'out' | 'inout' | 'outby';

/** One MT5 history deal (DEALS reply). `side: 'balance'` = deposit/withdrawal (profit holds the amount). Credit/bonus deals are not sent: they never change balance, the live amount is Account.credit. */
export interface Deal {
  ticket: number;
  /** position id (0 for balance operations) */
  pos: number;
  s: string;
  side: DealSide;
  entry: DealEntry;
  vol: number;
  price: number;
  profit: number;
  commission: number;
  swap: number;
  time: number;
  /** multi-account (added by the app, not the EA): id of the MT5 account in the app this deal belongs to */
  acc?: string;
}

export interface Account {
  currency: string;
  balance: number;
  equity: number;
  margin?: number;
  free?: number;
  leverage?: number;
  demo?: boolean;
  /** EA ≥ 1.06: broker credit / bonus (ACCOUNT_CREDIT). Part of equity, not of balance, not withdrawable. Absent (old EA) = 0 */
  credit?: number;
}

export interface Position {
  ticket: number; s: string; side: 'buy' | 'sell'; vol: number; open: number; sl: number; tp: number;
  price: number; profit: number; swap: number; time: number; magic?: number; comment?: string;
  /** EA ≥ 1.04: digits, tick value (account currency per tick per 1.0 lot), tick size, contract size */
  dg?: number; tv?: number; tsz?: number; cs?: number;
}

export interface PendingOrder {
  ticket: number; s: string; type: string; vol: number; price: number; sl: number; tp: number; time: number;
  dg?: number; tv?: number; tsz?: number; cs?: number;
}

/** One OHLC bar on the wire: [time (UTC s), open, high, low, close] + tick volume from EA 1.08 */
export type WireBar = [number, number, number, number, number] | [number, number, number, number, number, number];

/** EA hello: who is connected and what the EA can do */
export interface Hello {
  t: 'hello'; v: number; build?: number; caps?: string[]; broker: string; server: string; login?: number | string | null;
  /** broker server time − UTC, seconds */
  offset: number; symbols: string[];
  /** EA ≥ 1.05 (read-only account info): company, account currency, the EA's port input */
  company?: string; currency?: string; port?: number;
  /** Python bridge: which link this is, and whether the terminal is logged in to an account */
  bridge?: string; loggedIn?: boolean; pyv?: number;
}

/** EA → app (exactly what mt5/PriceTrackerBridge.mq5 sends) */
export type EAMessage =
  | Hello
  | { t: 'tick'; s: string; bid: number; ask: number; ms: number; dg: number; open?: number }
  | { t: 'bars'; id: number | string; s: string; tf: string; dg?: number; bars: WireBar[] }
  | { t: 'bar'; slot?: string; s: string; tf?: string; bars: WireBar[] }
  | { t: 'pos'; acct: Account; positions: Position[]; orders: PendingOrder[] }
  | { t: 'deals'; id: number | string; deals: Deal[] }
  | { t: 'err'; id?: number | string; retry?: number; msg: string }
  | { t: 'unknown'; s: string }
  /** EA ≥ 1.07: answer to OBJSYNC / OBJCLR — open charts of that symbol and how many of the app's objects were deleted */
  | { t: 'objs'; id: number | string; s?: string; charts: number; del: number }
  /** EA ≥ 1.09: answer to SYMS — every symbol of the account as [name, description, path] rows, sent in chunks
   *  (n = total, done = 1 on the last chunk); parse the rows with fromWire (src/core/symbol-catalog.ts) */
  | { t: 'syms'; id: number | string; n?: number; done?: number; list: unknown[] }
  /** EA ≥ 1.10: the answer to ONE TRADE line (see src/core/mt5-trade.ts): ok + the order / position ticket, or the broker's retcode and a message */
  | { t: 'trade'; id: number | string; ok: boolean; ticket?: number; code?: number; msg?: string }
  | { t: 'pong' }
  /** Python bridge (mt5/pt_bridge.py, cap 'login'): the answer to LOGIN — ok, or MT5's error code + message */
  | { t: 'login'; id: number | string; ok: boolean; code?: number; msg?: string; login?: number; server?: string; company?: string };

export type EAMessageOf<T extends EAMessage['t']> = Extract<EAMessage, { t: T }>;

/** app → EA: the only commands the EA understands. The first group reads data, OBJ* only draws / removes chart objects
 *  named PTD_* (EA ≥ 1.07). TRADE (EA ≥ 1.10) is the only one that can trade. */
export type EACommand = 'WATCH' | 'HIST' | 'SUB' | 'POS' | 'DEALS' | 'PING' | 'SYMS' | 'OBJ' | 'OBJSYNC' | 'OBJCLR' | 'TRADE' | 'LOGIN' | 'SHOW';
export const EA_COMMANDS: readonly EACommand[] = ['WATCH', 'HIST', 'SUB', 'POS', 'DEALS', 'PING', 'SYMS', 'OBJ', 'OBJSYNC', 'OBJCLR', 'TRADE', 'LOGIN', 'SHOW'];

/** Parse one line from the EA; null when it is not a known message. */
export function parseEAMessage(line: string): EAMessage | null {
  let m: unknown;
  try { m = JSON.parse(line); } catch { return null; }
  if (!m || typeof m !== 'object') return null;
  const t = (m as { t?: unknown }).t;
  return typeof t === 'string' && ['hello', 'tick', 'bars', 'bar', 'pos', 'deals', 'err', 'unknown', 'objs', 'syms', 'trade', 'pong', 'login'].includes(t) ? (m as EAMessage) : null;
}

/** True when a command line sent to the EA is one of the known non-trading commands (data reads, chart objects): false for TRADE and for anything unknown. */
export const isReadOnlyCommand = (line: string): boolean => { const c = line.split('|')[0] as EACommand; return c !== 'TRADE' && EA_COMMANDS.includes(c); };
/** EA ≥ 1.09 answers SYMS with the account's full symbol list */
export const supportsSymbols = (caps: readonly string[] | null | undefined): boolean => !!caps && caps.includes('syms');
