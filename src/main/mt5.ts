// MT5 data source (desktop): a TCP server on 127.0.0.1 that the PriceTrackerBridge EA (mt5/PriceTrackerBridge.mq5)
// connects to from a logged-in MetaTrader 5 terminal. Lines are JSON from the EA and "CMD|a|b" text to the EA.
// Commands sent: WATCH / HIST / SUB / POS / DEALS / SYMS (read), OBJ / OBJSYNC / OBJCLR (draw the app's chart drawings as
// PTD_* objects, EA ≥ 1.07) and TRADE (EA ≥ 1.10: close / cancel / change SL-TP / open, `trade()` below). TRADE is the only
// command that moves money; the caller (src/main/trade-run.ts) gates it behind the trading settings, and the EA has its own
// off switch. See src/core/mt5-protocol.ts, src/core/mt5-drawings.ts and src/core/mt5-trade.ts.
import * as net from 'node:net';
import * as fs from 'node:fs';
import * as path from 'node:path';
import log from './logger';
import { parseEAMessage, supportsSymbols } from '../core/mt5-protocol';
import { fromWire } from '../core/symbol-catalog';
import type { CatalogEntry, SymbolCatalog } from '../core/symbol-catalog';
import { clearLine, signature, supportsDraw, syncLines } from '../core/mt5-drawings';
import type { WireObj } from '../core/mt5-drawings';
import { itemKey, supportsTrade, toWire, validateBatch } from '../core/mt5-trade';
import type { TradeItem, TradeResult } from '../core/mt5-trade';
import { accountFiles, accountIni, backoffMs, presetBytes } from './mt5-accounts';
import type { Mt5Account } from './mt5-accounts';
import type { Deal, EAMessage, EAMessageOf, WireBar } from '../core/mt5-protocol';
import type { PositionsSnapshot } from './ipc';
import type { ChartMsg, ChartRequest, Mt5Status, Quote, WireCandle } from './types';

export interface Mt5Info {
  broker: string; server: string; login: number | string | null; build: number | null; offset: number; symbols: string[]; v: number; caps: string[];
  /** EA ≥ 1.05: company, account currency and the port the EA was set to (read-only account info) */
  company?: string; currency?: string; port?: number;
  /** Python bridge: its script version (pt_bridge.py PY_VERSION) */
  bridge?: string; pyv?: number; loggedIn?: boolean;
}
export interface Mt5Hooks {
  symbols(): string[];
  quote(q: Quote): void;
  chart(m: ChartMsg): void;
  status(): void;
  positions?(p: PositionsSnapshot | null): void;
  hello?(info: Mt5Info): void;
  disconnect?(): void;
}
/** what the EA reports after drawing: open charts of the symbol, objects deleted; `unchanged` = nothing sent (same as last time) */
export interface DrawAck { symbol: string; charts: number; del: number; sent: number; unchanged?: boolean }
interface Pending { slot: string; symbol: string; o: ChartRequest; tries?: number }
/** how long to wait for the EA's answer to one TRADE line */
export const TRADE_TIMEOUT_MS = 10000;
interface Waiter<T> { resolve(v: T): void; reject(e: Error): void }

const TF = ['M1', 'M5', 'M15', 'H1', 'H4', 'D1', 'W1'];
const candlesOf = (bars: WireBar[] | undefined): WireCandle[] => (bars || []).map((b) => ({ timeSeconds: b[0], open: b[1], high: b[2], low: b[3], close: b[4], ...(b[5] != null ? { volume: b[5] } : {}) }));   // EA 1.08+: tick volume

/** One MT5 link = one TCP server on 127.0.0.1:<port> that the EA of one terminal (one account) connects to. */
export interface Bridge {
  readonly id: string;
  start(port: number, hooks: Mt5Hooks): void;
  stop(): void;
  request(o: ChartRequest): void;
  positions(on: boolean): PositionsSnapshot | null;
  deals(fromUnix: number, toUnix?: number): Promise<Deal[]>;
  /** draw the app's drawings of one symbol on this terminal's charts (EA ≥ 1.07); `symbol` is the app's name, resolved to the broker's */
  drawSync(symbol: string, objs: WireObj[], force?: boolean): Promise<DrawAck>;
  /** remove every object the app created: of one symbol, or on all charts when omitted */
  drawClear(symbol?: string): Promise<DrawAck>;
  /** send orders one after the other and wait for the EA's reply to each; one failure does not stop the rest. Rejects (nothing sent)
   *  when the EA is not connected / too old or the batch is invalid. A missing reply is reported as unknown and is never retried. */
  trade(items: TradeItem[], o?: { timeoutMs?: number }): Promise<TradeResult[]>;
  watch(symbols: string[]): void;
  getPositions(): PositionsSnapshot | null;
  info(): Mt5Info | null;
  /** every symbol this account offers (EA ≥ 1.09), else the Market Watch names from the hello */
  symbols(): SymbolCatalog;
  status(): Mt5Status;
  /** port could not be opened → retrying until (ms), and when the EA last dropped (ms; 0 = never) */
  link(): { backoffUntil: number; lostAt: number; attempt: number };
  /** Python bridge (cap 'login'): log the terminal in to an account. The password goes to the bridge on 127.0.0.1 only, once. */
  login(o: { login: string; server: string; password: string }): Promise<LoginResult>;
  /** Python bridge: show (true) or hide the terminal's window */
  show(on: boolean): boolean;
  /** Python bridge: stop the bridge script (the terminal keeps running until it is closed) */
  quit(): boolean;
}
export interface LoginResult { ok: boolean; code?: number; msg?: string; login?: number; server?: string; company?: string }
/** LOGIN fields go in a |-separated line: escape what would split it (the bridge url-decodes them) */
export const encField = (s: string): string => String(s).replace(/%/g, '%25').replace(/\|/g, '%7C');

