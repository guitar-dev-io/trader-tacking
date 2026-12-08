// Remote channel protocol (host ⇄ paired phone / browser): pure functions and classes, no I/O, no Electron.
// Used by the desktop host (src/main/remote.ts) and, as a normal TS import, by the web / Android client (FEAT-003).
//
// Crypto: tweetnacl (pure JS: works on plain-HTTP pages where crypto.subtle does not exist, and in the Android WebView).
//  • every request / reply is a nacl.box between the device key pair and the host key pair, with a 24-byte nonce =
//    16 random bytes (per sender session) + 8-byte big-endian counter
//  • replay protection on the host: the counter of a device must be larger than the last one seen, and the timestamp inside the
//    sealed request must be within ±120 s of the host clock
//  • pairing: the pairing code (shown on the desktop only) carries the host public key and a 128-bit one-time secret; the
//    client sends its public key sealed with nacl.secretbox under a key derived from that secret; the host answers with an
//    ack sealed (nacl.box) to the new device key. The secret is single use, expires after 120 s and dies after 5 wrong tries.
//  • READ_METHODS + 'trade' is the whole surface: anything else is answered {error:'forbidden'} before any hook is called.
//    'trade' only reaches a hook when the host passes one (hooks.trade): the host runs it through runTrade() with ITS OWN
//    settings (trading on, accepted rules, live switch, lot caps) and a separate "phone may send orders" switch, off by default.
//  • pairing link (QR on the desktop): http://<lan ip>:<port>/app/#pair=<code> — the code sits in the #fragment, which a browser
//    never sends to a server, so it is not in any request line or log.
import nacl from 'tweetnacl';

export const PROTO_VERSION = 1;
/** the only methods a paired device can call (read-only). 'trade', 'cmd', 'settings', 'draw'… are not here and never reach a hook. */
export const READ_METHODS = ['hello', 'quotes', 'symbols', 'status', 'positions', 'deals', 'poll', 'history', 'tradeSettings'] as const;
/** the one method that changes something: only with hooks.trade (host side gate), never via dispatchRead */
export const TRADE_METHOD = 'trade';
export type ReadMethod = typeof READ_METHODS[number];
export const SKEW_MS = 120_000;            // accepted clock difference between client and host
export const PAIR_TTL_MS = 120_000;        // a pairing code lives 2 minutes
export const PAIR_MAX_TRIES = 5;           // wrong secrets before the pairing code is invalidated
export const MAX_DEAL_DAYS = 365;          // same cap as the local API
export const MAX_HISTORY_BARS = 1500;      // candles per history call
export const RING_SIZE = 500;              // quote events kept for poll

