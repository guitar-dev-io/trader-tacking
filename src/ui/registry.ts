// UI singletons that modules loaded EARLIER need to reach (Phase 4): the settings window, the setup guide,
// the mobile sheet, the panel layout. Each registers itself here when its module runs; callers read the field
// at call time. A leaf module, so importing it never changes evaluation order (replaces PT.SETUP & co.).
export interface SettingsApi { open: (section?: string) => Promise<void> | void; show: (k: string) => void; close: () => void; eaInfo: () => Promise<void> }
export interface SetupApi { open: (path?: string, step?: number) => void; close: (done?: boolean) => void; isOpen: () => boolean; [k: string]: any }
export const ui: {
  settings?: SettingsApi;
  setup?: SetupApi;
  msheet?: { open: (...a: any[]) => void; close: () => void; isOpen: () => boolean };
  setUI?: (k: string, v: boolean) => void;
  srcPill?: { render: () => void; info: () => { cls: string; t: string; hint: string }; menu: () => void };
  /** calculator tab (planner.ts): also the lot size shown on long/short tools, "open in calculator" and its plan lines */
  planner?: { save: () => void; render: () => void; lot?: (entry: number, sl: number) => number | string | null; from?: (d: any) => void; draw?: (W: number, H: number) => void };
  /** multi-timeframe view (src/chart/mtf.ts) */
  mtf?: { drawOnMain: (W: number) => void; onMsg: (m: any) => void; replaySync: () => void; activeType: () => number | null; [k: string]: any };
  /** practice tab: trade simulator (learn.ts) */
  sim?: { prefill: (t: any) => void; [k: string]: any };
  /** bar replay (learn.ts) */
  replay?: { exit: () => void; [k: string]: any };
  /** news/calendar (extras.ts NEWS) and headlines (news.ts) */
  news?: { render: () => void; [k: string]: any };
  headlines?: { render: () => void; [k: string]: any };
  /** reference prices while MT5 is closed (ref-feed.ts, opt-in): Binance for crypto, chart only */
  ref?: { requestChart: (req: any, handler?: (m: any) => void) => unknown; handles: (sym: unknown) => boolean; active: () => boolean; [k: string]: any };
  /** demo data source + chart cache + source switch (extras.ts) */
  demo?: { requestChart: (req: any, handler?: (m: any) => void) => unknown; connect: () => void; [k: string]: any };
  cache?: { restore: () => void; save: () => void; list: () => Promise<{ key: string; saved: number }[]>; putFor: (source: string, symbol: string, tfType: number, candles: any[]) => Promise<void>; savedAt: (symbol: string, tfType: number) => Promise<number>; [k: string]: any };
  /** offline mode + periodic sync (app/offline-sync.ts) */
  sync?: { prefs: () => { on: boolean; everyMin: number; prefetch: boolean }; set: (p: { on: boolean; everyMin: number; prefetch: boolean }) => void; runNow: (force?: boolean) => Promise<void>; status: () => { state: 'online' | 'limited' | 'offline'; lastAt: number; running: boolean }; onMsg: (m: any) => void };
  /** drawings → MT5 (app/mt5-drawings.ts): Settings reads / writes the choice, sends now, removes what the app created */
  mt5draw?: {
    prefs: () => { on: boolean; acc: string }; set: (p: { on: boolean; acc: string }) => void;
    sendNow: () => Promise<{ at: number; text: string; ok: boolean } | null>; clear: (symbol?: string) => Promise<{ at: number; text: string; ok: boolean }>;
    status: () => { at: number; text: string; ok: boolean } | null; accounts: () => { id: string; nickname: string; ready: boolean }[]; available: () => boolean;
  };
  /** trading (app/trading.ts): off by default; the positions table, order ticket and Settings call it, every send goes through its confirmation window */
  trading?: import('../app/trading').TradingApi;
  setSource?: (src: string) => void;
  /** bounce zones (app-bounce.ts): run after each analysis, and the new-signal alert */
  bounce?: { run: () => void; checkNewSignal: () => void };
  /** desktop notification + alert sound (app-data.ts) */
  notify?: { desktop: (title: string, body: string) => void; beep: () => void };
  /** smart alerts (smart-alerts.ts): bar rules after each analysis, manager modal, news ownership */
  alerts?: { onBar: () => void; open: () => void; ownsNews: () => boolean; [k: string]: any };
  /** data trust (data-trust.ts): live / stale / market closed per symbol, its note for analysis + alerts, the spread median, gap markers */
  trust?: { get: (symbol?: string) => import('../core/data-trust').Trust; note: (symbol?: string) => string | null; medianSpread: (symbol?: string) => number | null; draw: (W: number, H: number) => void; [k: string]: any };
  /** update checker (extras.ts) */
  update?: { check: (manual: boolean) => unknown; [k: string]: any };
} = {};