/** Create one bridge (one per enabled MT5 account). `id` only labels the log lines. */
export function createBridge(id = 'a1'): Bridge {
  const st = {
    dealWait: new Map<string, Waiter<Deal[]>>(), loginWait: new Map<string, Waiter<LoginResult>>(), objWait: new Map<string, Waiter<{ charts: number; del: number }>>(), drawn: new Map<string, string>(), tradeWait: new Map<string, Waiter<{ ok: boolean; ticket?: number; msg?: string; code?: number; unknown?: boolean }>>(), tradeChain: Promise.resolve() as Promise<unknown>, wantPos: false, positions: null as PositionsSnapshot | null,
    server: null as net.Server | null, sock: null as net.Socket | null, buf: '', connected: false, info: null as Mt5Info | null,
    reqId: 0, pending: new Map<string, Pending>(), last: {} as Record<string, ChartRequest>, unknown: new Set<string>(), lastTick: 0,
    attempt: 0, backoffUntil: 0, lostAt: 0, retry: undefined as ReturnType<typeof setTimeout> | undefined, stopped: true,
    // EA ≥ 1.09: the broker's full symbol list (SYMS), collected chunk by chunk into catalogPart
    catalog: [] as CatalogEntry[], catalogNames: [] as string[], catalogPart: [] as CatalogEntry[], catalogId: '',
    lastWatch: '', sentAs: {} as Record<string, string>,   // last WATCH line; broker name each chart slot was requested as
  };
  const alias = new Map<string, Set<string>>();   // MT5 name -> watchlist names that point to it
  let hooks: Mt5Hooks | null = null, port = 7788;
  const H = (): Mt5Hooks => { if (!hooks) throw new Error('mt5 not started'); return hooks; };
  const tag = id === 'a1' ? '' : ` [${id}]`;

  /** the only writer to the EA. A line holding a control character (an embedded line break would be a second command) is refused, and TRADE goes out only from tradeOne. */
  function send(line: string, allowTrade = false): boolean {
    if (/[\u0000-\u001f\u007f]/.test(line) || (!allowTrade && /^TRADE\|/i.test(line))) { log.warn('mt5', 'ไม่ส่งคำสั่งที่มีอักขระควบคุม/TRADE ที่ไม่ได้มาจากหน้าเทรด'); return false; }
    if (st.sock && !st.sock.destroyed) { st.sock.write(line + '\n'); return true; } return false; }

  function listen(): void {
    const srv = net.createServer((sock) => {
      if (st.sock) {
        log.warn('mt5', `EA ตัวใหม่ต่อเข้าพอร์ต ${port} ขณะที่มีตัวเดิมอยู่ — ใช้ตัวใหม่ (ถ้าเกิดซ้ำ ๆ แปลว่ามี EA 2 ตัวตั้งพอร์ตเดียวกัน)${tag}`);
        try { st.sock.destroy(); } catch (_) { /* already closed */ }
      }
      st.sock = sock; st.buf = ''; sock.setEncoding('utf8'); sock.setNoDelay(true);
      sock.on('data', (d: string) => {
        st.buf += d;
        if (st.buf.length > 20e6) { log.error('mt5', 'ข้อมูลจาก EA ยาวผิดปกติ — ตัดการเชื่อมต่อ' + tag); sock.destroy(); return; }
        let i;
        while ((i = st.buf.indexOf('\n')) >= 0) { const line = st.buf.slice(0, i); st.buf = st.buf.slice(i + 1); if (line.trim()) handle(line); }
      });
      sock.on('close', () => {
        if (st.sock !== sock) return;
        const was = st.connected;
        st.sock = null; st.connected = false; st.positions = null; if (was) st.lostAt = Date.now();
        // an order in flight when the link dropped may or may not have been executed: report it as unknown, do not wait for the timeout
        for (const [k, w] of [...st.tradeWait]) { st.tradeWait.delete(k); w.resolve({ ok: false, unknown: true, msg: 'EA ตัดการเชื่อมต่อ' }); }
        const k = H(); if (k.positions) k.positions(null);
        log.warn('mt5', 'EA ตัดการเชื่อมต่อ' + tag); k.status(); if (k.disconnect) k.disconnect();
      });
      sock.on('error', (e) => log.warn('mt5', 'socket: ' + e.message + tag));
    });
    st.server = srv;
    srv.on('error', (e) => {
      if (st.server !== srv) return;
      // port busy (another app / a second copy) → retry with backoff instead of giving up
      const wait = backoffMs(st.attempt++);
      st.backoffUntil = Date.now() + wait; st.server = null;
      try { srv.close(); } catch (_) { /* not listening */ }
      log.error('mt5', `เปิดพอร์ต MT5 ${port} ไม่ได้: ${e.message} — ลองใหม่ใน ${Math.round(wait / 1000)} วินาที${tag}`);
      clearTimeout(st.retry);
      st.retry = setTimeout(() => { if (!st.stopped && !st.server) listen(); }, wait);
      if (st.retry.unref) st.retry.unref();
      if (hooks) hooks.status();
    });
    srv.listen(port, '127.0.0.1', () => { st.attempt = 0; st.backoffUntil = 0; log.info('mt5', `รอ EA จาก MT5 ที่ 127.0.0.1:${port}${tag}`); if (hooks) hooks.status(); });
  }
  function start(p: number, h: Mt5Hooks): void {
    stop();
    hooks = h; port = p || 7788; st.stopped = false; st.attempt = 0;
    listen();
  }
  function stop(): void {
    st.stopped = true; clearTimeout(st.retry); st.backoffUntil = 0;
    for (const [k, w] of [...st.tradeWait]) { st.tradeWait.delete(k); w.resolve({ ok: false, unknown: true, msg: 'EA ตัดการเชื่อมต่อ' }); }
    if (st.sock) { try { st.sock.destroy(); } catch (_) { /* closed */ } st.sock = null; }
    if (st.server) { try { st.server.close(); } catch (_) { /* closed */ } st.server = null; }
    st.connected = false;
  }

  function handle(line: string): void {
    const m: EAMessage | null = parseEAMessage(line);
    if (!m) { log.warn('mt5', 'ข้อความจาก EA อ่านไม่ได้' + tag, line.slice(0, 200)); return; }
    const k = H();
    switch (m.t) {
      case 'hello': {
        const info: Mt5Info = { broker: m.broker, server: m.server, login: m.login || null, build: m.build || null, offset: m.offset, symbols: m.symbols || [], v: m.v || 1, caps: m.caps || [],
          ...(m.company ? { company: m.company } : {}), ...(m.currency ? { currency: m.currency } : {}), ...(m.port ? { port: m.port } : {}),
          ...(m.bridge ? { bridge: m.bridge, pyv: m.pyv || 0, loggedIn: m.loggedIn !== false } : {}) };
        st.connected = true; st.info = info; st.positions = null; st.lostAt = 0; st.drawn.clear();
        st.catalog = []; st.catalogNames = []; st.catalogPart = []; st.catalogId = ''; st.lastWatch = '';
        log.info('mt5', `EA เชื่อมต่อแล้ว${tag}: ${m.broker} (${m.server})${m.login ? ' #' + m.login : ''}${m.currency ? ' ' + m.currency : ''} เวลา server = GMT${m.offset >= 0 ? '+' : ''}${m.offset / 3600}`, { symbols: (m.symbols || []).slice(0, 40) });
        if (m.port && m.port !== port) log.warn('mt5', `EA ตั้งพอร์ต ${m.port} แต่ต่อเข้าพอร์ต ${port}${tag}`);
        if (supportsSymbols(info.caps)) { st.catalogId = String(++st.reqId); send('SYMS|' + st.catalogId); }
        watch(k.symbols());
        if (st.wantPos && info.caps.includes('pos')) send('POS|1');
        if (info.v < 2) log.warn('mt5', 'EA ใน MT5 เป็นรุ่นเก่า — ติดตั้ง EA ใหม่เพื่อดูออเดอร์/โพซิชันของคุณ (ตั้งค่า → แหล่งราคา → MT5)' + tag);
        Object.values(st.last).forEach(request);   // resend chart requests made before the EA connected
        k.status();
        if (k.hello) k.hello(info);
        break;
      }
      case 'tick': {
        st.lastTick = Date.now();
        const dg = m.dg, ch = m.open ? m.bid - m.open : null;
        const q = { time: new Date(m.ms).toISOString(), bid: m.bid, ask: m.ask, digits: dg, spread: +(m.ask - m.bid).toFixed(dg),
          change: ch == null ? null : +ch.toFixed(dg), changePct: ch == null || !m.open ? null : +((ch / m.open) * 100).toFixed(3) };
        const as = alias.get(m.s), names = new Set([m.s, ...(as || [])]);
        for (const n of names) k.quote({ symbol: n, ...q, ...(as && as.size && n === m.s ? { watched: true } : {}) });
        break;
      }
      case 'bars': {
        const p = st.pending.get(String(m.id)); if (!p) return; st.pending.delete(String(m.id));
        const candles = candlesOf(m.bars);
        log.info('mt5', `ได้แท่งเทียน ${m.s} ${m.tf} ${candles.length} แท่ง${tag}`);
        k.chart({ type: 'chart', slot: p.slot, data: { symbol: p.symbol, history: { candles } } });
        break;
      }
      case 'bar': {
        const slot = m.slot || 'main';
        k.chart({ type: 'chart', slot, data: { symbol: (st.last[slot] || { symbol: m.s }).symbol || m.s, updates: { candles: candlesOf(m.bars) } } });
        break;
      }
      case 'err': {
        const eid = String(m.id);
        const dw = st.dealWait.get(eid); if (dw) { st.dealWait.delete(eid); dw.reject(new Error(m.msg)); break; }
        const p = st.pending.get(eid);
        log.warn('mt5', 'EA: ' + m.msg + tag);
        if (p && m.retry && (p.tries || 0) < 5) { p.tries = (p.tries || 0) + 1; setTimeout(() => sendHist(eid, p), 1500); }   // MT5 is still downloading history
        else if (p) { st.pending.delete(eid); k.chart({ type: 'chartError', slot: p.slot, data: { message: 'MT5: ' + m.msg } }); }
        break;
      }
      case 'unknown':
        // an answer to an older WATCH (sent before the hello that gave the broker's names) is stale: ignore it
        if (!st.lastWatch.slice(6).split(',').includes(m.s)) break;
        if (!st.unknown.has(m.s)) {
          st.unknown.add(m.s);
          if (st.catalogNames.includes(m.s)) log.warn('mt5', `MT5 เพิ่ม ${m.s} เข้า Market Watch ไม่ได้ — Market Watch มีได้สูงสุด 5000 symbol: ลบ symbol ที่ไม่ใช้ออกจาก Market Watch ใน MT5${tag}`);
          else log.warn('mt5', `ไม่พบ ${m.s} ใน MT5${tag} — ชื่อ symbol ของโบรกเกอร์อาจมีคำต่อท้าย เช่น ${m.s}.m / ${m.s}m`);
          k.status();
        }
        break;
      case 'syms': {
        if (String(m.id) !== st.catalogId) break;
        if (st.catalogPart.length < 20000) st.catalogPart.push(...fromWire(m.list));
        if (!m.done) break;
        st.catalog = st.catalogPart; st.catalogNames = st.catalog.map((e) => e.s); st.catalogPart = [];
        log.info('mt5', `รายชื่อ symbol จากโบรกเกอร์ ${st.catalog.length} ตัว${tag}`);
        watch(k.symbols());   // names missing from Market Watch may resolve now
        for (const [slot, o] of Object.entries(st.last)) if (res(o.symbol) !== st.sentAs[slot]) request(o);
        k.status();
        break;
      }
      case 'pos':
        st.positions = { at: Date.now(), acct: m.acct || ({} as EAMessageOf<'pos'>['acct']), positions: m.positions || [], orders: m.orders || [] };
        if (k.positions) k.positions(st.positions);
        break;
      case 'deals': {
        const w = st.dealWait.get(String(m.id)); if (w) { st.dealWait.delete(String(m.id)); w.resolve(m.deals || []); }
        break;
      }
      case 'objs': {
        const w = st.objWait.get(String(m.id)); if (w) { st.objWait.delete(String(m.id)); w.resolve({ charts: m.charts || 0, del: m.del || 0 }); }
        break;
      }
      case 'trade': {
        const w = st.tradeWait.get(String(m.id)); if (w) { st.tradeWait.delete(String(m.id)); w.resolve({ ok: !!m.ok, ...(m.ticket ? { ticket: m.ticket } : {}), ...(m.msg ? { msg: m.msg } : {}), ...(m.code != null ? { code: m.code } : {}) }); }
        break;
      }
      case 'pong': break;
      case 'login': {
        const w = st.loginWait.get(String(m.id)); if (w) { st.loginWait.delete(String(m.id)); w.resolve({ ok: !!m.ok, code: m.code, msg: m.msg, login: m.login, server: m.server, company: m.company }); }
        break;
      }
    }
  }
  function login(o: { login: string; server: string; password: string }): Promise<LoginResult> {
    if (!st.connected || !st.info) return Promise.reject(new Error('ตัวเชื่อม MT5 ยังไม่ได้เชื่อมต่อ'));
    if (!st.info.caps.includes('login')) return Promise.reject(new Error('login จากแอปใช้ได้กับตัวเชื่อม Python เท่านั้น — login ในหน้าต่าง MT5'));
    if (!/^\d{1,20}$/.test(String(o.login).trim())) return Promise.reject(new Error('เลขบัญชีต้องเป็นตัวเลข'));
    const rid = String(++st.reqId);
    return new Promise<LoginResult>((ok, bad) => {
      const t = setTimeout(() => { if (st.loginWait.delete(rid)) bad(new Error('MT5 ไม่ตอบภายใน 75 วินาที')); }, 75000);
      st.loginWait.set(rid, { resolve: (v) => { clearTimeout(t); ok(v); }, reject: (e) => { clearTimeout(t); bad(e); } });
      if (!send(`LOGIN|${rid}|${String(o.login).trim()}|${encField(o.server.trim())}|${encField(o.password)}`)) { st.loginWait.delete(rid); clearTimeout(t); bad(new Error('ส่งข้อมูลให้ตัวเชื่อมไม่ได้ (รหัสผ่านมีอักขระพิเศษที่ใช้ไม่ได้?)')); }
    });
  }
  const show = (on: boolean): boolean => !!(st.info && st.info.caps.includes('login')) && send('SHOW|' + (on ? '1' : '0'));
  const quit = (): boolean => !!(st.info && st.info.bridge === 'python') && send('QUIT');

  function sendHist(hid: string, p: Pending): void {
    const o = p.o;
    send(`HIST|${hid}|${res(o.symbol)}|${TF[o.candleType] || 'H1'}|${o.limit || 1500}|${Math.floor(Date.parse(o.to) / 1000)}`);
  }
  const res = (sym: unknown): string => resolveWith(sym, st.info ? st.info.symbols : [], st.catalogNames);
  function request(o: ChartRequest): void {
    const slot = o.slot || 'main';
    if (o.inclusive) st.last[slot] = o;
    if (!st.connected) { log.info('mt5', `รอ EA เชื่อมต่อก่อนขอแท่งเทียน ${o.symbol}${tag}`); return; }
    const rid = String(++st.reqId), p: Pending = { slot, symbol: o.symbol, o };
    st.pending.set(rid, p);
    st.sentAs[slot] = res(o.symbol);
    sendHist(rid, p);
    if (o.inclusive) send(`SUB|${slot}|${res(o.symbol)}|${TF[o.candleType] || 'H1'}`);
  }
  /** Read-only account data from the EA (v2+): push of positions/orders on/off. */
  function positions(on: boolean): PositionsSnapshot | null {
    st.wantPos = !!on;
    if (st.connected && st.info && st.info.caps.includes('pos')) send('POS|' + (on ? 1 : 0));
    return st.positions;
  }
  /** Deal history (UTC seconds; to = 0 → now). */
  function deals(fromUnix: number, toUnix = 0): Promise<Deal[]> {
    if (!st.connected || !st.info) return Promise.reject(new Error('EA ยังไม่ได้เชื่อมต่อ'));
    if (!st.info.caps.includes('deals')) return Promise.reject(new Error('EA รุ่นเก่า — ติดตั้ง EA ใหม่'));
    const did = String(++st.reqId);
    return new Promise<Deal[]>((ok, bad) => {
      const t = setTimeout(() => { if (st.dealWait.delete(did)) bad(new Error('EA ไม่ตอบ')); }, 15000);
      st.dealWait.set(did, { resolve: (v) => { clearTimeout(t); ok(v); }, reject: (e) => { clearTimeout(t); bad(e); } });
      send(`DEALS|${did}|${Math.floor(fromUnix)}|${Math.floor(toUnix)}`);
    });
  }
  /** send `lines` (the last one is OBJSYNC / OBJCLR) and wait for the EA's answer */
  function drawSend(lines: string[], rid: string, symbol: string, sent: number): Promise<DrawAck> {
    return new Promise<DrawAck>((ok, bad) => {
      const t = setTimeout(() => { if (st.objWait.delete(rid)) bad(new Error('EA ไม่ตอบ')); }, 8000);
      st.objWait.set(rid, { resolve: (v) => { clearTimeout(t); ok({ symbol, sent, ...v }); }, reject: (e) => { clearTimeout(t); bad(e); } });
      for (const l of lines) send(l);
    });
  }
  function canDraw(): void {
    if (!st.connected || !st.info) throw new Error('EA ยังไม่ได้เชื่อมต่อ');
    if (!supportsDraw(st.info.caps)) throw new Error('EA รุ่นเก่า — อัปเดต EA ก่อนจึงจะส่งเส้นที่วาดไปได้');
  }
  function drawSync(symbol: string, objs: WireObj[], force = false): Promise<DrawAck> {
    try { canDraw(); } catch (e) { return Promise.reject(e as Error); }
    const sym = res(symbol), sig = signature(sym, objs);
    if (!force && st.drawn.get(sym) === sig) return Promise.resolve({ symbol: sym, charts: 0, del: 0, sent: 0, unchanged: true });
    const rid = String(++st.reqId);
    return drawSend(syncLines(+rid, sym, objs), rid, sym, objs.length).then((a) => { st.drawn.set(sym, sig); return a; });
  }
  function drawClear(symbol?: string): Promise<DrawAck> {
    try { canDraw(); } catch (e) { return Promise.reject(e as Error); }
    const sym = symbol ? res(symbol) : '*', rid = String(++st.reqId);
    if (sym === '*') st.drawn.clear(); else st.drawn.delete(sym);
    return drawSend([clearLine(+rid, sym)], rid, sym, 0);
  }
  const UNKNOWN_MSG = 'ไม่ทราบผล — ตรวจสอบในรายการออเดอร์';
  /** one TRADE line → the EA's reply; a timeout resolves as unknown (never retried: a second send could open a second order) */
  function tradeOne(it: TradeItem, timeoutMs: number): Promise<{ ok: boolean; ticket?: number; msg?: string; code?: number; unknown?: boolean }> {
    const rid = String(++st.reqId);
    return new Promise((ok) => {
      const t = setTimeout(() => { if (st.tradeWait.delete(rid)) ok({ ok: false, unknown: true, msg: UNKNOWN_MSG }); }, timeoutMs);
      st.tradeWait.set(rid, { resolve: (v) => { clearTimeout(t); ok(v); }, reject: () => { /* never rejected */ } });
      if (!send(toWire(rid, it), true)) { clearTimeout(t); st.tradeWait.delete(rid); ok({ ok: false, msg: 'ไม่ได้ส่ง: EA ไม่ได้เชื่อมต่อ' }); }
    });
  }
  function trade(items: TradeItem[], o: { timeoutMs?: number } = {}): Promise<TradeResult[]> {
    if (!st.connected || !st.info) return Promise.reject(new Error('EA ยังไม่ได้เชื่อมต่อ'));
    if (!supportsTrade(st.info.caps)) return Promise.reject(new Error('EA รุ่นเก่า — อัปเดต EA เป็น 1.10 ขึ้นไปก่อนจึงจะสั่งออเดอร์ได้'));
    const check = validateBatch(items);
    if (!check.ok) return Promise.reject(new Error(check.errors.find(Boolean) || check.error || 'ออเดอร์ไม่ถูกต้อง'));
    const timeoutMs = o.timeoutMs ?? TRADE_TIMEOUT_MS;
    // one batch at a time per account: two windows / double clicks must not interleave their orders
    const run = async (): Promise<TradeResult[]> => {
      const out: TradeResult[] = [];
      for (const [i, it] of items.entries()) {
        const key = itemKey(it, i);
        log.info('mt5', `สั่งออเดอร์ ${it.op}${'symbol' in it ? ' ' + it.symbol : ''}${'ticket' in it ? ' #' + it.ticket : ''}${'vol' in it && it.vol ? ' ' + it.vol + ' lot' : ''}${tag}`);  
        const r = await tradeOne(it, timeoutMs);
        if (r.ok) out.push({ key, ok: true, ...(r.ticket ? { ticket: r.ticket } : {}) });
        else {
          log.warn('mt5', `ออเดอร์ไม่สำเร็จ ${it.op}: ${r.msg || 'code ' + r.code}${tag}`);
          out.push({ key, ok: false, error: r.msg || (r.code != null ? 'โบรกเกอร์ปฏิเสธ (code ' + r.code + ')' : 'ไม่สำเร็จ'), ...(r.unknown ? { unknown: true } : {}) });
        }
      }
      return out;
    };
    const p = st.tradeChain.then(run, run);
    st.tradeChain = p.catch(() => undefined);
    return p;
  }
  function watch(symbols: string[]): void {
    alias.clear();
    const out: string[] = [];
    for (const s of symbols) {
      if (!isSafeSymbol(s)) continue;
      const r = res(s);
      let set = alias.get(r);
      if (!set) { set = new Set(); alias.set(r, set); out.push(r); }
      set.add(s);
      if (r !== s) log.info('mt5', `${s} → ใช้ชื่อใน MT5: ${r}${tag}`);
    }
    const line = 'WATCH|' + out.join(',');
    if (line === st.lastWatch) return;   // same list already sent on this connection (the EA keeps its unknown answers)
    st.unknown.clear();
    if (send(line)) st.lastWatch = line;
  }
  const status = (): Mt5Status => ({ listening: !!st.server, connected: st.connected && !(st.info && st.info.loggedIn === false), linked: st.connected, broker: st.info && st.info.broker, server: st.info && st.info.server,
    symbols: st.info ? st.info.symbols : [], eaVersion: st.info ? st.info.v : null, eaBuild: st.info ? st.info.build || null : null, unknown: [...st.unknown], port, lastTick: st.lastTick,
    login: st.info ? st.info.login : null, currency: (st.info && st.info.currency) || (st.positions && st.positions.acct && st.positions.acct.currency) || null,
    company: st.info ? st.info.company || st.info.broker || null : null, offset: st.info && typeof st.info.offset === 'number' ? st.info.offset : null,
    catalog: st.catalog.length });
  const symbols = (): SymbolCatalog => st.catalog.length ? { from: 'broker', list: st.catalog }
    : st.connected && st.info && st.info.symbols.length ? { from: 'marketwatch', list: st.info.symbols.map((s) => ({ s })) } : { from: 'none', list: [] };
  return { id, start, stop, request, positions, deals, drawSync, drawClear, trade, watch, getPositions: () => st.positions, info: () => st.info, symbols, status,
    link: () => ({ backoffUntil: st.backoffUntil, lostAt: st.lostAt, attempt: st.attempt }), login, show, quit };
}