// ---------------------------------------------------------------- bytes / base64url / json
export type Bytes = Uint8Array;
const te = new TextEncoder(), td = new TextDecoder();
export const utf8 = (s: string): Bytes => te.encode(s);
export const unutf8 = (b: Bytes): string => td.decode(b);
export function b64enc(b: Bytes): string {
  let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** strict: only the base64url alphabet, null on anything else (no exceptions) */
export function b64dec(s: unknown): Bytes | null {
  if (typeof s !== 'string' || s.length > 200_000 || !/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch (_) { return null; }
}
const concat = (...a: Bytes[]): Bytes => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
const parseJson = (b: Bytes): unknown => { try { return JSON.parse(unutf8(b)); } catch (_) { return undefined; } };
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

// ---------------------------------------------------------------- keys
export interface KeyPair { publicKey: Bytes; secretKey: Bytes }
export const newKeyPair = (): KeyPair => nacl.box.keyPair();
export const randomBytes = (n: number): Bytes => nacl.randomBytes(n);
/** device id = first 8 bytes of SHA-512(public key), hex (stable, public, derived from the key) */
export function deviceId(pk: Bytes): string {
  return Array.from(nacl.hash(pk).subarray(0, 8), (x) => x.toString(16).padStart(2, '0')).join('');
}
/** short name shown in the device list: printable, ≤ 40 chars */
export function cleanName(x: unknown): string {
  // eslint-disable-next-line no-control-regex
  const s = String(x ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40);
  return s || 'อุปกรณ์';
}

// ---------------------------------------------------------------- nonce = random prefix (16) + counter (8, big endian)
export function makeNonce(prefix: Bytes, counter: number): Bytes {
  if (prefix.length !== 16) throw new Error('nonce prefix must be 16 bytes');
  if (!Number.isSafeInteger(counter) || counter < 0) throw new Error('bad counter');
  const n = new Uint8Array(24); n.set(prefix, 0);
  const v = new DataView(n.buffer); v.setUint32(16, Math.floor(counter / 2 ** 32)); v.setUint32(20, counter % 2 ** 32);
  return n;
}
export function nonceCounter(nonce: Bytes): number {
  const v = new DataView(nonce.buffer, nonce.byteOffset, nonce.length), hi = v.getUint32(16), lo = v.getUint32(20);
  return hi * 2 ** 32 + lo;   // callers reject unsafe values
}

// ---------------------------------------------------------------- envelope
/** on the wire: JSON {d: device id (clear, only on rpc/poll), n: nonce, c: ciphertext}, both base64url */
export interface Envelope { d?: string; n: string; c: string }
export function parseEnvelope(x: unknown): Envelope | null {
  if (!isObj(x) || typeof x.n !== 'string' || typeof x.c !== 'string') return null;
  if (x.d !== undefined && (typeof x.d !== 'string' || !/^[0-9a-f]{16}$/.test(x.d))) return null;
  const n = b64dec(x.n); if (!n || n.length !== 24 || !b64dec(x.c)) return null;
  return { d: x.d as string | undefined, n: x.n, c: x.c };
}
export function seal(payload: unknown, nonce: Bytes, theirPk: Bytes, mySk: Bytes, id?: string): Envelope {
  const c = nacl.box(utf8(JSON.stringify(payload)), nonce, theirPk, mySk);
  const e: Envelope = { n: b64enc(nonce), c: b64enc(c) }; if (id) e.d = id;
  return e;
}
/** null = tampered / wrong key / malformed */
export function open(env: Envelope, theirPk: Bytes, mySk: Bytes): { payload: unknown; nonce: Bytes } | null {
  const n = b64dec(env.n), c = b64dec(env.c);
  if (!n || !c || n.length !== 24) return null;
  const p = nacl.box.open(c, n, theirPk, mySk); if (!p) return null;
  const payload = parseJson(p); if (payload === undefined) return null;
  return { payload, nonce: n };
}

// ---------------------------------------------------------------- pairing code
export interface PairingCode { v: 1; h: string[]; p: number; k: string; s: string; e: number }
export function encodePairingCode(o: { hosts: string[]; port: number; hostPk: Bytes; secret: Bytes; expires: number }): string {
  const c: PairingCode = { v: 1, h: o.hosts, p: o.port, k: b64enc(o.hostPk), s: b64enc(o.secret), e: o.expires };
  return b64enc(utf8(JSON.stringify(c)));
}
export interface DecodedPairing { hosts: string[]; port: number; hostPk: Bytes; secret: Bytes; expires: number }
/** strict validation; null = not a valid pairing code (never throws) */
export function decodePairingCode(code: unknown): DecodedPairing | null {
  if (typeof code !== 'string' || code.length > 2048) return null;
  const raw = b64dec(code.trim()); if (!raw) return null;
  const o = parseJson(raw);
  if (!isObj(o) || o.v !== 1 || !Array.isArray(o.h) || o.h.length < 1 || o.h.length > 8) return null;
  if (!o.h.every((h) => typeof h === 'string' && /^[A-Za-z0-9.:-]{1,253}$/.test(h))) return null;
  if (typeof o.p !== 'number' || !Number.isInteger(o.p) || o.p < 1024 || o.p > 65535) return null;
  const k = b64dec(o.k), s = b64dec(o.s);
  if (!k || k.length !== 32 || !s || s.length !== 16) return null;
  if (typeof o.e !== 'number' || !Number.isFinite(o.e) || o.e <= 0) return null;
  return { hosts: o.h as string[], port: o.p, hostPk: k, secret: s, expires: o.e };
}
/** the link the desktop shows as a QR code: opens the web client served by the desktop, which pairs from the #fragment */
export function pairLink(host: string, port: number, code: string): string {
  return `http://${host.includes(':') ? `[${host}]` : host}:${port}/app/#pair=${code}`;
}
/** what the user pasted / scanned: a pairing link (…#pair=CODE or ?pair=CODE) or the bare code → the code, '' when none */
export function extractPairCode(input: unknown): string {
  const s = String(input ?? '').trim();
  if (!s || s.length > 4096) return '';
  const m = /[#?&]pair=([A-Za-z0-9_-]+)/.exec(s);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]+$/.test(s) ? s : '';
}
const pairKey = (secret: Bytes): Bytes => nacl.hash(concat(utf8('pt-remote-pair-v1'), secret)).subarray(0, 32);

/** client → host (POST /remote/v1/pair): the client's public key + name sealed under the one-time secret */
export function pairRequest(secret: Bytes, clientPk: Bytes, name: string): Envelope {
  const nonce = nacl.randomBytes(24);
  const c = nacl.secretbox(utf8(JSON.stringify({ pk: b64enc(clientPk), name: cleanName(name) })), nonce, pairKey(secret));
  return { n: b64enc(nonce), c: b64enc(c) };
}
/** client: open the host's ack (sealed to our key); null = not from the host we were told to pair with */
export function openPairAck(env: unknown, hostPk: Bytes, clientSk: Bytes): { id: string } | null {
  const e = parseEnvelope(env); if (!e) return null;
  const o = open(e, hostPk, clientSk);
  const p = o?.payload;
  return isObj(p) && p.ok === true && typeof p.id === 'string' ? { id: p.id } : null;
}

export type PairResult =
  | { ok: true; device: { id: string; pk: Bytes; name: string }; reply: Envelope }
  | { ok: false; error: 'no-pairing' | 'bad-request' | 'bad-secret' };
/** Host side of pairing: one pending code at a time (a new one replaces the old). */
export class PairingManager {
  private secret: Bytes | null = null; private expires = 0; private tries = 0; private lockedOut = false;
  constructor(private o: { hostKeys: KeyPair; now?: () => number; random?: (n: number) => Bytes; ttlMs?: number; maxTries?: number }) {}
  private now = (): number => (this.o.now || Date.now)();
  /** start a pairing: returns the code to show on the desktop (never log it) */
  start(hosts: string[], port: number): { code: string; expiresAt: number } {
    this.secret = (this.o.random || randomBytes)(16); this.tries = 0; this.lockedOut = false;
    this.expires = this.now() + (this.o.ttlMs ?? PAIR_TTL_MS);
    return { code: encodePairingCode({ hosts, port, hostPk: this.o.hostKeys.publicKey, secret: this.secret, expires: this.expires }), expiresAt: this.expires };
  }
  cancel(): void { this.secret = null; this.tries = 0; }
  /** true when the pending code was cancelled by too many wrong tries (until the next start) */
  get locked(): boolean { return this.lockedOut; }
  get pending(): boolean { return !!this.secret && this.now() <= this.expires; }
  handle(body: unknown): PairResult {
    if (this.secret && this.now() > this.expires) this.cancel();
    if (!this.secret) return { ok: false, error: 'no-pairing' };
    const env = parseEnvelope(body); if (!env) return { ok: false, error: 'bad-request' };
    const n = b64dec(env.n)!, c = b64dec(env.c)!;
    const plain = nacl.secretbox.open(c, n, pairKey(this.secret));
    if (!plain) {
      if (++this.tries >= (this.o.maxTries ?? PAIR_MAX_TRIES)) { this.cancel(); this.lockedOut = true; }
      return { ok: false, error: 'bad-secret' };
    }
    this.cancel();   // single use, whatever happens next
    const p = parseJson(plain);
    const pk = isObj(p) ? b64dec(p.pk) : null;
    if (!isObj(p) || !pk || pk.length !== 32) return { ok: false, error: 'bad-request' };
    const id = deviceId(pk), name = cleanName(p.name);
    const reply = seal({ ok: true, id, t: this.now() }, (this.o.random || randomBytes)(24), pk, this.o.hostKeys.secretKey);
    return { ok: true, device: { id, pk, name }, reply };
  }
}

// ---------------------------------------------------------------- replay guard (host)
/** counter must grow per device and the timestamp must be within ±SKEW_MS. Counters below `floor` (the host start time × 1000)
 *  are refused too, so a request recorded before a host restart cannot be replayed after it. */
export class ReplayGuard {
  private last = new Map<string, number>();
  constructor(private o: { now?: () => number; floor?: number; skewMs?: number } = {}) {}
  /** checks and, when fine, records. 'stale' = clock difference too large, 'replay' = counter not new */
  accept(id: string, counter: number, ts: number): 'ok' | 'replay' | 'stale' {
    const now = (this.o.now || Date.now)();
    if (typeof ts !== 'number' || !Number.isFinite(ts) || Math.abs(now - ts) > (this.o.skewMs ?? SKEW_MS)) return 'stale';
    if (!Number.isSafeInteger(counter) || counter < (this.o.floor ?? 0) || counter <= (this.last.get(id) ?? -1)) return 'replay';
    this.last.set(id, counter); return 'ok';
  }
  forget(id: string): void { this.last.delete(id); }
}

// ---------------------------------------------------------------- rate limiter (per IP, injected clock)
export class RateLimiter {
  private b = new Map<string, { tokens: number; at: number; fails: number[]; blockedUntil: number }>();
  private o: { now: () => number; ratePerSec: number; maxFails: number; failWindowMs: number; blockMs: number };
  constructor(o: Partial<{ now: () => number; ratePerSec: number; maxFails: number; failWindowMs: number; blockMs: number }> = {}) {
    this.o = { now: Date.now, ratePerSec: 30, maxFails: 5, failWindowMs: 60_000, blockMs: 300_000, ...o };
  }
  private get(ip: string) {
    let e = this.b.get(ip);
    if (!e) {
      if (this.b.size > 2048) { const t = this.o.now(); for (const [k, v] of this.b) if (v.blockedUntil <= t && t - v.at > 60_000) this.b.delete(k); }
      e = { tokens: this.o.ratePerSec, at: this.o.now(), fails: [], blockedUntil: 0 }; this.b.set(ip, e);
    }
    return e;
  }
  /** one request from `ip`: false = blocked or over 30 req/s */
  allow(ip: string): boolean {
    const e = this.get(ip), t = this.o.now();
    if (t < e.blockedUntil) return false;
    e.tokens = Math.min(this.o.ratePerSec, e.tokens + (t - e.at) / 1000 * this.o.ratePerSec); e.at = t;
    if (e.tokens < 1) return false;
    e.tokens -= 1; return true;
  }
  /** a failed authentication: 5 within a minute → blocked for 5 minutes */
  fail(ip: string): void {
    const e = this.get(ip), t = this.o.now();
    e.fails = e.fails.filter((x) => t - x < this.o.failWindowMs); e.fails.push(t);
    if (e.fails.length >= this.o.maxFails) { e.blockedUntil = t + this.o.blockMs; e.fails = []; }
  }
  blocked(ip: string): boolean { return this.o.now() < this.get(ip).blockedUntil; }
}

// ---------------------------------------------------------------- quote events for poll
export interface QuoteLike { symbol: string }
export interface QuoteEvent { seq: number; q: QuoteLike }
export class QuoteRing {
  private ev: QuoteEvent[] = []; private n = 0;
  constructor(private size = RING_SIZE) {}
  get head(): number { return this.n; }
  push(q: QuoteLike): number { this.ev.push({ seq: ++this.n, q }); if (this.ev.length > this.size) this.ev.splice(0, this.ev.length - this.size); return this.n; }
  /** events newer than `since`; gap = some were dropped from the ring (the client should re-read `quotes`) */
  since(since: number, limit = 200): { seq: number; events: QuoteEvent[]; gap: boolean } {
    const s = Number.isFinite(since) && since >= 0 ? Math.floor(since) : 0;
    const first = this.ev.length ? this.ev[0].seq : this.n + 1;
    const gap = s > this.n || (this.n > 0 && s < first - 1);   // s > n: the host restarted since the client's last poll
    const events = this.ev.filter((e) => e.seq > s).slice(0, limit);
    return { seq: events.length ? events[events.length - 1].seq : Math.min(s, this.n), events, gap };
  }
}

/** Host side: seals replies to a device (random prefix per process + counter). The payload echoes the request counter `re`. */
export class ReplySealer {
  private prefix = nacl.randomBytes(16); private counter = 0;
  constructor(private hostSk: Bytes) {}
  seal(re: number, r: DispatchResult, devicePk: Bytes): Envelope {
    return seal(r.ok ? { re, ok: true, data: r.data } : { re, ok: false, error: r.error }, makeNonce(this.prefix, ++this.counter), devicePk, this.hostSk);
  }
}

// ---------------------------------------------------------------- request dispatch (read-only)
/** candleType: the app's timeframe index (0 = M1 … 6 = W1, src/main/mt5.ts TF) */
export interface HistoryArgs { symbol: string; candleType: number; limit: number; to: string }
export interface RemoteHooks {
  quotes(): Record<string, unknown>;
  symbols(): string[];
  status(): unknown;
  positions(): Promise<unknown>;
  deals(from: number, to: number): Promise<unknown>;
  /** candles of one symbol / timeframe (absent = the phone builds bars from live ticks only) */
  history?(o: HistoryArgs): Promise<unknown>;
  /** the host's trading switches as the phone may see them (enabled = trading on AND phone orders allowed) */
  tradeSettings?(): unknown;
  /** orders from a paired device: the host gate (runTrade + phone switch). Absent = 'trade' is forbidden. */
  trade?(req: unknown, deviceId: string): Promise<unknown>;
}
/** The status a remote device may see: a whitelist (no API token / port, no folders, no settings, no paths). */
export function publicStatus(s: unknown): unknown {
  const o = isObj(s) ? s : {};
  const pickMt5 = (m: unknown) => {
    const x = isObj(m) ? m : {};
    return { connected: !!x.connected, broker: x.broker ?? null, server: x.server ?? null, login: x.login ?? null, currency: x.currency ?? null, company: x.company ?? null, eaVersion: x.eaVersion ?? null, lastTick: x.lastTick ?? 0 };
  };
  const accs = Array.isArray(o.accounts) ? o.accounts.map((a) => { const x = isObj(a) ? a : {}; return { id: x.id ?? null, nickname: x.nickname ?? null, state: x.state ?? null, primary: !!x.primary, ...pickMt5(x) }; }) : [];
  return { version: o.version ?? null, stage: o.stage ?? null, connected: !!o.connected, loggedIn: !!o.loggedIn, symbols: Array.isArray(o.symbols) ? o.symbols : [], lastTick: o.lastTick ?? 0, ticks: o.ticks ?? 0, net: o.net ?? null, mt5: pickMt5(o.mt5), accounts: accs };
}
export const isReadMethod = (m: unknown): m is ReadMethod => typeof m === 'string' && (READ_METHODS as readonly string[]).includes(m);
export type DispatchResult = { ok: true; data: unknown } | { ok: false; error: string };
/** Runs one read method. A method that is not in READ_METHODS is refused here, before any hook is touched. */
export async function dispatchRead(method: unknown, args: unknown, hooks: RemoteHooks, ring: QuoteRing, now: () => number = Date.now): Promise<DispatchResult> {
  if (!isReadMethod(method)) return { ok: false, error: 'forbidden' };
  const a = isObj(args) ? args : {};
  try {
    switch (method) {
      case 'hello': return { ok: true, data: { v: PROTO_VERSION, now: now(), methods: READ_METHODS, seq: ring.head } };
      case 'quotes': return { ok: true, data: hooks.quotes() };
      case 'symbols': return { ok: true, data: hooks.symbols() };
      case 'status': return { ok: true, data: publicStatus(hooks.status()) };
      case 'positions': return { ok: true, data: await hooks.positions() };
      case 'deals': {
        const days = Math.min(MAX_DEAL_DAYS, Math.max(1, Math.floor(+(a.days as number) || 7)));
        return { ok: true, data: await hooks.deals(now() / 1000 - days * 86400, 0) };
      }
      case 'poll': return { ok: true, data: ring.since(+(a.since as number) || 0) };
      case 'history': {
        if (!hooks.history) return { ok: false, error: 'unsupported' };
        const sym = typeof a.symbol === 'string' ? a.symbol.trim().slice(0, 40) : '', ct = a.candleType;
        if (!sym || !/^[A-Za-z0-9._#+-]+$/.test(sym) || typeof ct !== 'number' || !Number.isInteger(ct) || ct < 0 || ct > 20) return { ok: false, error: 'bad-request' };
        const limit = Math.min(MAX_HISTORY_BARS, Math.max(1, Math.floor(+(a.limit as number) || 300)));
        const to = typeof a.to === 'string' && Number.isFinite(Date.parse(a.to)) ? a.to : new Date(now()).toISOString();
        return { ok: true, data: await hooks.history({ symbol: sym, candleType: ct, limit, to }) };
      }
      case 'tradeSettings': return { ok: true, data: hooks.tradeSettings ? hooks.tradeSettings() : { enabled: false, live: false, terms: 0, maxExposure: 0 } };
    }
  } catch (e) { return { ok: false, error: 'failed: ' + (e as Error).message }; }
}

/** Host dispatch: the read methods, plus 'trade' when (and only when) the host gave a trade hook. */
export async function dispatch(method: unknown, args: unknown, hooks: RemoteHooks, ring: QuoteRing, now: () => number = Date.now, deviceId = ''): Promise<DispatchResult> {
  if (method !== TRADE_METHOD) return dispatchRead(method, args, hooks, ring, now);
  if (!hooks.trade) return { ok: false, error: 'forbidden' };
  try { return { ok: true, data: await hooks.trade(args, deviceId) }; } catch (e) { return { ok: false, error: (e as Error).message || 'failed' }; }
}

// ---------------------------------------------------------------- client session (web / Android in FEAT-003, tests here)
/** The client's side: seals requests (counter never goes back, even after a restart), opens the replies. Requests must be sent one at a time:
 *  the host refuses a counter lower than one it has already seen. */
export class ClientSession {
  private prefix: Bytes; private counter = 0;
  readonly id: string;
  constructor(private o: { keys: KeyPair; hostPk: Bytes; now?: () => number }) { this.prefix = nacl.randomBytes(16); this.id = deviceId(o.keys.publicKey); }
  private now = (): number => (this.o.now || Date.now)();
  /** → the envelope to POST and the counter the reply must echo */
  request(method: string, args?: unknown): { env: Envelope; counter: number } {
    this.counter = Math.max(this.counter + 1, this.now() * 1000);
    const env = seal({ t: this.now(), m: method, a: args ?? {} }, makeNonce(this.prefix, this.counter), this.o.hostPk, this.o.keys.secretKey, this.id);
    return { env, counter: this.counter };
  }
  /** the reply for request `counter`: its data, or an error (also for a reply that is not for this request) */
  reply(body: unknown, counter: number): DispatchResult {
    const e = parseEnvelope(body); if (!e) return { ok: false, error: 'bad-reply' };
    const o = open(e, this.o.hostPk, this.o.keys.secretKey);
    const p = o?.payload;
    if (!isObj(p) || p.re !== counter) return { ok: false, error: 'bad-reply' };
    return p.ok === true ? { ok: true, data: p.data } : { ok: false, error: String(p.error || 'error') };
  }
}
