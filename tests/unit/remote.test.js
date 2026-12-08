// Remote channel host (src/main/remote.ts): a real server on a 19xxx port with fake hooks and a fake key store.
const test = require('node:test'), assert = require('node:assert'), http = require('node:http'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
process.env.PT_LOG_DIR = os.tmpdir();
const { createRemote } = require('../../gen/main/remote.js');
const { createRemoteStore } = require('../../gen/main/remote-store.js');
const P = require('../../gen/remote-proto.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const everyRemote = [];
test.after(() => everyRemote.forEach((r) => r.stop()));
let nextPort = 22000 + Math.floor(Math.random() * 100);   // own range: unit test files run in parallel
const fakeCrypto = { available: () => true, encrypt: (s) => Buffer.from('ENC1:' + [...s].reverse().join('')), decrypt: (b) => [...b.toString().slice(5)].reverse().join('') };
function post(port, p, body, ct = 'application/octet-stream', headers = {}) {
  return new Promise((resolve, reject) => {
    const data = typeof body === 'string' ? body : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port, path: p, method: 'POST', agent: false, headers: { 'Content-Type': ct, 'Content-Length': Buffer.byteLength(data), ...headers } }, (res) => {
      let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => { let json = null; try { json = JSON.parse(b); } catch (_) { /* not json */ } resolve({ code: res.statusCode, text: b, json, headers: res.headers }); });
    });
    r.on('error', reject); r.end(data);
  });
}
const raw = (port, method, p, headers = {}) => new Promise((resolve, reject) => { const r = http.request({ host: '127.0.0.1', port, path: p, method, agent: false, headers }, (res) => { let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => resolve({ code: res.statusCode, text: b, headers: res.headers })); }); r.on('error', reject); r.end(); });
const canConnect = (port) => new Promise((r) => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); });
function setup(extra = {}) {
  const port = nextPort++, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-remote-')), logs = [], calls = [];
  const quotes = { XAUUSD: { symbol: 'XAUUSD', bid: 2000, ask: 2000.3 } };
  const hooks = {
    quotes: () => { calls.push('quotes'); return quotes; }, symbols: () => { calls.push('symbols'); return ['XAUUSD']; },
    status: () => { calls.push('status'); return { version: '3', api: { token: 'SECRET-API-TOKEN', port: 8787 }, claude: { token: 'CLAUDE-TOKEN' }, mt5: { connected: true, login: 123 }, accounts: [{ id: 'a1', nickname: 'Demo', mt5Folder: '/secret/folder', state: 'connected' }] }; },
    positions: async () => { calls.push('positions'); return { positions: [] }; }, deals: async (f, t) => { calls.push('deals'); return [{ f, t }]; },
  };
  const cap = (l) => (src, msg, data) => logs.push(`${l} ${src} ${msg} ${data === undefined ? '' : JSON.stringify(data)}`);
  const store = createRemoteStore({ file: path.join(dir, 'remote.json'), crypto: fakeCrypto });
  const R = createRemote({ hooks, store, log: { info: cap('I'), warn: cap('W'), error: cap('E') }, pollMs: 400, addresses: () => ['127.0.0.1'], ...extra });
  everyRemote.push(R);
  return { port, dir, logs, calls, R, store, hooks };
}
/** pair a client through the real endpoint */
async function pairClient(t, name = 'Test phone') {
  const p = t.R.pairStart(); assert.ok(p.ok, JSON.stringify(p));
  const d = P.decodePairingCode(p.code), keys = P.newKeyPair();
  const r = await post(t.port, '/remote/v1/pair', P.pairRequest(d.secret, keys.publicKey, name));
  assert.equal(r.code, 200, r.text);
  const ack = P.openPairAck(r.json, d.hostPk, keys.secretKey); assert.ok(ack);
  return { session: new P.ClientSession({ keys, hostPk: d.hostPk }), id: ack.id, keys, code: p.code, dec: d };
}
async function call(t, c, method, args, route = 'rpc') {
  const { env, counter } = c.session.request(method, args);
  const r = await post(t.port, '/remote/v1/' + route, env);
  return { http: r.code, ...c.session.reply(r.json, counter), raw: r };
}
test('disabled (the default): nothing listens and no key file is created', async () => {
  const t = setup();
  assert.equal(await t.R.start({ enabled: false, port: t.port }), false);
  assert.equal(t.R.listening(), false); assert.equal(await canConnect(t.port), false);
  assert.equal(fs.existsSync(path.join(t.dir, 'remote.json')), false);
  assert.equal(t.R.pairStart().ok, false);
  assert.equal(t.R.status({ enabled: false, port: t.port }).listening, false);
});
test('refuses to listen without a protected key store, and says why', async () => {
  const t = setup({ store: createRemoteStore({ file: path.join(os.tmpdir(), 'pt-nokeys', 'remote.json'), crypto: { ...fakeCrypto, available: () => false } }) });
  assert.equal(await t.R.start({ enabled: true, port: t.port }), false);
  assert.equal(await canConnect(t.port), false);
  assert.match(t.R.status({ enabled: true, port: t.port }).error, /Keychain|DPAPI/);
});
test('port in use: logged, no crash', async () => {
  const t = setup(), blocker = net.createServer(); await new Promise((r) => blocker.listen(t.port, '0.0.0.0', r));
  assert.equal(await t.R.start({ enabled: true, port: t.port }), false);
  assert.ok(t.logs.some((l) => l.startsWith('E remote')));
  blocker.close(); t.R.stop();
});
test('pair, then rpc: quotes / symbols / status / positions / deals / hello', async () => {
  const t = setup(); assert.equal(await t.R.start({ enabled: true, port: t.port }), true);
  const c = await pairClient(t);
  assert.deepEqual(t.store.devices().map((d) => d.name), ['Test phone']);
  assert.deepEqual((await call(t, c, 'quotes')).data, { XAUUSD: { symbol: 'XAUUSD', bid: 2000, ask: 2000.3 } });
  assert.deepEqual((await call(t, c, 'symbols')).data, ['XAUUSD']);
  assert.deepEqual((await call(t, c, 'positions')).data, { positions: [] });
  const d = await call(t, c, 'deals', { days: 100000 }); assert.equal(d.data.length, 1); assert.ok(d.data[0].f > Date.now() / 1000 - 366 * 86400);
  assert.equal((await call(t, c, 'hello')).data.v, 1);
  const st = await call(t, c, 'status');
  assert.equal(st.data.mt5.login, 123);
  const text = JSON.stringify(st.data); for (const s of ['SECRET-API-TOKEN', 'CLAUDE-TOKEN', '/secret/folder', '8787']) assert.ok(!text.includes(s), s);
  t.R.stop();
});
test('trade / commands / settings / draw are forbidden and no hook is touched', async () => {
  const t = setup(); await t.R.start({ enabled: true, port: t.port });
  const c = await pairClient(t);
  for (const m of ['trade', 'mt5-trade', 'cmd', 'settings', 'draw', 'api-cmd', 'logs', 'screenshot', 'set-settings', 'journal']) {
    const r = await call(t, c, m, { items: [{ symbol: 'XAUUSD', lots: 1 }] });
    assert.equal(r.http, 403, m); assert.deepEqual({ ok: r.ok, error: r.error }, { ok: false, error: 'forbidden' }, m);
  }
  const p = await call(t, c, 'trade', {}, 'poll'); assert.equal(p.http, 403); assert.equal(p.error, 'forbidden');
  assert.deepEqual(t.calls, []);
  for (const p2 of ['/remote/v1/trade', '/remote/v1/cmd', '/api/cmd/trade', '/']) assert.equal((await post(t.port, p2, '{}')).code, 404, p2);
  t.R.stop();
});
test('unpaired, unknown, revoked, replayed, tampered and malformed requests are refused before any hook', async () => {
  const t = setup(); await t.R.start({ enabled: true, port: t.port });
  const c = await pairClient(t), stranger = P.newKeyPair();
  // unpaired key
  const ghost = new P.ClientSession({ keys: stranger, hostPk: c.dec.hostPk }), g = ghost.request('quotes');
  assert.equal((await post(t.port, '/remote/v1/rpc', g.env)).code, 401);
  // someone claims to be the paired device with their own key
  const forged = P.seal({ t: Date.now(), m: 'quotes', a: {} }, P.makeNonce(new Uint8Array(16), Date.now() * 1000), c.dec.hostPk, stranger.secretKey, c.id);
  assert.equal((await post(t.port, '/remote/v1/rpc', forged)).code, 401);
  // replay of a valid request
  const a = c.session.request('quotes'), first = await post(t.port, '/remote/v1/rpc', a.env);
  assert.equal(first.code, 200); assert.equal(t.calls.length, 1);
  const again = await post(t.port, '/remote/v1/rpc', a.env); assert.equal(again.code, 401); assert.equal(again.json.error, 'replay');
  // tampered
  const b = c.session.request('quotes'), cb = P.b64dec(b.env.c); cb[5] ^= 1;
  assert.equal((await post(t.port, '/remote/v1/rpc', { ...b.env, c: P.b64enc(cb) })).code, 401);
  await t.R.start({ enabled: true, port: t.port });   // restart = fresh rate limiter (the failures above would block this IP)
  // old timestamp
  const old = new P.ClientSession({ keys: c.keys, hostPk: c.dec.hostPk, now: () => Date.now() - 200_000 }).request('quotes');
  const st = (await post(t.port, '/remote/v1/rpc', old.env)).json; assert.equal(st.error, 'stale'); assert.ok(Math.abs(st.skewSec + 200) <= 2, 'skew reported');
  await t.R.start({ enabled: true, port: t.port });
  // malformed
  for (const body of ['not json', '{}', '[]', '{"n":"a","c":"b"}', JSON.stringify({ ...b.env, d: undefined })]) assert.ok([400, 401].includes((await post(t.port, '/remote/v1/rpc', body)).code), body);
  await t.R.start({ enabled: true, port: t.port });
  assert.equal((await post(t.port, '/remote/v1/rpc', JSON.stringify(b.env), 'application/x-www-form-urlencoded')).code, 400);
  assert.equal(t.calls.length, 1, 'only the first, valid request reached a hook');
  await t.R.start({ enabled: true, port: t.port });
  // revoked
  assert.equal(t.R.revoke(c.id), true);
  const r = await call(t, c, 'quotes'); assert.equal(r.http, 401); assert.equal(t.calls.length, 1);
  assert.equal(t.R.revoke(c.id), false);
  t.R.stop();
});
test('too large a body is refused; GET on the rpc route is refused', async () => {
  const t = setup(); await t.R.start({ enabled: true, port: t.port });
  const big = await post(t.port, '/remote/v1/rpc', 'x'.repeat(70 * 1024)).catch((e) => ({ code: 'reset:' + e.code }));
  assert.ok(big.code === 400 || String(big.code).startsWith('reset'), String(big.code));
  assert.equal((await raw(t.port, 'GET', '/remote/v1/rpc')).code, 405);
  t.R.stop();
});
test('pairing over the wire: single use, wrong secret limited to 5 tries', async () => {
  const t = setup(); await t.R.start({ enabled: true, port: t.port });
  const c = await pairClient(t);
  const k2 = P.newKeyPair(), again = await post(t.port, '/remote/v1/pair', P.pairRequest(c.dec.secret, k2.publicKey, 'second device'));
  assert.equal(again.code, 409); assert.equal(t.store.devices().length, 1);
  const p = t.R.pairStart(), d = P.decodePairingCode(p.code), wrong = new Uint8Array(16).fill(3);
  for (let i = 0; i < 4; i++) assert.equal((await post(t.port, '/remote/v1/pair', P.pairRequest(wrong, k2.publicKey, 'x'))).code, 401);
  assert.equal((await post(t.port, '/remote/v1/pair', P.pairRequest(wrong, k2.publicKey, 'x'))).code, 401);
  // 5 wrong tries: the code is dead; the 5 failed auths also blocked this IP for 5 minutes
  const good = await post(t.port, '/remote/v1/pair', P.pairRequest(d.secret, k2.publicKey, 'x'));
  assert.ok([409, 429].includes(good.code), String(good.code)); assert.equal(t.store.devices().length, 1);
  t.R.stop();
});
test('the same IP is blocked after 5 failed authentications', async () => {
  const t = setup(); await t.R.start({ enabled: true, port: t.port });
  const c = await pairClient(t), codes = [];
  for (let i = 0; i < 7; i++) codes.push((await post(t.port, '/remote/v1/rpc', { n: P.b64enc(new Uint8Array(24)), c: P.b64enc(new Uint8Array(40)), d: c.id })).code);
  assert.deepEqual(codes, [401, 401, 401, 401, 401, 429, 429]);
  assert.equal((await call(t, c, 'quotes')).http, 429, 'even the paired device from that IP');
  t.R.stop();
});
test('poll: returns quote events pushed after the request, with sequence numbers', async () => {
  const t = setup({ pollMs: 5000 }); await t.R.start({ enabled: true, port: t.port });
  const c = await pairClient(t);
  t.R.push({ symbol: 'EURUSD', bid: 1 });
  const first = await call(t, c, 'poll', { since: 0 }, 'poll');
  assert.equal(first.data.events.length, 1); assert.equal(first.data.events[0].seq, 1); assert.equal(first.data.events[0].q.symbol, 'EURUSD');
  const t0 = Date.now(), waiting = call(t, c, 'poll', { since: first.data.seq }, 'poll');
  await sleep(150); t.R.push({ symbol: 'XAUUSD', bid: 2 }); t.R.push({ symbol: 'XAUUSD', bid: 3 });
  const second = await waiting;
  assert.ok(Date.now() - t0 < 2000, 'woken by the push, not by the timeout');
  assert.ok(second.data.events.length >= 1 && second.data.events[0].seq === 2);
  const idle = Date.now(); t.R.stop();
  assert.ok(Date.now() - idle < 1000);
});
test('poll: with nothing new it answers empty after the wait; a device revoked while waiting is refused', async () => {
  const t = setup(); await t.R.start({ enabled: true, port: t.port });
  const c = await pairClient(t), t0 = Date.now();
  const empty = await call(t, c, 'poll', { since: 0 }, 'poll');
  assert.deepEqual(empty.data.events, []); assert.ok(Date.now() - t0 >= 350);
  const waiting = call(t, c, 'poll', { since: 0 }, 'poll'); await sleep(100); t.R.revoke(c.id);
  const r = await waiting; assert.equal(r.http, 401); assert.ok(!r.ok);
  t.R.stop();
});
test('push while the channel is off does nothing; a restart gives the client a gap marker', async () => {
  const t = setup(); t.R.push({ symbol: 'X' });
  await t.R.start({ enabled: true, port: t.port }); const c = await pairClient(t);
  t.R.push({ symbol: 'A' }); t.R.push({ symbol: 'B' });
  assert.equal((await call(t, c, 'poll', { since: 0 }, 'poll')).data.events.length, 2);
  await t.R.start({ enabled: true, port: t.port });   // restart: new ring, same paired device
  const r = await call(t, c, 'poll', { since: 2 }, 'poll');
  assert.equal(r.ok, true); assert.equal(r.data.gap, true); assert.equal(r.data.seq, 0);
  t.R.stop(); assert.equal(await canConnect(t.port), false);
});
test('a request recorded before a restart cannot be replayed after it', async () => {
  const t = setup(); await t.R.start({ enabled: true, port: t.port });
  const c = await pairClient(t), a = c.session.request('quotes');
  assert.equal((await post(t.port, '/remote/v1/rpc', a.env)).code, 200);
  await sleep(5); await t.R.start({ enabled: true, port: t.port });
  assert.equal((await post(t.port, '/remote/v1/rpc', a.env)).json.error, 'replay');
  assert.equal((await call(t, c, 'quotes')).ok, true, 'a fresh request from the same device still works');
  t.R.stop();
});
test('CORS: no wildcard; only the Capacitor origins are answered with their own origin', async () => {
  const t = setup(); await t.R.start({ enabled: true, port: t.port });
  const ok = await raw(t.port, 'OPTIONS', '/remote/v1/rpc', { Origin: 'http://localhost', 'Access-Control-Request-Method': 'POST' });
  assert.equal(ok.code, 204); assert.equal(ok.headers['access-control-allow-origin'], 'http://localhost'); assert.equal(ok.headers['access-control-allow-methods'], 'POST');
  const evil = await raw(t.port, 'OPTIONS', '/remote/v1/rpc', { Origin: 'https://evil.example' });
  assert.equal(evil.headers['access-control-allow-origin'], undefined);
  const c = await pairClient(t), a = c.session.request('quotes');
  const r = await post(t.port, '/remote/v1/rpc', a.env, 'text/plain', { Origin: 'https://evil.example' });
  assert.notEqual(r.headers['access-control-allow-origin'], '*'); assert.equal(r.headers['access-control-allow-origin'], undefined);
  t.R.stop();
});
test('GET /app/* serves ROOT/www read-only, with a path traversal guard', async () => {
  const www = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-www-')); fs.mkdirSync(path.join(www, 'assets'));
  fs.writeFileSync(path.join(www, 'index.html'), '<html>hi</html>'); fs.writeFileSync(path.join(www, 'assets', 'a.js'), 'let a=1'); fs.writeFileSync(path.join(www, '.env'), 'NOPE');
  fs.writeFileSync(path.join(path.dirname(www), 'pt-outside.txt'), 'OUTSIDE-SECRET'); fs.symlinkSync(path.join(path.dirname(www), 'pt-outside.txt'), path.join(www, 'link.txt'));
  const t = setup({ wwwRoot: www }); await t.R.start({ enabled: true, port: t.port });
  const idx = await raw(t.port, 'GET', '/app/'); assert.equal(idx.code, 200); assert.equal(idx.text, '<html>hi</html>'); assert.match(idx.headers['content-type'], /text\/html/);
  const js = await raw(t.port, 'GET', '/app/assets/a.js'); assert.equal(js.text, 'let a=1'); assert.match(js.headers['content-type'], /javascript/);
  assert.equal((await raw(t.port, 'HEAD', '/app/assets/a.js')).code, 200);
  for (const p of ['/app/../pt-outside.txt', '/app/%2e%2e/pt-outside.txt', '/app/..%2fpt-outside.txt', '/app/%2e%2e%5cpt-outside.txt', '/app/assets/../../pt-outside.txt', '/app/link.txt', '/app/.env', '/app/nope', '/app/assets', '/app/%00', '/app/%zz', '/app', '/apps/x']) {
    const r = await raw(t.port, 'GET', p); assert.ok(r.code >= 400 && !r.text.includes('OUTSIDE-SECRET') && !r.text.includes('NOPE'), p + ' → ' + r.code);
  }
  assert.equal((await raw(t.port, 'POST', '/app/index.html')).code, 405);
  assert.equal((await raw(t.port, 'DELETE', '/app/index.html')).code, 405);
  t.R.stop();
  const none = setup({ wwwRoot: path.join(www, 'missing') }); await none.R.start({ enabled: true, port: none.port });
  assert.equal((await raw(none.port, 'GET', '/app/')).code, 404); none.R.stop();
});
test('no secret key, pairing code / secret or payload in any response body or log line', async () => {
  const t = setup(); await t.R.start({ enabled: true, port: t.port });
  const c = await pairClient(t, 'Phone'), bodies = [];
  const sk = P.b64enc(t.store.hostKeys().secretKey), secret = P.b64enc(c.dec.secret), reverseSk = [...sk].reverse().join('');
  for (const m of ['hello', 'quotes', 'symbols', 'status', 'positions', 'deals', 'trade', 'cmd']) { const r = await call(t, c, m, { days: 3 }); bodies.push(r.raw.text); }
  t.R.push({ symbol: 'XAUUSD' }); bodies.push((await call(t, c, 'poll', { since: 0 }, 'poll')).raw.text);
  await post(t.port, '/remote/v1/rpc', 'garbage'); t.R.revoke(c.id); t.R.stop();
  const all = bodies.join('\n') + '\n' + t.logs.join('\n');
  for (const s of [sk, reverseSk, secret, c.code, P.b64enc(c.keys.secretKey), 'SECRET-API-TOKEN', 'CLAUDE-TOKEN']) assert.ok(!all.includes(s), 'leaked: ' + s.slice(0, 8));
  assert.ok(!bodies.some((b) => b.includes('XAUUSD') && b.includes('bid')), 'replies are sealed: no plain quote data');
  assert.ok(t.logs.some((l) => l.includes('Phone') && l.includes(c.id)), 'device name + id are logged');
  assert.ok(!t.logs.some((l) => l.includes(P.b64enc(c.keys.publicKey))), 'device public key is not logged either');
});
test('local e2e: a paired test client receives ≥ 3 live synthetic quotes through poll', async () => {
  const t = setup({ pollMs: 2000 }); await t.R.start({ enabled: true, port: t.port });
  const c = await pairClient(t, 'e2e client');
  let px = 2000, n = 0;
  const tick = setInterval(() => { px += 0.1; t.R.push({ symbol: 'XAUUSD', time: new Date().toISOString(), bid: +px.toFixed(2), ask: +(px + 0.3).toFixed(2), digits: 2, n: ++n }); }, 50);
  const got = []; let since = 0; const end = Date.now() + 5000;
  while (got.length < 3 && Date.now() < end) { const r = await call(t, c, 'poll', { since }, 'poll'); assert.ok(r.ok, r.error); since = r.data.seq; got.push(...r.data.events); }
  clearInterval(tick); t.R.stop();
  assert.ok(got.length >= 3, 'events: ' + got.length);
  assert.deepEqual(got.map((e) => e.seq), got.map((e, i) => got[0].seq + i), 'sequence numbers are continuous');
  assert.ok(got.every((e) => e.q.symbol === 'XAUUSD' && typeof e.q.bid === 'number'));
  console.log(`e2e: paired "e2e client", received ${got.length} quote events via poll (seq ${got[0].seq}..${got[got.length - 1].seq})`);
});

