// Remote channel client (src/core/remote-client-core.ts) against the real host module (src/main/remote.ts) on a 19xxx port.
const test = require('node:test'), assert = require('node:assert'), http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
process.env.PT_LOG_DIR = os.tmpdir();
const { createRemote } = require('../../gen/main/remote.js');
const { createRemoteStore } = require('../../gen/main/remote-store.js');
const P = require('../../gen/remote-proto.js');
const { RemoteClient } = require('../../gen/remote-client-core.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hosts = [];
test.after(() => hosts.forEach((r) => r.stop()));
let nextPort = 22200 + Math.floor(Math.random() * 100);   // own range: unit test files run in parallel
const fakeCrypto = { available: () => true, encrypt: (s) => Buffer.from('ENC1:' + [...s].reverse().join('')), decrypt: (b) => [...b.toString().slice(5)].reverse().join('') };
async function waitFor(cond, ms = 4000) { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await sleep(15); } }

function startHost(extra = {}, moreHooks = {}) {
  const port = nextPort++, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-rclient-')), calls = [];
  const hooks = {
    quotes: () => ({ XAUUSD: { symbol: 'XAUUSD', time: new Date().toISOString(), bid: 2000, ask: 2000.3, digits: 2, spread: 3, change: 0, changePct: 0 } }),
    symbols: () => ['XAUUSD', 'EURUSD'],
    status: () => ({ version: '3', connected: true, mt5: { connected: true, login: 5551234, broker: 'Demo Broker', server: 'Demo-Server' }, api: { token: 'SECRET-API-TOKEN' } }),
    positions: async () => { calls.push('positions'); return { positions: [{ ticket: 1, symbol: 'XAUUSD' }] }; }, deals: async () => [{ ticket: 9 }],
    ...moreHooks,
  };
  const R = createRemote({ hooks, store: createRemoteStore({ file: path.join(dir, 'remote.json'), crypto: fakeCrypto }), log: { info() {}, warn() {}, error() {} }, pollMs: 300, addresses: () => ['127.0.0.1'], ...extra });
  hosts.push(R);
  return { port, R, calls };
}
/** real HTTP to the host; any base URL (the pairing code's address list) is routed to 127.0.0.1:<port> */
function transportTo(port, hook) {
  return {
    post: (url, body) => new Promise((resolve, reject) => {
      if (hook) { const e = hook(url); if (e) return reject(e); }
      const u = new URL(url), r = http.request({ host: '127.0.0.1', port, path: u.pathname, method: 'POST', agent: false, headers: { 'Content-Type': 'text/plain', 'Content-Length': Buffer.byteLength(body) } }, (res) => {
        let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => resolve({ status: res.statusCode, body: b }));
      });
      r.on('error', reject); r.end(body);
    }),
  };
}
const memStore = () => { let v = null; return { read: () => v, write: (x) => { v = x; }, clear: () => { v = null; }, get value() { return v; } }; };
function mkClient(h, extra = {}) {
  const storage = extra.storage || memStore(), logs = [];
  const c = new RemoteClient({ storage, transport: transportTo(h.port, extra.hook), deviceName: 'Test web', log: (l, m) => logs.push(`${l} ${m}`), ...extra });
  return { c, storage, logs, quotes: (() => { const q = []; c.onQuotes((l) => q.push(...l)); return q; })() };
}

test('pairing code failures: garbage, expired, host unreachable, wrong secret, no pairing started', async () => {
  const h = startHost(); await h.R.start({ enabled: true, port: h.port });
  const { c } = mkClient(h);
  for (const bad of ['', 'abc', 'not base64 !!', 'e30', null, 'x'.repeat(5000)]) { const r = await c.pair(bad); assert.equal(r.ok, false); assert.match(r.error, /รหัสจับคู่ไม่ถูกต้อง/); }
  const p = h.R.pairStart(), d = P.decodePairingCode(p.code);
  const old = P.encodePairingCode({ hosts: d.hosts, port: d.port, hostPk: d.hostPk, secret: d.secret, expires: Date.now() - 1000 });
  assert.match((await c.pair(old)).error, /หมดอายุ/);
  const wrong = P.encodePairingCode({ hosts: d.hosts, port: d.port, hostPk: d.hostPk, secret: new Uint8Array(16).fill(7), expires: Date.now() + 60000 });
  assert.match((await c.pair(wrong)).error, /ผิดหรือถูกใช้/);
  const down = mkClient(h, { hook: () => new Error('ECONNREFUSED') });
  assert.match((await down.c.pair(p.code)).error, /ติดต่อเครื่องหลักไม่ได้/);
  assert.equal(c.info().paired, false); assert.equal(down.storage.value, null);
  h.R.stop();
  const none = startHost(); await none.R.start({ enabled: true, port: none.port });
  assert.match((await mkClient(none).c.pair(p.code)).error, /ยังไม่ได้กด|ผิดหรือ|ไม่ถูกต้อง/);
});