/** Watchlist names are upper-case and generic (XAUUSD); MT5 names are case-sensitive and often carry a
 *  broker suffix (XAUUSDbrex.). Map each watchlist name to the name this terminal really has. */
/** a symbol the app may put in a line to the EA: no whitespace, control character, `|` or `,` */
export const isSafeSymbol = (s: unknown): boolean => typeof s === 'string' && /^[^\s|,\u0000-\u001f\u007f]+$/.test(s);
export function resolve(symIn: unknown, list: string[] = def.info()?.symbols || []): string {
  const sym = String(symIn || '');
  if (!isSafeSymbol(sym)) return '';
  if (!list.length || list.includes(sym)) return sym;
  const up = sym.toUpperCase(), ci = list.find((x) => x.toUpperCase() === up);
  if (ci) return ci;
  const base = up.replace(/[^A-Z0-9]/g, '');
  const pre = list.filter((x) => x.toUpperCase().replace(/[^A-Z0-9]/g, '').startsWith(base)).sort((a, b) => a.length - b.length);
  return pre[0] || sym;
}

/** Market Watch first (names resolve exactly as before), then the broker's full list (EA ≥ 1.09) for symbols not in Market Watch yet. */
export function resolveWith(sym: unknown, marketWatch: string[], catalog: string[]): string {
  const r = resolve(sym, marketWatch);
  return marketWatch.includes(r) || !catalog.length ? r : resolve(sym, catalog);
}

