// Client side of the remote channel (web / Android): pairing, saved device identity, sealed rpc + long-poll loop with backoff.
// Pure on purpose: storage, HTTP transport, clock and sleep are injected, so it runs in Node tests with a fake transport.
// The wiring (localStorage, fetch / CapacitorHttp) is in src/platform/remote-client.ts. Protocol + crypto: remote-proto.ts.
// Secrets: the device secret key lives only in the injected storage. Nothing in here puts a key, a pairing code or a payload
// into the log callback or into a URL (the code goes only into the sealed handshake body).
import { ClientSession, b64dec, b64enc, decodePairingCode, extractPairCode, newKeyPair, openPairAck, pairRequest } from './remote-proto';
import type { KeyPair } from './remote-proto';

export type HostState = 'unpaired' | 'connecting' | 'connected' | 'offline' | 'revoked' | 'error';
export interface RemoteStorage { read(): string | null; write(v: string): void; clear(): void }
export interface HttpReply { status: number; body: string }
export interface RemoteTransport { post(url: string, body: string, timeoutMs: number): Promise<HttpReply> }
export interface RemoteQuote { symbol: string; time: string; bid: number; ask: number; digits: number; spread: number; change: number | null; changePct: number | null }
export interface HostInfo { state: HostState; error: string; paired: boolean; id: string; login: unknown; broker: string | null; server: string | null; mt5Connected: boolean; symbols: string[]; hostSecure: boolean; lastOk: number }
interface Saved { v: 1; hostPk: string; hosts: string[]; port: number; pk: string; sk: string; name: string; id: string }
export interface RemoteClientOpts {
  storage: RemoteStorage; transport: RemoteTransport;
  deviceName?: string;
  /** web: the origin the page was served from (http://<host>:8788) — tried first, it is same-origin (no CORS, no mixed content) */
  sameOrigin?: string;
  now?: () => number; sleep?: (ms: number) => Promise<void>;
  log?: (level: 'info' | 'warn' | 'error', msg: string) => void;
  backoffMs?: { min: number; max: number };
}

const RPC_TIMEOUT = 10000, POLL_TIMEOUT = 35000, TRADE_TIMEOUT = 45000;   // an order waits for MT5's answer
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const urlOf = (h: string, port: number): string => `http://${h.includes(':') ? `[${h}]` : h}:${port}`;
export const PAIR_ERRORS: Record<string, string> = {
  'bad-code': 'รหัสจับคู่ไม่ถูกต้อง', expired: 'รหัสจับคู่หมดอายุ — สร้างรหัสใหม่ในแอปบนคอม', 'bad-secret': 'รหัสจับคู่ผิดหรือถูกใช้ไปแล้ว — สร้างรหัสใหม่',
  'no-pairing': 'เครื่องหลักยังไม่ได้กด "สร้างรหัสจับคู่" หรือรหัสหมดอายุ', 'rate-limited': 'ลองบ่อยเกินไป รอสักครู่', unreachable: 'ติดต่อเครื่องหลักไม่ได้ — ต้องอยู่ใน Wi-Fi เดียวกัน และเปิดการเชื่อมต่อจากมือถือ/เว็บในแอปบนคอม',
  'bad-ack': 'คำตอบจากเครื่องหลักไม่ถูกต้อง',
};