test('pair with the real host, then quotes arrive in order through poll; positions / deals work; forbidden method refused', async () => {
  const h = startHost(); await h.R.start({ enabled: true, port: h.port });
  const { c, quotes, storage, logs } = mkClient(h);
  const pc = h.R.pairStart();
  assert.deepEqual(await c.pair(pc.code), { ok: true });
  await waitFor(() => c.info().state === 'connected');
  assert.equal(c.info().login, 5551234); assert.equal(c.info().broker, 'Demo Broker');
  await waitFor(() => c.info().symbols.length === 2);
  const n0 = quotes.length; assert.ok(n0 >= 1, 'snapshot delivered');
  await sleep(100);
  for (let i = 1; i <= 4; i++) { h.R.push({ symbol: 'XAUUSD', time: new Date().toISOString(), bid: 2000 + i, ask: 2000.3 + i, digits: 2, spread: 3, change: i, changePct: 0.1 }); await sleep(20); }
  await waitFor(() => quotes.length >= n0 + 4);
  assert.deepEqual(quotes.slice(n0, n0 + 4).map((q) => q.bid), [2001, 2002, 2003, 2004]);
  assert.deepEqual(await c.positions(), { positions: [{ ticket: 1, symbol: 'XAUUSD' }] });
  assert.deepEqual(await c.deals(30), [{ ticket: 9 }]);
  const f = await c.call('trade', { symbol: 'XAUUSD' }); assert.equal(f.ok, false); assert.equal(f.error, 'forbidden');
  assert.equal(h.calls.filter((x) => x === 'trade').length, 0);
  // the stored device identity is what a restart resumes from
  const again = new RemoteClient({ storage, transport: transportTo(h.port), log: () => {} });
  assert.equal(again.info().paired, true); assert.equal(again.info().id, c.info().id);
  // nothing secret in the log callback: no pairing code, no pairing secret, no key, no token
  const saved = JSON.parse(storage.value), all = logs.join('\n');
  for (const secret of [pc.code, P.b64enc(P.decodePairingCode(pc.code).secret), saved.sk, saved.pk, saved.hostPk, 'SECRET-API-TOKEN']) assert.ok(!all.includes(secret), 'log leaks a secret');
  assert.ok(!JSON.stringify(c.hostStatus()).includes('SECRET-API-TOKEN'), 'status is the whitelist');
  c.stop(); h.R.stop();
});

test('a host restart (sequence reset) makes the client re-read the snapshot and keep going', async () => {
  const h = startHost(); await h.R.start({ enabled: true, port: h.port });
  const { c, quotes } = mkClient(h);
  await c.pair(h.R.pairStart().code); await waitFor(() => c.info().state === 'connected');
  for (let i = 0; i < 3; i++) h.R.push({ symbol: 'XAUUSD', time: new Date().toISOString(), bid: 10 + i, ask: 11, digits: 2, spread: 1, change: 0, changePct: 0 });
  await waitFor(() => quotes.some((q) => q.bid === 12));
  const before = quotes.length;
  c.call('hello'); // keep the one-at-a-time queue busy while the host stops
  h.R.stop(); await sleep(50); await h.R.start({ enabled: true, port: h.port });
  await waitFor(() => quotes.length > before, 8000);
  h.R.push({ symbol: 'XAUUSD', time: new Date().toISOString(), bid: 99, ask: 100, digits: 2, spread: 1, change: 0, changePct: 0 });
  await waitFor(() => quotes.some((q) => q.bid === 99), 8000);
  c.stop(); h.R.stop();
});

test('reconnect backoff doubles up to the cap (fake clock), saved addresses are tried in turn, then it recovers', async () => {
  const h = startHost(); await h.R.start({ enabled: true, port: h.port });
  const warm = mkClient(h); await warm.c.pair(h.R.pairStart().code); warm.c.stop();
  // same device again, but the network is down for 6 requests; sleeps are recorded, not waited
  let down = 6; const delays = [], urls = [];
  const hook = (u) => { urls.push(u); if (down > 0) { down--; return new Error('ENETUNREACH'); } return null; };
  const saved = JSON.parse(warm.storage.value); saved.hosts = ['10.0.0.5', '127.0.0.1'];
  const storage = memStore(); storage.write(JSON.stringify(saved));
  const c = new RemoteClient({ storage, transport: transportTo(h.port, hook), sleep: async (ms) => { delays.push(ms); await sleep(1); }, backoffMs: { min: 1000, max: 5000 }, log: () => {} });
  const quotes = []; c.onQuotes((l) => quotes.push(...l));
  c.start();
  await waitFor(() => c.info().state === 'connected', 8000);
  assert.deepEqual(delays.slice(0, 4), [1000, 2000, 4000, 5000]);
  assert.ok(urls.some((u) => u.includes('10.0.0.5')) && urls.some((u) => u.includes('127.0.0.1')), 'both saved addresses were tried');
  assert.ok(quotes.length >= 1);
  c.stop(); h.R.stop();
});