// the single-link API from before multi-account (unit tests, tools): one default bridge
const def: Bridge = createBridge('a1');
export const start = (p: number, h: Mt5Hooks): void => def.start(p, h);
export const stop = (): void => def.stop();
export const request = (o: ChartRequest): void => def.request(o);
export const positions = (on: boolean): PositionsSnapshot | null => def.positions(on);
export const deals = (fromUnix: number, toUnix = 0): Promise<Deal[]> => def.deals(fromUnix, toUnix);
export const watch = (symbols: string[]): void => def.watch(symbols);

/** MT5 "Experts" folders on this computer (for installing the EA):
 *  macOS: MetaTrader runs in a Wine bottle under ~/Library/Application Support/<bottle>/drive_c/… (or ~/.wine)
 *  Windows: %APPDATA%\MetaQuotes\Terminal\<id>\MQL5\Experts and Program Files installs */
export function findExpertDirs({ home, appData, platform, env = {} }: { home: string; appData: string; platform: string; env?: Record<string, string | undefined> }): string[] {
  const out = new Set<string>();
  const ls = (d: string): string[] => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => path.join(d, x.name)); } catch (_) { return []; } };
  const add = (d: string): void => { const e = path.join(d, 'MQL5', 'Experts'); if (fs.existsSync(e)) out.add(e); };
  const scanDriveC = (c: string): void => {
    for (const pf of ['Program Files', 'Program Files (x86)']) ls(path.join(c, pf)).forEach(add);
    for (const u of ls(path.join(c, 'users'))) ls(path.join(u, 'AppData', 'Roaming', 'MetaQuotes', 'Terminal')).forEach(add);
  };
  if (platform === 'darwin') {
    for (const b of ls(path.join(home, 'Library', 'Application Support'))) if (fs.existsSync(path.join(b, 'drive_c'))) scanDriveC(path.join(b, 'drive_c'));
    if (fs.existsSync(path.join(home, '.wine', 'drive_c'))) scanDriveC(path.join(home, '.wine', 'drive_c'));
  } else if (platform === 'win32') {
    ls(path.join(appData, 'MetaQuotes', 'Terminal')).forEach(add);
    for (const pf of [env.ProgramFiles, env['ProgramFiles(x86)']].filter((x): x is string => !!x)) ls(pf).forEach(add);
  }
  return [...out];
}

