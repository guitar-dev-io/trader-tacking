// Trade through the bridge and the main-process gate, with a FAKE EA on a loopback socket (never a real terminal, never a real order).
const test = require('node:test'), assert = require('node:assert'), net = require('node:net'), path = require('node:path');
const { buildSync } = require('esbuild');
const bundle = (rel) => { const m = { exports: {} }; new Function('module', 'exports', 'require', buildSync({ entryPoints: [path.join(__dirname, '../..', rel)], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(m, m.exports, require); return m.exports; };
const mt5 = require('../../gen/main/mt5.js'), R = require('../../gen/main/trade-run.js'), M = bundle('src/main/settings-migrate.ts'), T = require('../../gen/mt5-trade.js');
const quiet = { symbols: () => [], quote: () => {}, chart: () => {}, status: () => {} };
const PORT = () => 21000 + Math.floor(Math.random() * 800);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const open = (o = {}) => ({ op: 'open', symbol: 'XAUUSD', side: 'buy', type: 'market', vol: 0.1, price: 0, sl: 0, tp: 0, ...o });
/** a fake EA: answers every TRADE line through `reply(fields) → {ok, ticket, code, msg} | null (= stay silent)` */
async function fakeEA(port, { caps = ['pos', 'trade'], reply = () => ({ ok: true, ticket: 1000 }), demo = true, positions } = {}) {
  const sock = net.connect(port, '127.0.0.1'); await new Promise((r) => sock.on('connect', r));
  const lines = []; let buf = '';
  sock.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); lines.push(line); const f = line.split('|');
    if (f[0] === 'POS') sock.write(JSON.stringify({ t: 'pos', acct: { currency: 'USD', balance: 1000, equity: 1000, demo }, positions: positions || [], orders: [] }) + '\n');
    if (f[0] === 'TRADE') { const r = reply(f); if (r) sock.write(JSON.stringify({ t: 'trade', id: +f[1], ...r }) + '\n'); } } });
  sock.write(JSON.stringify({ t: 'hello', v: 3, build: 110, caps, broker: 'Fake', server: 'F-1', offset: 0, symbols: ['XAUUSD'] }) + '\n');
  return { sock, lines, trades: () => lines.filter((l) => l.startsWith('TRADE|')) };
}
async function link(eaOpts) {
  const port = PORT(), b = mt5.createBridge('t' + port); b.start(port, quiet); b.positions(true); await sleep(80);
  const ea = await fakeEA(port, eaOpts); await sleep(150);
  return { b, ea, done: () => { ea.sock.destroy(); b.stop(); } };
}
test('bridge: a batch is sent one line at a time, each answered by its own reply', async () => {
  const { b, ea, done } = await link({ reply: (f) => ({ ok: true, ticket: 500 + +f[1] }) });
  const items = [{ op: 'close', ticket: 11 }, { op: 'cancel', ticket: 12 }, open({ vol: 0.5 })];
  const res = await b.trade(items);
  assert.deepEqual(res.map((r) => r.ok), [true, true, true]); assert.deepEqual(res.map((r) => r.key), ['11', '12', '#2']); assert.ok(res.every((r) => r.ticket > 500));
  assert.equal(ea.trades().length, 3); assert.match(ea.trades()[0], /^TRADE\|\d+\|CLOSE\|11\|0$/); assert.match(ea.trades()[2], /\|OPEN\|XAUUSD\|buy\|market\|0\.5\|0\|0\|0\|$/);
  done();
});
test('bridge: partial failure — item 2 of 3 rejected, the others still go through', async () => {
  const { b, ea, done } = await link({ reply: (f) => (f[3] === '12' ? { ok: false, code: 10019, msg: 'not enough money' } : { ok: true, ticket: +f[3] }) });
  const res = await b.trade([{ op: 'close', ticket: 11 }, { op: 'close', ticket: 12 }, { op: 'close', ticket: 13 }]);
  assert.deepEqual(res.map((r) => r.ok), [true, false, true]); assert.equal(res[1].error, 'not enough money'); assert.ok(!res[1].unknown);
  assert.equal(ea.trades().length, 3); assert.deepEqual(T.summarise(res), { total: 3, ok: 2, failed: 1, unknown: 0 });
  done();
});
test('bridge: no reply within the timeout = unknown result, never sent twice', async () => {
  const { b, ea, done } = await link({ reply: (f) => (f[3] === '12' ? null : { ok: true, ticket: 1 }) });
  const res = await b.trade([{ op: 'close', ticket: 12 }, { op: 'close', ticket: 13 }], { timeoutMs: 120 });
  assert.equal(res[0].ok, false); assert.equal(res[0].unknown, true); assert.match(res[0].error, /ไม่ทราบผล — ตรวจสอบในรายการออเดอร์/);
  assert.equal(res[1].ok, true, 'the next order still goes');
  await sleep(150); assert.equal(ea.trades().length, 2, 'no automatic retry');
  done();
});
test('bridge: refused before anything is sent — not connected, EA without the trade cap, invalid batch', async () => {
  await assert.rejects(mt5.createBridge('x').trade([{ op: 'close', ticket: 1 }]), /ยังไม่ได้เชื่อมต่อ/);
  const old = await link({ caps: ['pos', 'deals', 'draw', 'syms'] });
  await assert.rejects(old.b.trade([{ op: 'close', ticket: 1 }]), /EA รุ่นเก่า/); assert.equal(old.ea.trades().length, 0); old.done();
  const { b, ea, done } = await link();
  await assert.rejects(b.trade(Array.from({ length: 21 }, (_, i) => ({ op: 'close', ticket: i + 1 }))), /20/);
  await assert.rejects(b.trade([open({ vol: 11 })]), /10 lot/);
  await assert.rejects(b.trade([{ op: 'modify', ticket: 1, side: 'buy', ref: 100, sl: 101, tp: 0 }]), /SL ต้องต่ำกว่า/);
  assert.equal(ea.trades().length, 0, 'nothing reached the EA'); done();
});
test('bridge: link lost while an order is in flight = unknown right away', async () => {
  const { b, ea, done } = await link({ reply: () => null });
  const p = b.trade([{ op: 'close', ticket: 5 }], { timeoutMs: 5000 }); await sleep(100); ea.sock.destroy();
  const res = await p; assert.equal(res[0].unknown, true); done();
});
// ---- the gate in the main process (fake bridges: never a socket, never an order) ----
const fakeBridge = ({ demo = true, positions = [], orders = [], snap = true, trade } = {}) => {
  const calls = [];
  return { calls, getPositions: () => (snap ? { at: 1, acct: { currency: 'USD', balance: 1, equity: 1, demo }, positions, orders } : null),
    trade: trade || (async (items) => { calls.push(items); return items.map((it, i) => ({ key: T.itemKey(it, i), ok: true, ticket: 7 })); }) };
};
const ON = { enabled: true, live: false, terms: T.TERMS_VERSION, maxExposure: 0 };
const run = (req, trading, b, id = 'a1') => R.runTrade(req, { trading, accounts: [{ id, nickname: 'Demo' }], bridgeOf: (x) => (x === id ? b : undefined) });
const pos = (o = {}) => ({ ticket: 1, s: 'XAUUSD', side: 'buy', vol: 1, open: 100, price: 101, sl: 0, tp: 0, profit: 0, swap: 0, time: 0, ...o });
test('gate: trading OFF (the default) rejects every command and sends nothing', async () => {
  for (const trading of [{ enabled: false, live: false, terms: T.TERMS_VERSION, maxExposure: 0 }, { enabled: false, live: true, terms: 0, maxExposure: 0 }]) {
    const b = fakeBridge({ positions: [pos()] });
    const items = [{ op: 'close', ticket: 1 }, { op: 'modify', ticket: 1, side: 'buy', ref: 101, sl: 90, tp: 0 }, open(), { op: 'cancel', ticket: 2 }];
    const r = await run({ items, accounts: ['a1'] }, trading, b);
    assert.equal(r.accounts[0].ok, false); assert.match(r.accounts[0].error, /ยังไม่ได้เปิดใช้/); assert.equal(b.calls.length, 0);
  }
});
test('gate: rules not accepted (or an older rules version) = refused even when enabled', async () => {
  const b = fakeBridge({ positions: [pos()] });
  for (const terms of [0, T.TERMS_VERSION - 1, T.TERMS_VERSION + 1]) {
    const r = await run({ items: [{ op: 'close', ticket: 1 }], accounts: ['a1'] }, { ...ON, terms }, b);
    assert.match(r.accounts[0].error, /ข้อกำหนด/);
  }
  assert.equal(b.calls.length, 0);
});
test('gate: the default settings and a settings.json from an older version have trading off; a bad value stays off', () => {
  const defaults = () => ({ symbols: [], api: { port: 8787 }, webhook: {}, telegram: {}, claude: {}, net: {}, mt5: { port: 7788 }, accounts: [], trading: { enabled: false, live: false, terms: 0, maxExposure: 0 } });
  const t = (s) => M.applySavedSettings(defaults(), s).settings.trading;
  assert.deepEqual(t(null), { enabled: false, live: false, terms: 0, maxExposure: 0 });
  assert.deepEqual(t({ source: 'mt5' }), { enabled: false, live: false, terms: 0, maxExposure: 0 });
  assert.equal(t({ source: 'mt5', trading: { enabled: 'yes', live: 1, terms: T.TERMS_VERSION } }).enabled, false);
  assert.equal(t({ source: 'mt5', trading: { enabled: true, live: true, terms: 0 } }).enabled, false, 'enabled without accepted rules is switched off');
  assert.deepEqual(t({ source: 'mt5', trading: { enabled: false, live: true, terms: T.TERMS_VERSION, maxExposure: -4 } }), { enabled: false, live: false, terms: T.TERMS_VERSION, maxExposure: 0 }, 'live never stands without enabled');
  assert.deepEqual(t({ source: 'mt5', trading: { enabled: true, live: true, terms: T.TERMS_VERSION, maxExposure: 25 } }), { enabled: true, live: true, terms: T.TERMS_VERSION, maxExposure: 25 });
});
test('gate: enabled + demo account sends; the per-order results come back', async () => {
  const b = fakeBridge({ positions: [pos(), pos({ ticket: 2 })] });
  const r = await run({ items: [{ op: 'close', ticket: 1 }, { op: 'close', ticket: 2, vol: 0.5 }, open({ vol: 3 })], accounts: ['a1'] }, ON, b);
  const a = r.accounts[0]; assert.equal(a.ok, true); assert.equal(a.demo, true); assert.deepEqual(a.results.map((x) => x.key), ['1', '2', '#2']);
  assert.equal(b.calls.length, 1); assert.equal(b.calls[0].length, 3); assert.equal(b.calls[0][1].posVol, 1, 'bound to the real position');
});
test('gate: a real-money (or unknown) account is refused unless live is on', async () => {
  const real = fakeBridge({ demo: false, positions: [pos()] }), unknown = fakeBridge({ snap: false });
  const req = { items: [{ op: 'close', ticket: 1 }], accounts: ['a1'] };
  let r = await run(req, ON, real); assert.match(r.accounts[0].error, /บัญชีจริง/); assert.equal(r.accounts[0].demo, false); assert.equal(real.calls.length, 0);
  r = await run(req, ON, unknown); assert.match(r.accounts[0].error, /ยังไม่รู้/); assert.equal(unknown.calls.length, 0);
  r = await run(req, { ...ON, live: true }, real); assert.equal(r.accounts[0].ok, true); assert.equal(real.calls.length, 1);
});
test('gate: the renderer is not trusted — over-limit lot, >20 orders, wrong-side SL/TP, unknown ticket are rejected with a reason per order', async () => {
  const b = fakeBridge({ positions: [pos()] });
  const bad = async (items, trading = ON) => { const r = await run({ items, accounts: ['a1'] }, trading, b); assert.equal(r.accounts[0].ok, false); return r.accounts[0]; };
  let a = await bad([open({ vol: 10.5 }), open({ vol: 1 })]);
  assert.match(a.results[0].error, /เกิน 10 lot/); assert.equal(a.results.length, 2); assert.ok(a.results.every((x) => !x.ok), 'the whole batch is refused, nothing is clamped');
  a = await bad(Array.from({ length: 21 }, (_, i) => ({ op: 'cancel', ticket: i + 1 }))); assert.match(a.error, /ไม่เกิน 20/);
  // ticket 1 is a BUY at 101 in the account: SL above the price is wrong whatever the window claims (side 'sell', ref 5)
  a = await bad([{ op: 'modify', ticket: 1, side: 'sell', ref: 5, sl: 105, tp: 0 }]); assert.match(a.results[0].error, /SL ต้องต่ำกว่า/);
  a = await bad([{ op: 'modify', ticket: 1, side: 'buy', ref: 999, sl: 0, tp: 100 }]); assert.match(a.results[0].error, /TP ต้องสูงกว่า/);
  a = await bad([open({ ref: 100, tp: 99 })]); assert.match(a.results[0].error, /TP ต้องสูงกว่า/);
  a = await bad([{ op: 'close', ticket: 1, vol: 2 }]); assert.match(a.results[0].error, /ไม่เกินขนาด/);
  a = await bad([{ op: 'close', ticket: 99 }]); assert.match(a.results[0].error, /ไม่พบ/);
  a = await bad([{ op: 'nuke', ticket: 1 }, null, 'x']); assert.equal(a.results.length, 3);
  a = await bad([{ op: 'close', ticket: 1 }, { op: 'close', ticket: 1 }]); assert.match(a.results[1].error, /ซ้ำ/);
  assert.equal(b.calls.length, 0, 'not one invalid batch reached the bridge');
  await assert.rejects(run({ items: [{ op: 'close', ticket: 1 }], accounts: [] }, ON, b), /ระบุบัญชี/);
  assert.match((await run({ items: [{ op: 'close', ticket: 1 }], accounts: ['zz'] }, ON, b)).accounts[0].error, /ไม่พบบัญชี/);
});
test('gate: max total exposure counts open lots + new orders; over the line is rejected per order', async () => {
  const b = fakeBridge({ positions: [pos({ vol: 4 })], orders: [{ ticket: 5, s: 'X', type: 'buy_limit', vol: 1, price: 1, sl: 0, tp: 0, time: 0 }] });
  const r = await run({ items: [open({ vol: 2 }), open({ vol: 2 }), open({ vol: 1 })], accounts: ['a1'] }, { ...ON, maxExposure: 9 }, b);
  assert.equal(r.accounts[0].ok, false); assert.deepEqual(r.accounts[0].results.map((x) => /เกินวงเงินรวม/.test(x.error || '')), [false, false, true]); assert.equal(b.calls.length, 0);
  const ok = await run({ items: [open({ vol: 2 }), open({ vol: 2 })], accounts: ['a1'] }, { ...ON, maxExposure: 9 }, b); assert.equal(ok.accounts[0].ok, true);
});
test('phone gate: orders from a paired phone are refused unless phone orders are allowed; then the same gate as the window', async () => {
  const req = { items: [{ op: 'close', ticket: 1 }], accounts: ['a1'] };
  const phone = (allowPhone, trading, b) => R.runPhoneTrade(req, { allowPhone, device: 'dev1', trading, accounts: [{ id: 'a1', nickname: 'Demo' }], bridgeOf: (x) => (x === 'a1' ? b : undefined) });
  // allowPhone off: thrown before anything, even with trading on and a demo account
  let b = fakeBridge({ positions: [pos()] });
  await assert.rejects(phone(false, ON, b), /ไม่อนุญาตให้มือถือ/); assert.equal(b.calls.length, 0);
  // allowPhone on, but this computer's trading switch is off / rules not accepted / real account without live: refused like the window
  b = fakeBridge({ positions: [pos()] });
  let r = await phone(true, { ...ON, enabled: false }, b); assert.match(r.accounts[0].error, /ยังไม่ได้เปิดใช้/);
  r = await phone(true, { ...ON, terms: 0 }, b); assert.match(r.accounts[0].error, /ข้อกำหนด/);
  const real = fakeBridge({ demo: false, positions: [pos()] });
  r = await phone(true, ON, real); assert.match(r.accounts[0].error, /บัญชีจริง/); assert.equal(real.calls.length, 0);
  // the phone is not trusted either: an unknown ticket / over-limit lot are refused per order
  r = await R.runPhoneTrade({ items: [{ op: 'close', ticket: 999 }], accounts: ['a1'] }, { allowPhone: true, trading: ON, accounts: [{ id: 'a1', nickname: 'Demo' }], bridgeOf: () => b });
  assert.equal(r.accounts[0].ok, false); assert.equal(b.calls.length, 0);
  // allowed + trading on + demo: sent once
  r = await phone(true, ON, b); assert.equal(r.accounts[0].ok, true); assert.equal(b.calls.length, 1);
});
test('gate: a bridge failure is reported per account, not thrown', async () => {
  const b = fakeBridge({ positions: [pos()], trade: async () => { throw new Error('EA รุ่นเก่า'); } });
  const r = await run({ items: [{ op: 'close', ticket: 1 }], accounts: ['a1'] }, ON, b);
  assert.equal(r.accounts[0].ok, false); assert.match(r.accounts[0].error, /EA รุ่นเก่า/);
  const part = fakeBridge({ positions: [pos(), pos({ ticket: 2 })], trade: async (items) => [{ key: '1', ok: true, ticket: 1 }, { key: '2', ok: false, error: 'rejected' }] });
  const p = await run({ items: [{ op: 'close', ticket: 1 }, { op: 'close', ticket: 2 }], accounts: ['a1'] }, ON, part);
  assert.equal(p.accounts[0].ok, false); assert.deepEqual(p.accounts[0].results.map((x) => x.ok), [true, false]);
});
// ---- F1: a symbol name must never smuggle a second line (TRADE) to the EA ----
test('bridge: a symbol with a line break puts no TRADE line on the socket (WATCH, HIST, SUB)', async () => {
  const { b, ea, done } = await link();
  const evil = 'X\nTRADE|9|CLOSE|123|0';
  b.watch(['XAUUSD', evil, 'Y\rTRADE|9|CLOSE|1|0', 'A|B', 'C,D', 'E F']); await sleep(150);
  b.request({ slot: 'main', symbol: evil, candleType: 'h1', limit: 10, to: new Date().toISOString(), inclusive: true });
  await sleep(150);
  assert.equal(ea.trades().length, 0, 'no TRADE line reached the EA');
  assert.ok(ea.lines.every((l) => !/[\r]/.test(l)));
  assert.ok(ea.lines.some((l) => l === 'WATCH|XAUUSD'), 'the clean symbol is still watched: ' + JSON.stringify(ea.lines));
  assert.ok(ea.lines.every((l) => !/TRADE|X\b|E F|A\|B|C,D/.test(l)), 'no unsafe name on any line: ' + JSON.stringify(ea.lines));
  done();
});
test('bridge: isSafeSymbol and resolve refuse control characters, | , and whitespace', () => {
  for (const s of ['X\nY', 'X\rY', 'A|B', 'A,B', 'A B', '', 'A\u0000']) assert.equal(mt5.isSafeSymbol(s), false, JSON.stringify(s));
  for (const s of ['XAUUSD', 'XAUUSDbrex.', 'US30.cash', 'BTC-USD']) assert.equal(mt5.isSafeSymbol(s), true, s);
  assert.equal(mt5.resolve('X\nTRADE|9|CLOSE|123|0', ['XAUUSD']), '');
});
