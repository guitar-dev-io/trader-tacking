// Remote channel protocol (src/core/remote-proto.ts): sealing, pairing, replay guard, rate limiter, read-only dispatch.
const test = require('node:test'), assert = require('node:assert');
const P = require('../../gen/remote-proto.js');
const nacl = require('tweetnacl');
const host = P.newKeyPair(), dev = P.newKeyPair();
const nonce = (c = 1) => P.makeNonce(new Uint8Array(16).fill(7), c);
const clock = (t = 1_700_000_000_000) => { const f = () => f.t; f.t = t; return f; };

test('seal / open round trip between device and host', () => {
  const env = P.seal({ hello: 'ß', n: 1 }, nonce(5), host.publicKey, dev.secretKey, P.deviceId(dev.publicKey));
  const o = P.open(env, dev.publicKey, host.secretKey);
  assert.deepEqual(o.payload, { hello: 'ß', n: 1 });
  assert.equal(P.nonceCounter(o.nonce), 5);
  assert.deepEqual(Array.from(o.nonce.slice(0, 16)), Array(16).fill(7));
});
test('nonce = 16-byte prefix + 8-byte big-endian counter (also above 2^32)', () => {
  const n = P.makeNonce(new Uint8Array(16), 2 ** 40 + 3);
  assert.equal(n.length, 24); assert.equal(P.nonceCounter(n), 2 ** 40 + 3);
  assert.deepEqual(Array.from(n.slice(16)), [0, 0, 1, 0, 0, 0, 0, 3]);
  assert.throws(() => P.makeNonce(new Uint8Array(15), 1)); assert.throws(() => P.makeNonce(new Uint8Array(16), -1));
});
test('a tampered envelope and a wrong key are rejected', () => {
  const env = P.seal({ a: 1 }, nonce(), host.publicKey, dev.secretKey);
  const c = P.b64dec(env.c); c[3] ^= 1;
  assert.equal(P.open({ ...env, c: P.b64enc(c) }, dev.publicKey, host.secretKey), null, 'ciphertext flipped');
  const n = P.b64dec(env.n); n[23] ^= 1;
  assert.equal(P.open({ ...env, n: P.b64enc(n) }, dev.publicKey, host.secretKey), null, 'nonce flipped');
  const other = P.newKeyPair();
  assert.equal(P.open(env, other.publicKey, host.secretKey), null, 'wrong sender key');
  assert.equal(P.open(env, dev.publicKey, other.secretKey), null, 'wrong host key');
  assert.equal(P.parseEnvelope({ n: 'x', c: 'y' }), null); assert.equal(P.parseEnvelope({ n: env.n, c: env.c, d: 'ZZ' }), null); assert.equal(P.parseEnvelope(null), null);
});
test('replay guard: counter must grow, timestamp within ±120 s, counters before the floor refused', () => {
  const now = clock(), g = new P.ReplayGuard({ now, floor: 100 });
  assert.equal(g.accept('d', 200, now()), 'ok');
  assert.equal(g.accept('d', 200, now()), 'replay');
  assert.equal(g.accept('d', 150, now()), 'replay');
  assert.equal(g.accept('d', 201, now() - 121_000), 'stale');
  assert.equal(g.accept('d', 201, now() + 121_000), 'stale');
  assert.equal(g.accept('d', 201, now() - 119_000), 'ok');
  assert.equal(g.accept('other', 50, now()), 'replay', 'below the floor (recorded before the host started)');
  assert.equal(g.accept('other', 5, NaN), 'stale');
  assert.equal(g.accept('other', 1.5, now()), 'replay');
});
test('pairing code: round trip and strict validation', () => {
  const secret = new Uint8Array(16).fill(9);
  const code = P.encodePairingCode({ hosts: ['192.168.1.5', 'mac.local'], port: 8788, hostPk: host.publicKey, secret, expires: 1234567 });
  const d = P.decodePairingCode(code);
  assert.deepEqual(d.hosts, ['192.168.1.5', 'mac.local']); assert.equal(d.port, 8788); assert.equal(d.expires, 1234567);
  assert.deepEqual(Array.from(d.hostPk), Array.from(host.publicKey)); assert.deepEqual(Array.from(d.secret), Array.from(secret));
  const mk = (o) => P.b64enc(P.utf8(JSON.stringify({ v: 1, h: ['1.2.3.4'], p: 8788, k: P.b64enc(host.publicKey), s: P.b64enc(secret), e: 1, ...o })));
  assert.ok(P.decodePairingCode(mk({})));
  for (const bad of [{ v: 2 }, { h: [] }, { h: ['a b'] }, { h: [1] }, { h: Array(9).fill('a') }, { p: 80 }, { p: 70000 }, { p: 1.5 }, { k: P.b64enc(new Uint8Array(31)) }, { s: P.b64enc(new Uint8Array(15)) }, { e: 'x' }, { e: -1 }, { k: '***' }]) assert.equal(P.decodePairingCode(mk(bad)), null, JSON.stringify(bad));
  for (const bad of ['', 'not base64!', null, 42, 'a'.repeat(3000), P.b64enc(P.utf8('{"v":1'))]) assert.equal(P.decodePairingCode(bad), null);
});
function pairingSetup(opts = {}) {
  const now = clock(), pm = new P.PairingManager({ hostKeys: host, now, ...opts }), client = P.newKeyPair();
  const { code, expiresAt } = pm.start(['10.0.0.2'], 8788), d = P.decodePairingCode(code);
  return { now, pm, client, d, expiresAt, req: (secret = d.secret, name = 'iPhone') => P.pairRequest(secret, client.publicKey, name) };
}
test('pairing: handshake, ack sealed to the device key, secret is single use', () => {
  const s = pairingSetup(), r = s.pm.handle(s.req());
  assert.ok(r.ok); assert.equal(r.device.id, P.deviceId(s.client.publicKey)); assert.equal(r.device.name, 'iPhone');
  assert.deepEqual(P.openPairAck(r.reply, s.d.hostPk, s.client.secretKey), { id: r.device.id });
  assert.equal(P.openPairAck(r.reply, P.newKeyPair().publicKey, s.client.secretKey), null, 'ack from another host key');
  assert.equal(P.openPairAck(r.reply, s.d.hostPk, P.newKeyPair().secretKey), null, 'ack is for this device only');
  assert.deepEqual(s.pm.handle(s.req()), { ok: false, error: 'no-pairing' }, 'second use of the same secret');
});
test('pairing: expires after 120 s', () => {
  const s = pairingSetup(); assert.equal(s.expiresAt - s.now(), 120_000);
  s.now.t += 120_001;
  assert.deepEqual(s.pm.handle(s.req()), { ok: false, error: 'no-pairing' }); assert.equal(s.pm.pending, false);
});
test('pairing: 5 wrong tries invalidate the code, even for the right secret afterwards', () => {
  const s = pairingSetup(), wrong = new Uint8Array(16).fill(1);
  for (let i = 0; i < 4; i++) assert.deepEqual(s.pm.handle(s.req(wrong)), { ok: false, error: 'bad-secret' });
  assert.equal(s.pm.pending, true);
  assert.deepEqual(s.pm.handle(s.req(wrong)), { ok: false, error: 'bad-secret' });
  assert.equal(s.pm.pending, false);
  assert.deepEqual(s.pm.handle(s.req()), { ok: false, error: 'no-pairing' });
});
test('pairing: a new code replaces the old one; a malformed body is refused without using a try', () => {
  const s = pairingSetup(), old = s.req(), again = s.pm.start(['10.0.0.2'], 8788), d2 = P.decodePairingCode(again.code);
  assert.deepEqual(s.pm.handle(old), { ok: false, error: 'bad-secret' });
  assert.deepEqual(s.pm.handle({ nope: 1 }), { ok: false, error: 'bad-request' });
  assert.ok(s.pm.handle(P.pairRequest(d2.secret, s.client.publicKey, 'x\u0000\n y')).device.name === 'x y');
});
test('rate limiter: 30 req/s per IP, 5 failed auths per minute block for 5 minutes', () => {
  const now = clock(), rl = new P.RateLimiter({ now });
  for (let i = 0; i < 30; i++) assert.ok(rl.allow('a'), 'burst ' + i);
  assert.equal(rl.allow('a'), false); assert.ok(rl.allow('b'), 'other IP unaffected');
  now.t += 1000; assert.ok(rl.allow('a'), 'refilled after a second');
  for (let i = 0; i < 4; i++) rl.fail('c'); assert.equal(rl.blocked('c'), false); assert.ok(rl.allow('c'));
  rl.fail('c'); assert.ok(rl.blocked('c')); assert.equal(rl.allow('c'), false);
  now.t += 299_000; assert.equal(rl.allow('c'), false);
  now.t += 2000; assert.ok(rl.allow('c'), 'block over after 5 minutes');
  const rl2 = new P.RateLimiter({ now });
  for (let i = 0; i < 4; i++) { rl2.fail('d'); now.t += 20_000; } rl2.fail('d');
  assert.equal(rl2.blocked('d'), false, 'failures older than a minute do not add up');
});
function spyHooks() {
  const calls = [], h = {};
  for (const k of ['quotes', 'symbols', 'status', 'positions', 'deals']) h[k] = (...a) => { calls.push(k); return k === 'positions' || k === 'deals' ? Promise.resolve({ k, a }) : k === 'symbols' ? ['XAUUSD'] : k === 'status' ? { version: '1', api: { token: '***', port: 8787 }, accounts: [{ id: 'a1', nickname: 'x', mt5Folder: '/Users/me/mt5', login: 5, state: 'connected' }], mt5: { connected: true, login: 5, broker: 'B' } } : { XAUUSD: { bid: 1 } }; };
  return { calls, hooks: h };
}
test('method allow-list: anything but READ_METHODS is forbidden before a hook is called', async () => {
  assert.deepEqual([...P.READ_METHODS], ['hello', 'quotes', 'symbols', 'status', 'positions', 'deals', 'poll', 'history', 'tradeSettings']);
  const { calls, hooks } = spyHooks(), ring = new P.QuoteRing();
  for (const m of ['trade', 'mt5-trade', 'cmd', 'settings', 'draw', 'api-cmd', 'toString', '__proto__', 'constructor', '', 'QUOTES', ' quotes', 42, null, undefined, {}, ['quotes']])
    assert.deepEqual(await P.dispatchRead(m, {}, hooks, ring), { ok: false, error: 'forbidden' }, String(m));
  assert.deepEqual(calls, []);
});
test('read methods call their hook; deals are capped at 365 days; status is a whitelist', async () => {
  const { calls, hooks } = spyHooks(), ring = new P.QuoteRing(), now = () => 1_700_000_000_000;
  assert.equal((await P.dispatchRead('hello', {}, hooks, ring, now)).data.v, 1);
  assert.deepEqual((await P.dispatchRead('quotes', {}, hooks, ring)).data, { XAUUSD: { bid: 1 } });
  assert.deepEqual((await P.dispatchRead('symbols', {}, hooks, ring)).data, ['XAUUSD']);
  assert.equal((await P.dispatchRead('positions', {}, hooks, ring)).data.k, 'positions');
  assert.equal((await P.dispatchRead('deals', { days: 99999 }, hooks, ring, now)).data.a[0], 1_700_000_000 - 365 * 86400);
  assert.equal((await P.dispatchRead('deals', {}, hooks, ring, now)).data.a[0], 1_700_000_000 - 7 * 86400);
  assert.equal((await P.dispatchRead('deals', { days: -5 }, hooks, ring, now)).data.a[0], 1_700_000_000 - 1 * 86400);
  const st = (await P.dispatchRead('status', {}, hooks, ring)).data, text = JSON.stringify(st);
  assert.ok(!text.includes('token') && !text.includes('8787') && !text.includes('/Users/me') && !('api' in st));
  assert.equal(st.accounts[0].login, 5); assert.equal(st.mt5.login, 5);
  assert.deepEqual(calls, ['quotes', 'symbols', 'positions', 'deals', 'deals', 'deals', 'status']);
  const bad = await P.dispatchRead('positions', {}, { ...hooks, positions: () => Promise.reject(new Error('boom')) }, ring);
  assert.deepEqual(bad, { ok: false, error: 'failed: boom' });
});
test('trade: only dispatch() with a host trade hook reaches it; dispatchRead never does; errors come back as ok:false', async () => {
  const { hooks } = spyHooks(), ring = new P.QuoteRing(), seen = [];
  assert.equal(P.TRADE_METHOD, 'trade');
  assert.deepEqual(await P.dispatch('trade', { items: [] }, hooks, ring), { ok: false, error: 'forbidden' }, 'no trade hook → forbidden');
  const withTrade = { ...hooks, trade: async (req, dev) => { seen.push([req, dev]); return { accounts: [] }; } };
  assert.deepEqual(await P.dispatchRead('trade', {}, withTrade, ring), { ok: false, error: 'forbidden' }, 'dispatchRead stays read-only');
  assert.deepEqual(await P.dispatch('trade', { items: [1] }, withTrade, ring, Date.now, 'dev1'), { ok: true, data: { accounts: [] } });
  assert.deepEqual(seen, [[{ items: [1] }, 'dev1']]);
  const refused = await P.dispatch('trade', {}, { ...hooks, trade: async () => { throw new Error('ยังไม่อนุญาต'); } }, ring);
  assert.deepEqual(refused, { ok: false, error: 'ยังไม่อนุญาต' });
  assert.deepEqual(await P.dispatch('cmd', {}, withTrade, ring), { ok: false, error: 'forbidden' });
  assert.deepEqual((await P.dispatch('quotes', {}, withTrade, ring)).data, { XAUUSD: { bid: 1 } }, 'reads still go through');
});
test('history: validated symbol / timeframe / limit before the hook; tradeSettings defaults to off', async () => {
  const { hooks } = spyHooks(), ring = new P.QuoteRing(), now = () => Date.UTC(2026, 0, 1), got = [];
  assert.deepEqual(await P.dispatchRead('history', { symbol: 'XAUUSD', candleType: 3 }, hooks, ring), { ok: false, error: 'unsupported' });
  const h = { ...hooks, history: async (o) => { got.push(o); return { symbol: o.symbol, history: { candles: [] } }; } };
  for (const bad of [{}, { symbol: 'XAU USD', candleType: 3 }, { symbol: 'XAUUSD', candleType: 'H1' }, { symbol: 'XAUUSD', candleType: 2.5 }, { symbol: 'XAUUSD', candleType: -1 }, { symbol: 'X'.repeat(10) + '|HIST', candleType: 1 }])
    assert.deepEqual(await P.dispatchRead('history', bad, h, ring, now), { ok: false, error: 'bad-request' }, JSON.stringify(bad));
  assert.equal(got.length, 0);
  const r = await P.dispatchRead('history', { symbol: 'XAUUSD.m', candleType: 3, limit: 99999 }, h, ring, now);
  assert.equal(r.ok, true); assert.deepEqual(got[0], { symbol: 'XAUUSD.m', candleType: 3, limit: P.MAX_HISTORY_BARS, to: new Date(now()).toISOString() });
  await P.dispatchRead('history', { symbol: 'EURUSD', candleType: 0, limit: 50, to: '2025-12-01T00:00:00Z' }, h, ring, now);
  assert.deepEqual(got[1], { symbol: 'EURUSD', candleType: 0, limit: 50, to: '2025-12-01T00:00:00Z' });
  assert.deepEqual((await P.dispatchRead('tradeSettings', {}, hooks, ring)).data, { enabled: false, live: false, terms: 0, maxExposure: 0 });
  assert.deepEqual((await P.dispatchRead('tradeSettings', {}, { ...hooks, tradeSettings: () => ({ enabled: true }) }, ring)).data, { enabled: true });
});
test('pairing link: the code rides in the #fragment; pasted links / bare codes / junk are parsed strictly', () => {
  assert.equal(P.pairLink('192.168.1.5', 8788, 'abc_-1'), 'http://192.168.1.5:8788/app/#pair=abc_-1');
  assert.equal(P.pairLink('fe80::1', 8788, 'x'), 'http://[fe80::1]:8788/app/#pair=x');
  assert.equal(P.extractPairCode('http://192.168.1.5:8788/app/#pair=abc_-1'), 'abc_-1');
  assert.equal(P.extractPairCode('  http://h:1/app/?x=1&pair=Zz9  '), 'Zz9');
  assert.equal(P.extractPairCode('abcDEF012-_'), 'abcDEF012-_');
  for (const bad of ['', '   ', 'http://h/app/', 'has space', '<script>', null, undefined, 'x'.repeat(5000)]) assert.equal(P.extractPairCode(bad), '', String(bad).slice(0, 20));
});
test('quote ring: sequence numbers, bounded size, gap and restart detection', () => {
  const r = new P.QuoteRing(3);
  assert.deepEqual(r.since(0), { seq: 0, events: [], gap: false });
  for (let i = 1; i <= 5; i++) r.push({ symbol: 'S' + i });
  const a = r.since(0); assert.deepEqual(a.events.map((e) => e.seq), [3, 4, 5]); assert.equal(a.gap, true);
  const b = r.since(3); assert.deepEqual(b.events.map((e) => e.seq), [4, 5]); assert.equal(b.gap, false); assert.equal(b.seq, 5);
  assert.deepEqual(r.since(5), { seq: 5, events: [], gap: false });
  assert.equal(r.since(99).gap, true, 'client is ahead of a restarted host'); assert.equal(r.since(99).seq, 5);
  assert.equal(r.since(0, 1).events.length, 1);
});
test('client session: counter never goes back, the reply must echo the request counter', () => {
  const t = clock(), cs = new P.ClientSession({ keys: dev, hostPk: host.publicKey, now: t }), rs = new P.ReplySealer(host.secretKey);
  const a = cs.request('quotes'), b = cs.request('quotes');
  assert.ok(b.counter > a.counter); t.t -= 5_000; assert.ok(cs.request('quotes').counter > b.counter, 'clock going back');
  const o = P.open(a.env, dev.publicKey, host.secretKey);
  assert.equal(o.payload.m, 'quotes'); assert.equal(a.env.d, P.deviceId(dev.publicKey));
  const reply = rs.seal(a.counter, { ok: true, data: { x: 1 } }, dev.publicKey);
  assert.deepEqual(cs.reply(reply, a.counter), { ok: true, data: { x: 1 } });
  assert.deepEqual(cs.reply(reply, b.counter), { ok: false, error: 'bad-reply' }, 'a reply of another request');
  assert.deepEqual(cs.reply({ n: 'a', c: 'b' }, a.counter), { ok: false, error: 'bad-reply' });
  assert.deepEqual(cs.reply(rs.seal(a.counter, { ok: false, error: 'forbidden' }, dev.publicKey), a.counter), { ok: false, error: 'forbidden' });
  const nonces = new Set([P.b64dec(reply.n).join(), P.b64dec(rs.seal(1, { ok: true, data: 1 }, dev.publicKey).n).join()]); assert.equal(nonces.size, 2);
});
test('base64url helpers are strict', () => {
  for (const n of [0, 1, 2, 3, 31, 32]) { const b = nacl.randomBytes(n); assert.deepEqual(Array.from(P.b64dec(P.b64enc(b))), Array.from(b)); }
  assert.equal(P.b64dec('a+b/'), null); assert.equal(P.b64dec('abcde'), null); assert.equal(P.b64dec(5), null); assert.equal(P.b64dec('ab=='), null);
});