test('a revoked device surfaces "revoked" and stops polling; forget clears the stored identity', async () => {
  const h = startHost(); await h.R.start({ enabled: true, port: h.port });
  const { c, storage } = mkClient(h);
  await c.pair(h.R.pairStart().code); await waitFor(() => c.info().state === 'connected');
  h.R.revoke(c.info().id);
  await waitFor(() => c.info().state === 'revoked', 5000);
  assert.match(c.info().error, /ยกเลิก/);
  const seen = h.R.status({ enabled: true, port: h.port }).devices.length; assert.equal(seen, 0);
  c.forget();
  assert.equal(c.info().state, 'unpaired'); assert.equal(c.info().paired, false); assert.equal(storage.value, null);
  h.R.stop();
});

test('a corrupt stored identity is dropped instead of crashing', () => {
  const storage = memStore(); storage.write('{"v":1,"sk":"zz"}');
  const c = new RemoteClient({ storage, transport: { post: async () => { throw new Error('no'); } } });
  assert.equal(c.info().paired, false); assert.equal(storage.value, null);
});

test('web build: same-origin address is tried first and is not part of the saved list', async () => {
  const h = startHost(); await h.R.start({ enabled: true, port: h.port });
  const urls = []; const { c } = mkClient(h, { sameOrigin: 'http://192.168.9.9:8788', hook: (u) => { urls.push(u); return null; } });
  assert.deepEqual(await c.pair(h.R.pairStart().code), { ok: true });
  assert.ok(urls[0].startsWith('http://192.168.9.9:8788/remote/v1/pair'));
  c.stop(); h.R.stop();
});

test('pairs from the QR link (…/app/#pair=CODE) and from a link pasted with spaces; the pair result has the link', async () => {
  const h = startHost(); await h.R.start({ enabled: true, port: h.port });
  const pc = h.R.pairStart();
  assert.ok(pc.ok); assert.equal(pc.link, `http://127.0.0.1:${h.port}/app/#pair=${pc.code}`); assert.deepEqual(pc.links, [pc.link]);
  const { c } = mkClient(h);
  assert.deepEqual(await c.pair('  ' + pc.link + '\n'), { ok: true });
  await waitFor(() => c.info().state === 'connected');
  c.stop();
  // a link without a code / junk: refused locally, nothing sent
  const sent = []; const { c: c2 } = mkClient(h, { hook: (u) => { sent.push(u); return null; } });
  assert.match((await c2.pair(`http://127.0.0.1:${h.port}/app/`)).error, /ไม่ถูกต้อง/);
  assert.equal(sent.length, 0);
  h.R.stop();
});

test('orders from the phone: forbidden without a host trade hook; with it, the host gate answers; an rpc is not stuck behind a long poll', async () => {
  const seen = [];
  let allow = false;
  const h = startHost({ pollMs: 3000 }, {
    tradeSettings: () => ({ enabled: allow, live: false, terms: 1, maxExposure: 0 }),
    history: async (o) => ({ symbol: o.symbol, history: { candles: [{ timeSeconds: 1, open: 1, high: 2, low: 0.5, close: 1.5 }] } }),
    trade: async (req, dev) => { seen.push({ req, dev }); if (!allow) throw new Error('เครื่องหลักยังไม่อนุญาตให้มือถือส่งออเดอร์'); return { accounts: [{ id: 'a1', ok: true, results: [{ key: 'k0', ok: true, ticket: 77 }] }] }; },
  });
  await h.R.start({ enabled: true, port: h.port });
  const { c } = mkClient(h);
  await c.pair(h.R.pairStart().code); await waitFor(() => c.info().state === 'connected');
  await sleep(200);   // the poll loop is now parked in a 3 s long poll
  const t0 = Date.now();
  assert.deepEqual(await c.tradeSettings(), { enabled: false, live: false, terms: 1, maxExposure: 0 });
  assert.ok(Date.now() - t0 < 1500, 'rpc answered while the long poll waits');
  const hist = await c.history({ symbol: 'XAUUSD', candleType: 3, limit: 10 });
  assert.equal(hist.history.candles.length, 1);
  await assert.rejects(c.trade({ items: [{ op: 'close', ticket: 1 }], accounts: ['a1'] }), /ยังไม่อนุญาต/);
  allow = true;
  const r = await c.trade({ items: [{ op: 'close', ticket: 1 }], accounts: ['a1'] });
  assert.equal(r.accounts[0].results[0].ticket, 77);
  assert.equal(seen.length, 2); assert.equal(seen[1].dev, c.info().id, 'the host knows which paired device sent it');
  // revoked: the next order is refused before the hook
  h.R.revokeAll();
  await assert.rejects(c.trade({ items: [], accounts: ['a1'] }), /unauthorized/);
  assert.equal(seen.length, 2);
  c.stop(); h.R.stop();
});