export class RemoteClient {
  private o: RemoteClientOpts; private saved: Saved | null = null; private session: ClientSession | null = null; private pollSession: ClientSession | null = null;
  private st: HostState = 'unpaired'; private err = ''; private lastOk = 0;
  private skewSec: number | null = null; private status: Record<string, unknown> = {}; private symbols: string[] = [];
  private quoteCbs: Array<(q: RemoteQuote[]) => void> = []; private stateCbs: Array<() => void> = [];
  private running = false; private gen = 0; private base = 0; private chain: Promise<unknown> = Promise.resolve(); private pollChain: Promise<unknown> = Promise.resolve();
  constructor(o: RemoteClientOpts) { this.o = o; this.load(); }
  private now = (): number => (this.o.now || Date.now)();
  private sleep = (ms: number): Promise<void> => (this.o.sleep ? this.o.sleep(ms) : new Promise((r) => setTimeout(r, ms)));
  private log(level: 'info' | 'warn' | 'error', msg: string): void { try { this.o.log?.(level, msg); } catch (_) { /* logger failed */ } }
  onQuotes(cb: (q: RemoteQuote[]) => void): void { this.quoteCbs.push(cb); }
  onState(cb: () => void): void { this.stateCbs.push(cb); }
  private set(st: HostState, err = ''): void { if (st === this.st && err === this.err) return; this.st = st; this.err = err; for (const f of this.stateCbs) try { f(); } catch (_) { /* listener failed */ } }

  private load(): void {
    try {
      const raw = this.o.storage.read(); if (!raw) return;
      const s = JSON.parse(raw) as Saved;
      const hostPk = b64dec(s.hostPk), pk = b64dec(s.pk), sk = b64dec(s.sk);
      if (s.v !== 1 || !hostPk || !pk || !sk || !Array.isArray(s.hosts) || !s.hosts.length || !(s.port > 0)) throw new Error('bad');
      this.saved = s; this.newSessions({ publicKey: pk, secretKey: sk }, hostPk);
      this.st = 'connecting';
    } catch (_) { this.saved = null; this.session = null; this.pollSession = null; this.o.storage.clear(); }
  }
  private candidates(): string[] {
    if (!this.saved) return [];
    const list = this.saved.hosts.map((h) => urlOf(h, this.saved!.port));
    return this.o.sameOrigin ? [this.o.sameOrigin, ...list.filter((u) => u !== this.o.sameOrigin)] : list;
  }
  info(): HostInfo {
    const m = isObj(this.status.mt5) ? this.status.mt5 : {};
    return { state: this.st, error: this.err, paired: !!this.saved, id: this.saved?.id || '', login: m.login ?? null, broker: (m.broker as string) ?? null, server: (m.server as string) ?? null,
      mt5Connected: !!m.connected, symbols: this.symbols.slice(), hostSecure: this.candidates().every((u) => u.startsWith('https:')), lastOk: this.lastOk };
  }
  /** the host status object (publicStatus) as last read, for the status events of the app */
  hostStatus(): Record<string, unknown> { return this.status; }

  // ------------------------------------------------------------ pairing
  /** input: the pairing link from the desktop's QR (…/app/#pair=CODE) or the bare code */
  async pair(input: string): Promise<{ ok: true } | { ok: false; error: string }> {
    const d = decodePairingCode(extractPairCode(input));
    if (!d) return { ok: false, error: PAIR_ERRORS['bad-code'] };
    if (d.expires < this.now()) return { ok: false, error: PAIR_ERRORS.expired };
    const keys: KeyPair = newKeyPair();
    const body = JSON.stringify(pairRequest(d.secret, keys.publicKey, this.o.deviceName || 'Web'));
    let lastErr = 'unreachable';
    const bases = [...(this.o.sameOrigin ? [this.o.sameOrigin] : []), ...d.hosts.map((h) => urlOf(h, d.port))];
    for (const base of bases) {
      let r: HttpReply;
      try { r = await this.o.transport.post(base + '/remote/v1/pair', body, RPC_TIMEOUT); } catch (_) { continue; }
      let j: unknown = null; try { j = JSON.parse(r.body); } catch (_) { /* not json */ }
      if (r.status === 200) {
        const ack = openPairAck(j, d.hostPk, keys.secretKey);
        if (!ack) { lastErr = 'bad-ack'; continue; }
        this.stop();
        this.saved = { v: 1, hostPk: b64enc(d.hostPk), hosts: d.hosts, port: d.port, pk: b64enc(keys.publicKey), sk: b64enc(keys.secretKey), name: this.o.deviceName || 'Web', id: ack.id };
        this.o.storage.write(JSON.stringify(this.saved));
        this.newSessions(keys, d.hostPk);
        this.status = {}; this.symbols = []; this.base = 0; this.set('connecting');
        this.log('info', `จับคู่กับเครื่องหลักแล้ว (อุปกรณ์ ${ack.id})`);
        this.start();
        return { ok: true };
      }
      lastErr = isObj(j) && typeof j.error === 'string' ? j.error : 'unreachable';
      if (lastErr !== 'unreachable') break;   // the host answered: another address would answer the same
    }
    this.log('warn', 'จับคู่ไม่สำเร็จ: ' + lastErr);
    return { ok: false, error: PAIR_ERRORS[lastErr] || 'จับคู่ไม่สำเร็จ (' + lastErr + ')' };
  }
  forget(): void {
    this.stop(); this.o.storage.clear(); this.saved = null; this.session = null; this.pollSession = null; this.status = {}; this.symbols = []; this.set('unpaired');
  }