/** The wine launcher that runs MT5 on a Mac. MetaQuotes' app ships it in Contents/SharedSupport/wine/bin/wine
 *  (new WoW64 wine: no wine64). Known places first, then a search inside the app bundle, then system wine. */
export function findWine({ appBundles = [], extra }: { appBundles?: string[]; extra?: string[] } = {}): string | null {
  const isFile = (f: string): boolean => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } };
  for (const b of appBundles) {
    for (const rel of ['Contents/SharedSupport/wine/bin', 'Contents/SharedSupport/metatrader5/wine/bin', 'Contents/Resources/wine/bin', 'Contents/SharedSupport/bin']) {
      for (const n of ['wine64', 'wine']) { const f = path.join(b, rel, n); if (isFile(f)) return f; }
    }
  }
  let found: string | null = null;
  const walk = (d: string, depth: number): void => {
    if (found || depth > 6) return;
    let ents: fs.Dirent[]; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch (_) { return; }
    if (path.basename(d) === 'bin') for (const n of ['wine64', 'wine']) { const e = ents.find((x) => x.name === n && x.isFile()); if (e) { found = path.join(d, n); return; } }
    for (const e of ents) if (e.isDirectory() && !/^(lib|lib64|share|include|drive_c|Frameworks)$/.test(e.name)) walk(path.join(d, e.name), depth + 1);
  };
  for (const b of appBundles) walk(path.join(b, 'Contents'), 0);
  if (found) return found;
  const sys = extra || ['/opt/homebrew/bin/wine64', '/opt/homebrew/bin/wine', '/usr/local/bin/wine64', '/usr/local/bin/wine',
    ...(() => { try { return fs.readdirSync('/Applications').filter((n) => /^Wine.*\.app$/.test(n)).flatMap((n) => ['wine64', 'wine'].map((w) => `/Applications/${n}/Contents/Resources/wine/bin/${w}`)); } catch (_) { return []; } })()];
  return sys.find(isFile) || null;
}

