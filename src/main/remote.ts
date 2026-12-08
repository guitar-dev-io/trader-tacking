// Remote channel host ("เชื่อมมือถือ"): lets paired devices (phone, browser) use the same MT5 account as this computer —
// quotes, candles, positions, deals, status — over an end-to-end encrypted channel on the same Wi-Fi. Separate from the local
// API (api.ts, plain HTTP + bearer token, left as it is).
//
//  • OFF by default. It listens (0.0.0.0, the phone is on the LAN) only while settings.remote.enabled is true.
//  • Methods: src/core/remote-proto.ts READ_METHODS, plus 'trade' only through hooks.trade, which main.ts wires to runTrade()
//    (src/main/trade-run.ts) with the HOST's own TradeDeps — "trading enabled", accepted rules, the demo / live switch and the
//    exposure cap apply here, never on the phone — behind its own "phone may send orders" switch (off by default).
//    No draw, settings, command, log or screenshot method; anything else is 'forbidden' before a hook is called.
//  • Routes:  POST /remote/v1/pair   one-time pairing handshake
//             POST /remote/v1/rpc    one sealed request → one sealed reply
//             POST /remote/v1/poll   long poll (≤ 25 s): sealed batch of quote events since the client's `since` (no SSE / WebSocket
//                                    needed, which avoids the EventSource-under-CapacitorHttp problem in .agents/tasks/lan-relay-desktop-to-mobile.md)
//             GET  /app/*            the built web client (ROOT/www) read-only, so the web client is same-origin with the host
//                                    (an https page could not call this plain-HTTP host: mixed content). Everything else: 404.
//  • CORS: no wildcard on /remote/v1. The payload is encrypted and the web client is same-origin, so only the Capacitor WebView
//    origins (capacitor://localhost, http(s)://localhost) are answered, with their own origin, POST and Content-Type only.
//  • Logs: device name / id and counts only. Never keys, pairing secrets / codes or payloads.
import * as http from 'node:http';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import defaultLog, { type Logger } from './logger';
import type { RemoteStore, DeviceView } from './remote-store';
import {
  PairingManager, RateLimiter, ReplayGuard, ReplySealer, QuoteRing, dispatch, dispatchRead, pairLink, parseEnvelope, open, nonceCounter,
  type RemoteHooks, type Envelope, type DispatchResult, type QuoteLike,
} from '../core/remote-proto';
export type { RemoteHooks } from '../core/remote-proto';
export interface RemoteConfig { enabled: boolean; port: number }
export interface RemoteDeps {
  hooks: RemoteHooks; store: RemoteStore; log?: Logger;
  /** the built web client (ROOT/www); served under /app/ when the folder exists */
  wwwRoot?: string;
  addresses?: () => string[]; now?: () => number;
  /** long-poll wait in ms (25 s) */
  pollMs?: number;
}
export interface RemoteStatusView { enabled: boolean; listening: boolean; port: number; addresses: string[]; devices: DeviceView[]; error: string | null; pairing: boolean; pairLocked: boolean }
export type PairStartResult = { ok: true; code: string; link: string; links: string[]; expiresAt: number } | { ok: false; error: string };
const MAX_BODY = 64 * 1024;
const BODY_TYPES = ['application/octet-stream', 'application/json', 'text/plain'];   // the body is always the base64url JSON envelope
const CORS_ORIGINS = ['capacitor://localhost', 'http://localhost', 'https://localhost'];
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
};
/** IPv4 addresses of this computer on the LAN (for the pairing code) */
export function lanAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  return out.length ? out : ['127.0.0.1'];
}
export function createRemote(deps: RemoteDeps) {
  const log: Logger = deps.log || defaultLog;
  const logErr = (m: string): unknown => (log.error || log.warn)('remote', m);
  const now = deps.now || Date.now;
  const store = deps.store, hooks = deps.hooks, pollMs = deps.pollMs ?? 25_000;
  let server: http.Server | null = null, listening = false, curPort = 0, lastError: string | null = null;
  let pairing: PairingManager | null = null, guard = new ReplayGuard(), limiter = new RateLimiter(), sealer: ReplySealer | null = null;
  let ring = new QuoteRing(); let hostSk: Uint8Array | null = null;
  const waiters = new Set<() => void>();
  const wakeAll = (): void => { [...waiters].forEach((w) => w()); };

  const send = (req: http.IncomingMessage, res: http.ServerResponse, code: number, body: unknown, type = 'application/json'): void => {
    const h: Record<string, string> = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    const o = req.headers.origin;
    if (typeof o === 'string' && CORS_ORIGINS.includes(o)) { h['Access-Control-Allow-Origin'] = o; h.Vary = 'Origin'; }
    res.writeHead(code, h); res.end(typeof body === 'string' ? body : JSON.stringify(body));
  };
  const readBody = (req: http.IncomingMessage): Promise<string | null> => new Promise((resolve) => {
    const ct = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!BODY_TYPES.includes(ct)) { req.resume(); resolve(null); return; }
    const chunks: Buffer[] = []; let n = 0, over = false;
    req.on('data', (d: Buffer) => { n += d.length; if (n > MAX_BODY) over = true; else chunks.push(d); });
    req.on('end', () => resolve(over ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(null));
  });
  const parseBody = (s: string | null): Envelope | null => { if (s === null) return null; try { return parseEnvelope(JSON.parse(s)); } catch (_) { return null; } };

  interface Authed { id: string; pk: Uint8Array; counter: number; method: unknown; args: unknown }
  /** the checks every rpc / poll goes through: known device, valid seal, counter and timestamp. Anything else counts as a failed auth. */
  /** ns: the replay counter is kept per device AND per route ('rpc' / 'poll'), so a 25 s long poll never blocks an rpc (a trade)
   *  behind it. A captured envelope still cannot be replayed: each route only accepts counters it has not seen yet. */
  function authenticate(ip: string, env: Envelope | null, ns: 'rpc' | 'poll'): Authed | { error: string; code: number; skewSec?: number } {
    const bad = (error: string, code = 401, skewSec?: number): { error: string; code: number; skewSec?: number } => { limiter.fail(ip); log.warn('remote', `ปฏิเสธคำขอ (${error})`); return skewSec === undefined ? { error, code } : { error, code, skewSec }; };
    if (!env || !env.d) return bad('bad-request', 400);
    const pk = store.devicePk(env.d);
    if (!pk || !hostSk) return bad('unauthorized');
    const o = open(env, pk, hostSk);
    if (!o) return bad('unauthorized');
    const p = o.payload as { t?: unknown; m?: unknown; a?: unknown } | null;
    const counter = nonceCounter(o.nonce);
    if (!p || typeof p !== 'object' || typeof p.t !== 'number') return bad('bad-request', 400);
    const g = guard.accept(env.d + '|' + ns, counter, p.t);
    if (g !== 'ok') return bad(g, 401, g === 'stale' ? Math.round((p.t - now()) / 1000) : undefined);   // skewSec: client clock minus host clock, so the client can tell the user how far off it is
    store.touch(env.d);
    return { id: env.d, pk, counter, method: p.m, args: p.a };
  }
  const forget = (id: string): void => { guard.forget(id + '|rpc'); guard.forget(id + '|poll'); };
  const sealedReply = (a: Authed, r: DispatchResult): Envelope => (sealer as ReplySealer).seal(a.counter, r, a.pk);

  async function route(req: http.IncomingMessage, res: http.ServerResponse, p: string): Promise<void> {
    const ip = req.socket.remoteAddress || '';
    if (req.method === 'OPTIONS') {
      const o = req.headers.origin, h: Record<string, string> = {};
      if (typeof o === 'string' && CORS_ORIGINS.includes(o)) Object.assign(h, { 'Access-Control-Allow-Origin': o, Vary: 'Origin', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600' });
      res.writeHead(204, h); res.end(); return;
    }
    if (req.method !== 'POST') return send(req, res, 405, { error: 'method-not-allowed' });
    const env = parseBody(await readBody(req));
    if (p === '/remote/v1/pair') {
      if (!pairing) return send(req, res, 409, { error: 'no-pairing' });
      const r = pairing.handle(env);
      if (!r.ok) {
        if (r.error === 'bad-secret') { limiter.fail(ip); log.warn('remote', 'จับคู่ไม่สำเร็จ: รหัสไม่ถูกต้อง'); }
        return send(req, res, r.error === 'no-pairing' ? 409 : r.error === 'bad-secret' ? 401 : 400, { error: r.error });
      }
      try { store.add(r.device.id, r.device.name, r.device.pk); } catch (e) { logErr('เก็บอุปกรณ์ไม่สำเร็จ: ' + (e as Error).message); return send(req, res, 500, { error: 'store-failed' }); }
      forget(r.device.id);
      log.info('remote', `จับคู่อุปกรณ์ "${r.device.name}" (${r.device.id}) สำเร็จ`);
      return send(req, res, 200, r.reply);
    }
    const a = authenticate(ip, env, p === '/remote/v1/poll' ? 'poll' : 'rpc');
    if ('error' in a) return send(req, res, a.code, a.skewSec === undefined ? { error: a.error } : { error: a.error, skewSec: a.skewSec });
    if (p === '/remote/v1/rpc') {
      const r = await dispatch(a.method, a.args, hooks, ring, now, a.id);
      return send(req, res, !r.ok && r.error === 'forbidden' ? 403 : 200, sealedReply(a, r));
    }
    // /remote/v1/poll
    if (a.method !== 'poll') return send(req, res, 403, sealedReply(a, { ok: false, error: 'forbidden' }));
    const since = +((a.args as { since?: number } | null)?.since ?? 0) || 0;
    const ready = (): boolean => { const s = ring.since(since); return s.events.length > 0 || s.gap; };
    if (!ready()) {
      await new Promise<void>((resolve) => {
        const done = (): void => { clearTimeout(t); waiters.delete(done); res.off('close', done); resolve(); };
        const t = setTimeout(done, pollMs);
        waiters.add(done); res.on('close', done);
      });
    }
    if (res.destroyed || res.writableEnded) return;
    if (!store.devicePk(a.id)) return send(req, res, 401, { error: 'unauthorized' });   // revoked while waiting
    return send(req, res, 200, sealedReply(a, await dispatchRead('poll', { since }, hooks, ring, now)));
  }

  function serveApp(req: http.IncomingMessage, res: http.ServerResponse, p: string): void {
    const root = deps.wwwRoot;
    if (!root || !fs.existsSync(root)) return send(req, res, 404, { error: 'not found' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(req, res, 405, { error: 'method-not-allowed' });
    let rel: string;
    try { rel = decodeURIComponent(p.slice('/app/'.length)); } catch (_) { return send(req, res, 400, { error: 'bad-request' }); }
    if (rel.includes('\0')) return send(req, res, 400, { error: 'bad-request' });
    if (!rel || rel.endsWith('/')) rel += 'index.html';
    if (rel.split(/[\\/]/).some((s) => s.startsWith('.'))) return send(req, res, 404, { error: 'not found' });   // no dotfiles, no ..
    try {
      const realRoot = fs.realpathSync(root), real = fs.realpathSync(path.join(realRoot, rel));
      if (real !== realRoot && !real.startsWith(realRoot + path.sep)) return send(req, res, 404, { error: 'not found' });
      if (!fs.statSync(real).isFile()) return send(req, res, 404, { error: 'not found' });
      res.writeHead(200, { 'Content-Type': MIME[path.extname(real).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(real).on('error', () => res.destroy()).pipe(res);
    } catch (_) { send(req, res, 404, { error: 'not found' }); }
  }

  function handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    const ip = req.socket.remoteAddress || '';
    let p = '/';
    try { p = new URL(req.url || '/', 'http://x').pathname; } catch (_) { send(req, res, 400, { error: 'bad-request' }); return; }
    const isApp = p.startsWith('/app/'), isRemote = p === '/remote/v1/pair' || p === '/remote/v1/rpc' || p === '/remote/v1/poll';
    if (!isApp && !isRemote) { send(req, res, 404, { error: 'not found' }); return; }
    if (!limiter.allow(ip)) { send(req, res, 429, { error: 'rate-limited' }); return; }
    if (isApp) { serveApp(req, res, p); return; }
    route(req, res, p).catch((e) => { logErr((e as Error).message); if (!res.headersSent) send(req, res, 500, { error: 'failed' }); });
  }

  function stop(): void {
    wakeAll();
    pairing?.cancel(); pairing = null; hostSk = null;
    if (server) { try { server.close(); server.closeAllConnections(); } catch (_) { /* closed */ } server = null; }
    if (listening) log.info('remote', 'ปิดการเชื่อมต่อจากมือถือ/เว็บ');
    listening = false;
    try { store.flush(); } catch (_) { /* disk gone */ }
  }
  /** resolves true once listening, false when disabled / refused / the port is taken (logged, never thrown) */
  function start(cfg: RemoteConfig | null | undefined): Promise<boolean> {
    stop(); lastError = null;
    if (!cfg || !cfg.enabled) return Promise.resolve(false);
    const r = store.ready();
    if (!r.ok) { lastError = r.reason; log.warn('remote', r.reason); return Promise.resolve(false); }
    const keys = store.hostKeys(); hostSk = keys.secretKey;
    pairing = new PairingManager({ hostKeys: keys, now });
    guard = new ReplayGuard({ now, floor: now() * 1000 }); limiter = new RateLimiter({ now }); sealer = new ReplySealer(keys.secretKey); ring = new QuoteRing();
    curPort = cfg.port;
    return new Promise((resolve) => {
      const s = http.createServer(handle); server = s;
      s.requestTimeout = 15_000; s.headersTimeout = 10_000; s.maxHeadersCount = 50;
      s.on('error', (e) => { listening = false; lastError = `เปิดพอร์ต ${cfg.port} ไม่ได้: ${e.message}`; logErr(lastError); if (server === s) server = null; resolve(false); });
      s.listen(cfg.port, '0.0.0.0', () => { listening = true; log.info('remote', `เปิดรับอุปกรณ์ที่จับคู่แล้ว พอร์ต ${cfg.port} (ข้อมูลเข้ารหัสแบบ end-to-end, อ่านอย่างเดียว)`); resolve(true); });
    });
  }
  /** a quote from the MT5 feed → the poll buffer (nothing happens while the remote channel is off) */
  function push(q: QuoteLike): void { if (!listening) return; ring.push(q); wakeAll(); }
  function pairStart(): PairStartResult {
    if (!listening || !pairing) return { ok: false, error: lastError || 'เปิดการเชื่อมต่อจากมือถือ/เว็บก่อน' };
    const hosts = (deps.addresses || lanAddresses)();
    const r = pairing.start(hosts, curPort);
    log.info('remote', `สร้างรหัสจับคู่ (ใช้ได้ครั้งเดียว หมดอายุใน ${Math.round((r.expiresAt - now()) / 1000)} วินาที)`);   // the code itself is never logged
    const links = hosts.map((h) => pairLink(h, curPort, r.code));
    return { ok: true, code: r.code, link: links[0], links, expiresAt: r.expiresAt };
  }
  function revoke(id: string): boolean {
    const ok = store.revoke(id); if (ok) { forget(id); wakeAll(); log.info('remote', `ยกเลิกการจับคู่อุปกรณ์ ${id}`); }
    return ok;
  }
  /** "ยกเลิกการเชื่อมต่อมือถือ": every paired device at once (and the pending pairing code) */
  function revokeAll(): number {
    pairing?.cancel();
    let n = 0;
    if (store.ready().ok) for (const d of store.devices()) if (store.revoke(d.id)) { forget(d.id); n++; }
    wakeAll(); if (n) log.info('remote', `ยกเลิกการจับคู่อุปกรณ์ทั้งหมด (${n} เครื่อง)`);
    return n;
  }
  function cancelPair(): void { pairing?.cancel(); }
  function status(cfg: RemoteConfig): RemoteStatusView {
    let devices: DeviceView[] = [];
    // the key store is only opened (and the OS key store asked) once the channel is turned on, so the list is empty while it is off
    if (listening) { try { devices = store.devices(); } catch (_) { /* store not usable: empty list */ } }
    return { enabled: cfg.enabled, listening, port: cfg.port, addresses: (deps.addresses || lanAddresses)(), devices, error: lastError, pairing: !!pairing?.pending, pairLocked: !!pairing?.locked };
  }
  return { start, stop, push, pairStart, cancelPair, revoke, revokeAll, status, listening: () => listening };
}
export type Remote = ReturnType<typeof createRemote>;