  // ------------------------------------------------------------ rpc (one request at a time: the host refuses a lower counter)
  /** two sessions with the same keys: the host keeps a separate replay counter for /rpc and /poll, so the long poll has its own queue */
  private newSessions(keys: KeyPair, hostPk: Uint8Array): void {
    this.session = new ClientSession({ keys, hostPk, now: this.o.now }); this.pollSession = new ClientSession({ keys, hostPk, now: this.o.now });
  }
  private enqueue<T>(fn: () => Promise<T>, poll = false): Promise<T> {
    const prev = poll ? this.pollChain : this.chain, p = prev.then(fn, fn), done = p.catch(() => undefined);
    if (poll) this.pollChain = done; else this.chain = done;
    return p;
  }
  call(method: string, args?: unknown, kind: 'rpc' | 'poll' = 'rpc', timeoutMs?: number): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
    return this.enqueue(async () => {
      const s = kind === 'poll' ? this.pollSession : this.session; if (!s) return { ok: false as const, error: 'unpaired' };
      const urls = this.candidates(); const base = urls[this.base % urls.length];
      const { env, counter } = s.request(method, args);
      let r: HttpReply;
      try { r = await this.o.transport.post(`${base}/remote/v1/${kind}`, JSON.stringify(env), timeoutMs || (kind === 'poll' ? POLL_TIMEOUT : RPC_TIMEOUT)); }
      catch (_) { this.base++; return { ok: false as const, error: 'network' }; }   // next call tries the next saved address
      let j: unknown = null; try { j = JSON.parse(r.body); } catch (_) { /* not json */ }
      if (r.status === 200 || r.status === 403) return s.reply(j, counter);
      if (isObj(j) && typeof j.skewSec === 'number') this.skewSec = j.skewSec;
      return { ok: false as const, error: isObj(j) && typeof j.error === 'string' ? j.error : 'http-' + r.status };
    }, kind === 'poll');
  }
  positions(): Promise<unknown> { return this.call('positions').then((r) => (r.ok ? r.data : Promise.reject(new Error(r.error)))); }
  deals(days: number): Promise<unknown> { return this.call('deals', { days }).then((r) => (r.ok ? r.data : Promise.reject(new Error(r.error)))); }
  history(o: { symbol: string; candleType: number; limit?: number; to?: string }): Promise<unknown> {
    return this.call('history', { symbol: o.symbol, candleType: o.candleType, limit: o.limit, to: o.to }).then((r) => (r.ok ? r.data : Promise.reject(new Error(r.error))));
  }
  tradeSettings(): Promise<unknown> { return this.call('tradeSettings').then((r) => (r.ok ? r.data : Promise.reject(new Error(r.error)))); }
  /** orders → the desktop, which checks them again (runTrade) and sends them to MT5. A lost reply is reported as 'unknown'. */
  trade(req: unknown): Promise<unknown> {
    return this.call('trade', req, 'rpc', TRADE_TIMEOUT).then((r) => {
      if (r.ok) return r.data;
      throw new Error(r.error === 'network' ? 'ไม่ทราบผล: การเชื่อมต่อกับเครื่องหลักหลุดระหว่างส่ง — ตรวจในรายการออเดอร์ของ MT5' : r.error === 'forbidden' ? 'เครื่องหลักไม่รับออเดอร์จากมือถือ' : r.error);
    });
  }

  // ------------------------------------------------------------ poll loop
  start(): void { if (this.running || !this.saved) return; this.running = true; const g = ++this.gen; void this.loop(g); }
  stop(): void { this.running = false; this.gen++; }
  private emit(list: unknown[]): void {
    const out = list.filter((q): q is RemoteQuote => isObj(q) && typeof q.symbol === 'string' && typeof q.bid === 'number');
    if (out.length) for (const f of this.quoteCbs) try { f(out); } catch (_) { /* listener failed */ }
  }
  private async loop(g: number): Promise<void> {
    const bo = this.o.backoffMs || { min: 1000, max: 30000 };
    let fails = 0, since = -1, lastStatus = 0;
    const live = (): boolean => this.running && g === this.gen;
    while (live()) {
      let err = '';
      try {
        if (since < 0) {   // (re)sync: hello, then a full snapshot, then follow the event sequence
          const h = await this.call('hello'); if (!live()) return; if (!h.ok) throw new Error(h.error);
          const q = await this.call('quotes'); if (!live()) return; if (!q.ok) throw new Error(q.error);
          since = isObj(h.data) && typeof h.data.seq === 'number' ? h.data.seq : 0;
          if (isObj(q.data)) this.emit(Object.values(q.data));
          const sy = await this.call('symbols'); if (sy.ok && Array.isArray(sy.data)) this.symbols = sy.data.filter((x): x is string => typeof x === 'string');
          lastStatus = 0; this.lastOk = this.now(); this.set('connected');   // a long poll can hold 25 s: show 'connected' as soon as the snapshot is in
        }
        if (this.now() - lastStatus > 15000) { const s = await this.call('status'); if (!live()) return; if (s.ok && isObj(s.data)) { this.status = s.data; lastStatus = this.now(); } else if (!s.ok) throw new Error(s.error); }
        const p = await this.call('poll', { since }, 'poll'); if (!live()) return;
        if (!p.ok) throw new Error(p.error);
        const d = isObj(p.data) ? p.data : {};
        this.lastOk = this.now(); fails = 0; this.set('connected');
        if (d.gap === true) { since = -1; continue; }
        if (typeof d.seq === 'number') since = d.seq;
        if (Array.isArray(d.events)) this.emit(d.events.map((e) => (isObj(e) ? e.q : null)));
        continue;
      } catch (e) { err = (e as Error).message; }
      if (!live()) return;
      since = -1;
      if (err === 'unauthorized') { this.set('revoked', 'เครื่องหลักยกเลิกการจับคู่อุปกรณ์นี้แล้ว — จับคู่ใหม่'); this.running = false; this.log('warn', 'อุปกรณ์ถูกยกเลิกการจับคู่'); return; }
      fails++;
      this.set(fails > 1 || this.st === 'connected' ? 'offline' : 'connecting', err === 'stale' ? `นาฬิกาเครื่องนี้ต่างจากเครื่องหลักเกิน 2 นาที${this.skewSec === null ? '' : ` (${this.skewSec > 0 ? 'เร็วกว่า' : 'ช้ากว่า'} ${Math.abs(this.skewSec)} วินาที)`} — ตั้งเวลาให้ตรงกัน` : '');
      if (fails === 1) this.log('warn', 'การเชื่อมต่อเครื่องหลักขัดข้อง: ' + err);
      await this.sleep(Math.min(bo.max, bo.min * 2 ** Math.min(fails - 1, 10)));
    }
  }
}
