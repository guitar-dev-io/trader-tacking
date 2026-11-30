// Upgrade path: data and peers written by the last price-tracker-app release (v2.16.3) must still work in this code.
// Fixtures are copies of what v2.16.3 writes (tests/fixtures/v2.16.3/). The UI side (localStorage fixture, backup/restore round trip)
// is tests/ui/upgrade-scenario.js. Report: .agents/tasks/price-tracker-app-migration-report.md section 5.2.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
process.env.PT_LOG_DIR = os.tmpdir();
const FX = path.join(__dirname, '..', 'fixtures', 'v2.16.3');
const fx = (f) => fs.readFileSync(path.join(FX, f), 'utf8');
const fxJson = (f) => JSON.parse(fx(f));
const { series } = require('./helpers.js');
const { createJournal } = require('../../gen/main/journal-store.js');
const ACC = require('../../gen/main/mt5-accounts.js');
const mt5 = require('../../gen/main/mt5.js');
const V = require('../../gen/ea-version.js');
const { buildSync } = require('esbuild');
const bundle = (rel) => { const m = { exports: {} }; new Function('module', 'exports', 'require', buildSync({ entryPoints: [path.join(__dirname, '../..', rel)], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(m, m.exports, require); return m.exports; };

// ---------------------------------------------------------------- (b) settings.json written by v2.16.3
// the built-in defaults of this version (src/main/main.ts `settings`)
const DEFAULTS = () => ({
  symbols: ['XAUUSD', 'EURUSD', 'BTCUSD'], traySymbol: 'XAUUSD', csv: false,
  api: { enabled: false, port: 8787, token: '', lan: false }, claude: { enabled: false, token: '' },
  webhook: { url: '', onSignal: true, onAlert: true }, telegram: { botToken: '', chatId: '', onSignal: true, onAlert: true },
  net: { slowMs: 800, delayMs: 3000, staleSec: 45, stuckSec: 60, notify: true }, openAtLogin: false, source: 'mt5',
  mt5: { port: 7788, autoUpdateEA: true, eaAttempted: {}, autoLaunch: true, closeOnQuit: false, eaSeen: false }, accounts: [],
});
test('(b) settings.json v2.16.3: source vcg → mt5 + vcg-removed notice, mt5.port → accounts[0], idempotent on the second load', () => {
  const { applySavedSettings } = bundle('src/main/settings-migrate.ts');
  const file = fxJson('settings.json');
  assert.equal(file.source, 'vcg'); assert.equal(file.accounts, undefined); assert.equal(file.mt5.port, 7788);
  const r = applySavedSettings(DEFAULTS(), file);
  assert.equal(r.changed, true); assert.equal(r.vcgRemoved, true);
  assert.equal(r.settings.source, 'mt5');
  assert.deepEqual(r.settings.notices, ['vcg-removed']);
  assert.equal(r.settings.accounts.length, 1);
  assert.deepEqual(r.settings.accounts[0], { id: 'a1', nickname: 'บัญชีหลัก', port: 7788, mt5Folder: '', autoLaunch: true, enabled: true, eaSeen: true });
  // the user's own values survive
  assert.equal(r.settings.api.token, 'tok-abc'); assert.equal(r.settings.api.enabled, true); assert.equal(r.settings.webhook.url, 'https://example.invalid/hook');
  assert.equal(r.settings.openAtLogin, true); assert.equal(r.settings.mt5.closeOnQuit, true, 'an explicitly saved closeOnQuit is kept (the new default only applies to files without the key)');
  // the app writes the file back (JSON.stringify(settings, null, 2)); loading that file again changes nothing
  const saved = JSON.parse(JSON.stringify(r.settings, null, 2));
  const again = applySavedSettings(DEFAULTS(), saved);
  assert.equal(again.changed, false, 'second load: no rewrite'); assert.equal(again.vcgRemoved, false);
  assert.deepEqual(again.settings, r.settings); assert.deepEqual(again.settings.notices, ['vcg-removed'], 'notice stays until the window acknowledges it');
  assert.equal(JSON.stringify(again.settings, null, 2), JSON.stringify(saved, null, 2), 'byte-identical file');
});
test('(b) settings.json: a custom mt5.port becomes account #1; a file that already says mt5 gets no notice; first run writes nothing', () => {
  const { applySavedSettings } = bundle('src/main/settings-migrate.ts');
  const r = applySavedSettings(DEFAULTS(), { ...fxJson('settings.json'), mt5: { ...fxJson('settings.json').mt5, port: 7801 } });
  assert.equal(r.settings.accounts[0].port, 7801);
  const m = applySavedSettings(DEFAULTS(), { ...fxJson('settings.json'), source: 'mt5' });
  assert.equal(m.vcgRemoved, false); assert.equal(m.settings.notices, undefined); assert.equal(m.changed, true, 'accounts still need to be written once');
  const first = applySavedSettings(DEFAULTS(), null);
  assert.equal(first.vcgRemoved, false); assert.equal(first.settings.source, 'mt5'); assert.equal(first.settings.accounts[0].port, 7788);
  // a file without the closeOnQuit key gets the new default (false), unlike v2.16.3's true — reported in test-notes.md
  const noKey = fxJson('settings.json'); delete noKey.mt5.closeOnQuit;
  assert.equal(applySavedSettings(DEFAULTS(), noKey).settings.mt5.closeOnQuit, false);
});

// ---------------------------------------------------------------- (c) journal file v:1 written by v2.16.3
test('(c) journal file v:1 from v2.16.3 is read by the new journal store (same file name, deals/snapshots intact, schema not rewritten)', async () => {
  const name = fs.readdirSync(FX).find((f) => /^journal-.*\.json$/.test(f));
  const key = name.replace(/^journal-/, '').replace(/\.json$/, '');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jr-up-')); fs.copyFileSync(path.join(FX, name), path.join(dir, key + '.json'));
  const before = fs.readFileSync(path.join(dir, key + '.json'), 'utf8'), old = JSON.parse(before);
  assert.equal(old.v, 1);
  // offline: the last journal on disk
  const off = createJournal({ dir, mt5: { connected: () => false, deals: async () => [] }, timers: false, accountId: 'a1' });
  const o = off.openLast();
  assert.equal(o.deals.length, old.deals.length); assert.equal(o.snapshots.length, 2); assert.equal(o.account.currency, 'USD');
  assert.ok(o.deals.every((d) => d.acc === 'a1'), 'deals get the account id when read (multi-account)');
  assert.deepEqual(o.deals.map((d) => d.ticket), old.deals.map((d) => d.ticket));
  assert.equal(fs.readFileSync(path.join(dir, key + '.json'), 'utf8'), before, 'reading does not rewrite the file');
  // the EA of the same account says hello: same key → same file, data kept, new deal merged, file stays v:1
  const calls = [];
  const fake = { connected: () => true, deals: async (a, b) => { calls.push([a, b]); return [{ ticket: 99, pos: 600, s: 'XAUUSD', side: 'buy', entry: 'in', vol: 0.1, price: 3440, profit: 0, commission: 0, swap: 0, time: old.syncedAt + 100 }]; } };
  const j = createJournal({ dir, mt5: fake, timers: false, now: () => old.syncedAt + 3600, accountId: 'a1' });
  const hello = fxJson('ea-hello-103.json');
  assert.equal(j.keyOf(hello), key, 'file name / hash identical to v2.16.3');
  j.onConnect(hello); await new Promise((r) => setTimeout(r, 20)); await j.sync();
  const g = j.get();
  assert.equal(g.deals.length, old.deals.length + 1); assert.ok(g.deals.some((d) => d.ticket === 99));
  assert.equal(g.account.broker, 'Brex'); assert.equal(g.account.currency, 'USD');
  j.flush();
  const after = JSON.parse(fs.readFileSync(path.join(dir, key + '.json'), 'utf8'));
  assert.equal(after.v, 1); assert.equal(fs.readdirSync(dir).filter((f) => f.endsWith('.json')).length, 1, 'no second file');
  assert.deepEqual(after.snapshots.slice(0, 2), old.snapshots);
  assert.ok(calls.length >= 1);
});

// ---------------------------------------------------------------- (d, data part) backup file schema:3
test('(d) backup file schema:3 from v2.16.3 has the shape restore() accepts (full round trip through the UI: tests/ui/upgrade-scenario.js)', () => {
  const b = fxJson('backup-schema3.json'), ls = fxJson('localStorage.json');
  assert.equal(b.app, 'Price Tracker'); assert.equal(b.schema, 3); assert.deepEqual(b.local, ls);
  assert.ok(Object.values(b.local).every((v) => typeof v === 'string' && (JSON.parse(v), true)), 'values are raw localStorage strings');
  assert.deepEqual(Object.keys(b.main).sort(), ['api', 'net', 'openAtLogin', 'telegram', 'webhook']);
});

// ---------------------------------------------------------------- (e) user scripts written for v2.16.3
test('(e) old user scripts (ta.sma/ema/rsi/atr/crossover) give the same result as v2.16.3\'s custom.js, incl. all its bundled examples', () => {
  globalThis.window = globalThis.window || {};
  new Function(fx('custom.js'))();                      // v2.16.3's src: sets window.CUSTOM
  const OLD = globalThis.window.CUSTOM; assert.ok(OLD && OLD.run);
  const NEW = bundle('src/chart/custom.ts').CUSTOM;
  const b = series(400);
  for (const k of ['sma', 'ema', 'wma', 'rma', 'stdev', 'highest', 'lowest', 'change', 'rsi', 'tr', 'atr', 'crossover', 'crossunder']) assert.equal(typeof NEW.TA[k], 'function', 'ta.' + k + ' still exists');
  const user = `const n = input('period', 14), f = ta.ema(close, 9), s = ta.sma(close, 21), r = ta.rsi(close, n), a = ta.atr(candles, n);
    plot('f', f, { color: '#f00' }); plot('s', s); plot('r', r, { pane: 'sub' }); plot('a', a, { pane: 'sub', type: 'histogram' }); hline(70);
    for (let i = 1; i < close.length; i++) { if (ta.crossover(f, s, i)) marker(i, { text: 'UP' }); if (ta.crossover(r, 50, i)) marker(i, { text: 'R', position: 'above' }); if (ta.crossunder(f, s, i)) marker(i, { text: 'DN' }); }`;
  const scripts = { user, ...OLD.EXAMPLES, template: OLD.TEMPLATE };
  assert.ok(Object.keys(OLD.EXAMPLES).length >= 3);
  for (const [name, code] of Object.entries(scripts)) {
    const a = OLD.run(code, b, {}), c = NEW.run(code, b, {});
    assert.equal(a.error, null, 'old: ' + name); assert.deepEqual(c, a, name);
    assert.ok(a.plots.length > 0 && a.plots.every((p) => p.values.length === b.length), name);
  }
  assert.ok(OLD.run(user, b).markers.length > 0, 'the markers part of the fixture script is exercised');
  // the saved params of an added indicator ({fast, slow} from input()) are still read
  const ex = OLD.EXAMPLES['EMA Cross + สัญญาณ'];
  assert.deepEqual(NEW.run(ex, b, { fast: 5, slow: 13 }), OLD.run(ex, b, { fast: 5, slow: 13 }));
  // a runtime error is reported the same way
  assert.equal(NEW.run('plot("x", 5)', b).error, OLD.run('plot("x", 5)', b).error);
});

// ---------------------------------------------------------------- (f) EA build 103 (v2.16.3's EA) against this app
test('(f) old EA hello (build 103, caps pos,deals,balance): connects, quotes + positions flow, draw features refuse politely, update is offered', async () => {
  const hello = fxJson('ea-hello-103.json');
  const b = mt5.createBridge('old'), port = 20000 + Math.floor(Math.random() * 900), got = { q: [], pos: [], hello: [], status: 0 };
  b.start(port, { symbols: () => ['XAUUSD'], quote: (q) => got.q.push(q), chart() {}, status: () => { got.status++; }, positions: (p) => got.pos.push(p), hello: (i) => got.hello.push(i) });
  await new Promise((r) => setTimeout(r, 80));
  const lines = [], sock = net.connect(port, '127.0.0.1'); await new Promise((r) => sock.on('connect', r));
  let buf = ''; sock.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); lines.push(l);
    const f = l.split('|'); if (f[0] === 'DEALS') sock.write(JSON.stringify({ t: 'deals', id: +f[1], deals: [{ ticket: 5, pos: 1, s: 'XAUUSD.m', side: 'buy', entry: 'in', vol: 0.1, price: 3400, profit: 0, commission: 0, swap: 0, time: 1.75e9 }] }) + '\n'); } });
  b.positions(true);                                  // the window asked for positions before the EA connected
  await assert.doesNotReject(async () => { sock.write(JSON.stringify(hello) + '\n'); await new Promise((r) => setTimeout(r, 120)); });
  const s = b.status();
  assert.equal(s.connected, true); assert.equal(s.eaBuild, 103); assert.equal(s.eaVersion, 3); assert.equal(s.currency ?? null, null, 'no currency in the old hello'); assert.equal(s.broker, 'Brex');
  assert.ok(lines.some((l) => l.startsWith('WATCH|XAUUSD.m')), 'WATCH sent with the broker name'); assert.ok(lines.includes('POS|1'), 'pos cap → positions requested');
  sock.write(JSON.stringify({ t: 'tick', s: 'XAUUSD.m', bid: 3400.1, ask: 3400.3, ms: Date.now(), dg: 2 }) + '\n');
  // old pos message: acct without the later fields, order list present
  sock.write(JSON.stringify({ t: 'pos', acct: { currency: 'USD', balance: 1000, equity: 1010, margin: 10, free: 1000, leverage: 500, demo: true }, positions: [{ ticket: 1, s: 'XAUUSD.m', side: 'buy', vol: 0.1, open: 3400, sl: 0, tp: 0, price: 3401, profit: 10, swap: 0, time: 1.75e9, magic: 0, comment: '' }], orders: [] }) + '\n');
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(got.hello.length, 1); assert.equal(got.hello[0].build, 103); assert.deepEqual(got.hello[0].caps, ['pos', 'deals', 'balance']);
  assert.equal(got.q[0].symbol, 'XAUUSD.m'); assert.equal(got.pos.length, 1); assert.equal(got.pos[0].positions.length, 1);
  // deals (journal) still work through the cap
  const ds = await b.deals(1.74e9, 1.76e9); assert.equal(ds.length, 1);
  // drawing needs cap 'draw' (EA ≥ 1.07): a clear rejection, nothing sent
  await assert.rejects(b.drawSync('XAUUSD', []), /EA รุ่นเก่า/); await assert.rejects(b.drawClear(), /EA รุ่นเก่า/);
  assert.equal(lines.filter((l) => /^OBJ/.test(l)).length, 0);
  // the account chip shows "EA old" (not an error) and the EA auto-update is offered for this build
  assert.equal(ACC.connState({ enabled: true, connected: true, eaBuild: 103, bundled: 107, backoffUntil: 0, lostAt: 0, running: true, now: Date.now() }), 'ea-old');
  assert.equal(V.helloBuild({ build: s.eaBuild, v: s.eaVersion }), 103);
  assert.deepEqual(V.shouldUpdate({ info: { build: 103, v: 3 }, bundled: 107, enabled: true, attempted: {}, account: 'BrexCapital-Server' }), { ok: true, have: 103 }, 'update offered');
  sock.end(); b.stop();
});