export interface Exec { cmd: string; args: string[] }
/** How to start / compile with MT5 on this computer. `missing` set → something was not found. */
export interface LaunchPlan {
  ini: string; iniPath: string; env?: Record<string, string>;
  wine?: string | null; terminal?: string | null; missing?: 'terminal64.exe' | 'wine';
  compile?: Exec | null; editor?: Exec | null; launch?: Exec;
  /** the MT5 data folder (= the install folder for a portable MT5) */
  dataDir?: string;
  /** multi-account: the EA preset that sets this account's port (write it next to the ini before launching) */
  preset?: { path: string; bytes: Buffer };
}
/** Plan how to start MT5 with the EA already on a chart (MT5 "/config:" startup file).
 *  expertsDir: an MQL5/Experts folder from findExpertDirs. Returns null if the folder is not inside a Wine drive_c on macOS.
 *  macOS: MT5 is a Wine bottle, so we run the bottle's wine with WINEPREFIX; Windows runs the exe directly. */
export function planLaunch({ expertsDir, platform, appBundles = [], symbol, period = 'M5', wineCandidates, account, wine: preferWine }:
  { expertsDir: string; platform: string; appBundles?: string[]; symbol?: string; period?: string; wineCandidates?: string[];
    /** macOS: the wine to use when it exists (the app's own, see mt5-bottle.ts); otherwise it is looked up */
    wine?: string | null;
    /** multi-account: per-account ini (config/pricetracker-<id>.ini) whose EA preset sets the EA port input */
    account?: Pick<Mt5Account, 'id' | 'port'> }): LaunchPlan | null {
  const dataDir = path.dirname(path.dirname(expertsDir));            // …/MetaTrader 5 (or Terminal/<id>)
  let installDir = dataDir;
  try { const o = fs.readFileSync(path.join(dataDir, 'origin.txt'), 'utf16le').replace(/^\uFEFF/, '').trim(); if (o && /terminal/i.test(dataDir)) installDir = o; } catch (_) { /* no origin.txt: portable install */ }
  const exe = (n: string): string | null => { for (const x of [n, n.toLowerCase()]) { const f = path.join(installDir, x); if (fs.existsSync(f)) return f; } return null; };
  const terminal = exe('terminal64.exe'), editor = exe('MetaEditor64.exe');
  // data inside the install folder = portable mode (always the case for MT5 on Mac): start it the same way,
  // otherwise MT5 would open a fresh profile without the user's login.
  const portable = installDir === dataDir ? ['/portable'] : [];
  const files = account ? accountFiles(dataDir, account) : null;
  const ini = account ? accountIni(account, { symbol, period }) : ['[StartUp]', 'Expert=PriceTrackerBridge', symbol ? 'Symbol=' + symbol : '', 'Period=' + period,
    '[Experts]', 'Enabled=1', 'AllowLiveTrading=0', 'AllowDllImport=0', 'WebRequest=1', 'WebRequestUrl=http://127.0.0.1', ''].filter((l) => l !== '').join('\r\n') + '\r\n';
  const iniPath = files ? files.iniPath : path.join(dataDir, 'config', 'pricetracker-start.ini');
  const x = { dataDir, ...(account && files ? { preset: { path: files.presetPath, bytes: presetBytes(account) } } : {}) };
  const ea = path.join(expertsDir, 'PriceTrackerBridge.mq5');
  if (platform === 'darwin') {
    const i = expertsDir.indexOf(path.sep + 'drive_c' + path.sep); if (i < 0) return null;
    const prefix = expertsDir.slice(0, i), win = (f: string): string => 'C:' + f.slice(i + 8).split(path.sep).join('\\');
    const wine = (() => { if (preferWine) { try { if (fs.statSync(preferWine).isFile()) return preferWine; } catch (_) { /* gone: look it up */ } } return findWine({ appBundles, extra: wineCandidates }); })();
    if (!terminal || !wine) return { ...x, terminal, wine, ini, iniPath, missing: !terminal ? 'terminal64.exe' : 'wine' };
    // same WINEPREFIX as the running MT5: wine reuses its wineserver instead of starting a second one
    return { ...x, ini, iniPath, wine, env: { WINEPREFIX: prefix, WINEDEBUG: '-all' },
      compile: editor ? { cmd: wine, args: [win(editor), '/compile:' + win(ea), '/log'] } : null,
      editor: editor ? { cmd: wine, args: [win(editor), win(ea)] } : null,
      launch: { cmd: wine, args: [win(terminal), ...portable, '/config:' + win(iniPath)] } };
  }
  if (!terminal) return { ...x, ini, iniPath, missing: 'terminal64.exe' };
  return { ...x, ini, iniPath, env: {},
    compile: editor ? { cmd: editor, args: ['/compile:' + ea, '/log'] } : null,
    editor: editor ? { cmd: editor, args: [ea] } : null,
    launch: { cmd: terminal, args: [...portable, '/config:' + iniPath] } };
}

export const getPositions = (): PositionsSnapshot | null => def.getPositions();
export const status = (): Mt5Status => def.status();