test('rpc and poll keep separate replay counters, yet a captured envelope is refused on both routes; trade never runs through /poll', async () => {
  const trades = [];
  const t = setup({});
  const R2 = createRemote({ hooks: { ...t.hooks, trade: async (req) => { trades.push(req); return { ok: 1 }; } }, store: t.store, log: { info() {}, warn() {}, error() {} }, pollMs: 300, addresses: () => ['127.0.0.1'] });
  everyRemote.push(R2); t.R.stop();
  assert.equal(await R2.start({ enabled: true, port: t.port }), true);
  const tt = { ...t, R: R2 };
  const c = await pairClient(tt);
  // a second session with the same keys (the client's poll queue) starts lower than the rpc one: both are accepted
  const poller = new P.ClientSession({ keys: c.keys, hostPk: c.dec.hostPk });
  const big = await call(tt, c, 'quotes'); assert.equal(big.http, 200);
  const pe = poller.request('poll', { since: 0 }), pr = await post(t.port, '/remote/v1/poll', pe.env);
  assert.equal(pr.code, 200, pr.text);
  // replay each captured envelope on the same route and on the other route
  const tr = c.session.request('trade', { items: [] });
  assert.equal((await post(t.port, '/remote/v1/rpc', tr.env)).code, 200); assert.equal(trades.length, 1);
  assert.equal((await post(t.port, '/remote/v1/rpc', tr.env)).json.error, 'replay');
  const onPoll = await post(t.port, '/remote/v1/poll', tr.env);
  assert.notEqual(onPoll.code, 200); assert.equal(trades.length, 1, 'a trade envelope sent to /poll never trades');
  assert.equal((await post(t.port, '/remote/v1/poll', pe.env)).json.error, 'replay');
  // revoke everything: both routes refuse, the device list is empty
  assert.equal(R2.revokeAll(), 1);
  assert.equal((await call(tt, c, 'quotes')).http, 401);
  assert.equal((await post(t.port, '/remote/v1/poll', poller.request('poll', { since: 0 }).env)).code, 401);
  assert.deepEqual(t.store.devices(), []);
  R2.stop();
});
