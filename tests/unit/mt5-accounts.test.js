// Several MT5 accounts at once: accounts model + migration, port allocation, per-account startup files (ini + EA
// preset), which terminal belongs to which account, connection state, start/close commands, two EAs on two ports,
// journal deals carrying the account id, and the "all accounts" money totals.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
process.env.PT_LOG_DIR = os.tmpdir();
const ACC = require('../../gen/main/mt5-accounts.js');
const mt5 = require('../../gen/main/mt5.js');
const A = require('../../gen/main/mt5-auto.js');
const { createJournal } = require('../../gen/main/journal-store.js');
const M = require('../../gen/money.js');

test('migration: the single mt5.port of older versions becomes account #1 (idempotent)', () => {
  const m = ACC.migrateAccounts({ mt5: { port: 7790, autoLaunch: false, eaSeen: true } });
  assert.equal(m.changed, true);
  assert.deepEqual(m.accounts, [{ id: 'a1', nickname: 'บัญชีหลัก', port: 7790, mt5Folder: '', autoLaunch: false, enabled: true, eaSeen: true }]);
  const again = ACC.migrateAccounts({ accounts: m.accounts, mt5: { port: 1234 } });
  assert.equal(again.changed, false); assert.deepEqual(again.accounts, m.accounts);
  assert.equal(ACC.migrateAccounts({}).accounts[0].port, 7788, 'default port');
  assert.equal(ACC.migrateAccounts({ mt5: { port: 80 } }).accounts[0].port, 7788, 'invalid port → default');
});

test('accounts model: normalize (unique ids/ports, clamp), add / update / remove', () => {
  const n = ACC.normalizeAccounts([{ id: 'a1', port: 7788 }, { id: 'a1', port: 7788, nickname: 'x' }, { port: 99999 }, null, 'junk'], { taken: [8787] });
  assert.deepEqual(n.map((a) => [a.id, a.port]), [['a1', 7788], ['a2', 7789], ['a3', 7790]]);
  assert.equal(n[1].nickname, 'x'); assert.equal(n[0].enabled, true); assert.equal(n[0].autoLaunch, true);
  let L = ACC.migrateAccounts({}).accounts;
  L = ACC.addAccount(L, { nickname: 'บัญชีเซ็นต์' });
  assert.deepEqual(L[1], { id: 'a2', nickname: 'บัญชีเซ็นต์', port: 7789, mt5Folder: '', autoLaunch: true, enabled: true });
  L = ACC.addAccount(L, { port: 7788 });                    // asked for a used port → next free
  assert.equal(L[2].port, 7790);
  L = ACC.updateAccount(L, 'a2', { nickname: 'cent', enabled: false, port: 7800 });
  assert.equal(L[1].nickname, 'cent'); assert.equal(L[1].enabled, false); assert.equal(L[1].port, 7800);
  assert.throws(() => ACC.updateAccount(L, 'a2', { port: 7788 }), /ถูกใช้อยู่แล้ว/);
  assert.throws(() => ACC.updateAccount(L, 'a2', { port: 22 }), /1024/);
  assert.throws(() => ACC.updateAccount(L, 'a2', { port: 8787 }, { taken: [8787] }), /ถูกใช้อยู่แล้ว/, 'the local API port is not free');
  assert.throws(() => ACC.updateAccount(L, 'zz', {}), /ไม่พบ/);
  L = ACC.removeAccount(L, 'a2');
  assert.deepEqual(L.map((a) => a.id), ['a1', 'a3']);
  assert.equal(ACC.newAccountId(L), 'a2', 'ids are reused once free');
  assert.throws(() => ACC.removeAccount([L[0]], 'a1'), /อย่างน้อย 1/);
  let many = [];
  for (let i = 0; i < ACC.MAX_ACCOUNTS; i++) many = ACC.addAccount(many, {});
  assert.throws(() => ACC.addAccount(many, {}), /สูงสุด/);
});

test('port allocation: smallest free port from 7788, skipping used and taken ones', () => {
  assert.equal(ACC.nextFreePort([]), 7788);
  assert.equal(ACC.nextFreePort([{ port: 7788 }, { port: 7790 }]), 7789);
  assert.equal(ACC.nextFreePort([{ port: 7788 }, { port: 7789 }], { taken: [7790] }), 7791);
  assert.equal(ACC.nextFreePort([], { base: 80 }), 1024);
});

test('per-account ini + EA preset: the startup chart gets this account\'s port; Windows command is verbatim + minimized', () => {
  const a = { id: 'a2', port: 7789 };
  const ini = ACC.accountIni(a, { symbol: 'XAUUSDm' });
  assert.match(ini, /^\[StartUp\]\r\nExpert=PriceTrackerBridge\r\nExpertParameters=PriceTrackerBridge-a2\.set\r\nSymbol=XAUUSDm\r\nPeriod=M5\r\n/);
  assert.match(ini, /AllowLiveTrading=0/, 'read-only: no trading');
  assert.match(ACC.presetText(a), /^InpHost=127\.0\.0\.1\r\nInpPort=7789\r\n/);
  const b = ACC.presetBytes(a);
  assert.deepEqual([...b.subarray(0, 2)], [0xff, 0xfe], 'UTF-16LE BOM like MT5 writes');
  assert.match(b.subarray(2).toString('utf16le'), /InpPort=7789/);
  // planLaunch with an account (Windows portable folder with spaces)
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pt acc-')), inst = path.join(root, 'MT5 Accounts', 'a2'), exp = path.join(inst, 'MQL5', 'Experts');
  fs.mkdirSync(exp, { recursive: true }); fs.writeFileSync(path.join(inst, 'terminal64.exe'), ''); fs.writeFileSync(path.join(inst, 'MetaEditor64.exe'), '');
  const p = mt5.planLaunch({ expertsDir: exp, platform: 'win32', account: a, symbol: 'XAUUSD' });
  assert.equal(p.iniPath, path.join(inst, 'config', 'pricetracker-a2.ini'));
  assert.equal(p.preset.path, path.join(inst, 'MQL5', 'Presets', 'PriceTrackerBridge-a2.set'));
  assert.match(p.ini, /ExpertParameters=PriceTrackerBridge-a2\.set/);
  assert.deepEqual(p.launch.args, ['/portable', '/config:' + p.iniPath]);
  const c = A.minimized(p, 'win32', true);
  assert.equal(c.verbatim, true);
  assert.equal(c.args[3], `"start "" /min "${path.join(inst, 'terminal64.exe')}" /portable /config:"${p.iniPath}""`);
  const front = A.startCmd(p, 'win32', { withEA: true, min: false });
  assert.ok(!/\/min/.test(front.args[3]) && /^"start "" "/.test(front.args[3]), 'new account: in front so the user can log in');
  // without an account: the old single ini
  assert.equal(mt5.planLaunch({ expertsDir: exp, platform: 'win32' }).iniPath, path.join(inst, 'config', 'pricetracker-start.ini'));
});

test('per-account plan inside a macOS Wine bottle: Windows paths for the ini, same WINEPREFIX', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mt5m-'));
  const inst = path.join(root, 'bottle', 'drive_c', 'MT5-Accounts', 'a2'), exp = path.join(inst, 'MQL5', 'Experts');
  fs.mkdirSync(exp, { recursive: true }); fs.writeFileSync(path.join(inst, 'terminal64.exe'), '');
  const bin = path.join(root, 'MetaTrader 5.app', 'Contents', 'SharedSupport', 'wine', 'bin'); fs.mkdirSync(bin, { recursive: true }); fs.writeFileSync(path.join(bin, 'wine'), '');
  const p = mt5.planLaunch({ expertsDir: exp, platform: 'darwin', appBundles: [path.join(root, 'MetaTrader 5.app')], account: { id: 'a2', port: 7789 }, wineCandidates: [] });
  assert.equal(p.env.WINEPREFIX, path.join(root, 'bottle'));
  assert.deepEqual(p.launch.args, ['C:\\MT5-Accounts\\a2\\terminal64.exe', '/portable', '/config:C:\\MT5-Accounts\\a2\\config\\pricetracker-a2.ini']);
  assert.deepEqual(A.minimized(p, 'darwin', false).args, ['explorer', '/desktop=' + A.MAC_DESKTOP, 'C:\\MT5-Accounts\\a2\\terminal64.exe', '/portable']);
  assert.equal(ACC.newAccountFolder({ platform: 'darwin', home: '/Users/x', sourceDir: path.join(root, 'bottle', 'drive_c', 'Program Files', 'MetaTrader 5'), id: 'a3' }), path.join(root, 'bottle', 'drive_c', 'MT5-Accounts', 'a3'));
  assert.equal(ACC.newAccountFolder({ platform: 'darwin', home: '/Users/x', sourceDir: '/Applications/X', id: 'a3' }), null, 'must be inside drive_c');
  assert.equal(ACC.newAccountFolder({ platform: 'win32', home: 'C:\\Users\\me', sourceDir: 'C:\\Program Files\\MT5', id: 'a2' }), path.join('C:\\Users\\me', 'MT5-Accounts', 'a2'));
});

test('copying an MT5 folder for a new account leaves out saved logins, chart profiles (old EA port), history and logs', () => {
  for (const f of ['config/accounts.dat', 'Bases/Broker/history/XAUUSD/2025.hcc', 'logs/20251130.log', 'MQL5/Profiles/Charts/Default/chart01.chr', 'Profiles/Charts/x.chr', 'config/pricetracker-a1.ini', 'MQL5/Presets/PriceTrackerBridge-a1.set', 'Tester/cache', 'MQL5\\Logs\\x.log'])
    assert.equal(ACC.skipOnCopy(f), true, f);
  for (const f of ['terminal64.exe', 'MetaEditor64.exe', 'config/servers.dat', 'MQL5/Experts/PriceTrackerBridge.mq5', 'MQL5/Include/Trade/Trade.mqh', 'Sounds/ok.wav'])
    assert.equal(ACC.skipOnCopy(f), false, f);
});

test('which terminal belongs to which account (Windows paths and macOS pgrep lines)', () => {
  const win = ACC.parseProcs('1200|C:\\Program Files\\MetaTrader 5\\terminal64.exe\r\n3400|C:\\Users\\me\\MT5-Accounts\\a2\\terminal64.exe\r\n');
  assert.deepEqual(win.map((p) => p.pid), [1200, 3400]);
  const accs = [{ id: 'a1', mt5Folder: '' }, { id: 'a2', mt5Folder: 'C:\\Users\\Me\\MT5-Accounts\\a2' }, { id: 'a3', mt5Folder: 'C:\\Users\\me\\MT5-Accounts\\a3' }];
  assert.equal(ACC.terminalKey('', 'win32'), null);
  assert.deepEqual(ACC.runningFor(accs, win, 'win32'), { a2: 3400, a3: null, a1: 1200 }, 'account #1 (no folder) = a terminal no other account owns; case-insensitive');
  const mac = ACC.parseProcs('501 C:\\Program Files\\MetaTrader 5\\terminal64.exe /portable\n777 C:\\MT5-Accounts\\a2\\terminal64.exe /portable /config:C:\\MT5-Accounts\\a2\\config\\pricetracker-a2.ini\n12 /usr/bin/other');
  assert.equal(mac.length, 2);
  const rm = ACC.runningFor([{ id: 'a1', mt5Folder: '' }, { id: 'a2', mt5Folder: '/Users/x/Library/Application Support/net.metaquotes.wine.metatrader5/drive_c/MT5-Accounts/a2' }], mac, 'darwin');
  assert.deepEqual(rm, { a2: 777, a1: 501 });
  assert.deepEqual(ACC.runningFor([{ id: 'a1', mt5Folder: '' }], [], 'darwin'), { a1: null });
});

test('connection state per account: connected / EA old / reconnecting (backoff or just dropped) / MT5 closed / waiting / off', () => {
  const base = { enabled: true, connected: false, eaBuild: null, bundled: 105, backoffUntil: 0, lostAt: 0, running: null, now: 100000 };
  assert.equal(ACC.connState({ ...base, connected: true, eaBuild: 105 }), 'connected');
  assert.equal(ACC.connState({ ...base, connected: true, eaBuild: 104 }), 'ea-old');
  assert.equal(ACC.connState({ ...base, backoffUntil: 101000 }), 'reconnecting');
  assert.equal(ACC.connState({ ...base, lostAt: 90000, running: false }), 'reconnecting');
  assert.equal(ACC.connState({ ...base, lostAt: 10000, running: false }), 'mt5-closed');
  assert.equal(ACC.connState({ ...base, running: true }), 'waiting');
  assert.equal(ACC.connState({ ...base, enabled: false, connected: true }), 'off');
  assert.deepEqual([0, 1, 2, 5, 6, 30].map(ACC.backoffMs), [1000, 2000, 4000, 32000, 60000, 60000]);
  assert.ok(ACC.CONN_TH['mt5-closed'] && ACC.CONN_TH['ea-old']);
});

test('which account feeds a chart: its own choice, else the first connected, else the first enabled', () => {
  const L = [{ id: 'a1', enabled: true }, { id: 'a2', enabled: true }, { id: 'a3', enabled: false }];
  const conn = (s) => (id) => s.includes(id);
  assert.equal(ACC.pickAccount(L, conn([])).id, 'a1');
  assert.equal(ACC.pickAccount(L, conn(['a2'])).id, 'a2');
  assert.equal(ACC.pickAccount(L, conn(['a1', 'a2']), 'a2').id, 'a2');
  assert.equal(ACC.pickAccount(L, conn(['a1']), 'a3').id, 'a1', 'a disabled account is never picked');
  assert.equal(ACC.pickAccount([], conn([])), null);
});

test('closing one account\'s terminal: Windows by PID (graceful), macOS wine taskkill only when all are ours', () => {
  const plan = { launch: { cmd: '/wine', args: ['C:\\a\\terminal64.exe'] }, env: { WINEPREFIX: '/p' } };
  assert.deepEqual(A.closeOne(plan, 'win32', { pid: 3400, all: false }), { cmd: 'taskkill', args: ['/PID', '3400'], env: {} });
  assert.equal(A.closeOne(plan, 'win32', { pid: null, all: true }), null);
  assert.deepEqual(A.closeOne(plan, 'darwin', { pid: 777, all: true }).args, ['taskkill', '/IM', 'terminal64.exe']);
  assert.deepEqual(A.closeOne(plan, 'darwin', { pid: 777, all: false }), { cmd: 'kill', args: ['-TERM', '777'], env: {} });
});

// ------------------------------------------------------------ two EAs on two ports at the same time
function fakeEA(port, hello) {
  return new Promise((res) => {
    const sock = net.connect(port, '127.0.0.1'), cmds = [];
    let buf = '';
    sock.setEncoding('utf8');
    sock.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { cmds.push(buf.slice(0, i)); buf = buf.slice(i + 1); } });
    sock.on('connect', () => { sock.write(JSON.stringify(hello) + '\n'); res({ sock, cmds, send: (o) => sock.write(JSON.stringify(o) + '\n') }); });
  });
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('two bridges on two ports: each EA has its own account info, quotes, positions and disconnect', async (t) => {
  const p1 = 18000 + Math.floor(Math.random() * 1000), p2 = p1 + 1;
  const ev = { a1: [], a2: [] };
  const hooks = (id) => ({ symbols: () => ['XAUUSD'], quote: (q) => ev[id].push(['q', q.symbol, q.bid]), chart: () => {}, status: () => {},
    positions: (p) => ev[id].push(['pos', p && p.acct.currency]), hello: (i) => ev[id].push(['hello', i.login, i.currency, i.company]), disconnect: () => ev[id].push(['bye']) });
  const b1 = mt5.createBridge('a1'), b2 = mt5.createBridge('a2');
  b1.start(p1, hooks('a1')); b2.start(p2, hooks('a2'));
  t.after(() => { b1.stop(); b2.stop(); });
  await wait(80);
  const e1 = await fakeEA(p1, { t: 'hello', v: 3, build: 105, caps: ['pos', 'deals'], broker: 'Broker A', company: 'Broker A Ltd', server: 'A-Live', login: 111, currency: 'USD', port: p1, offset: 0, symbols: ['XAUUSD'] });
  const e2 = await fakeEA(p2, { t: 'hello', v: 3, build: 104, caps: ['pos', 'deals'], broker: 'Broker B', server: 'B-Cent', login: 222, offset: 0, symbols: ['XAUUSDc'] });
  await wait(80);
  e1.send({ t: 'tick', s: 'XAUUSD', bid: 4000.1, ask: 4000.3, ms: Date.now(), dg: 2 });
  e2.send({ t: 'tick', s: 'XAUUSDc', bid: 4001.5, ask: 4001.9, ms: Date.now(), dg: 2 });
  e2.send({ t: 'pos', acct: { currency: 'USC', balance: 100000, equity: 99000 }, positions: [], orders: [] });
  b2.positions(true);
  await wait(120);
  assert.deepEqual(ev.a1.find((x) => x[0] === 'hello'), ['hello', 111, 'USD', 'Broker A Ltd']);
  assert.deepEqual(ev.a2.find((x) => x[0] === 'hello'), ['hello', 222, undefined, undefined]);
  assert.deepEqual(ev.a1.filter((x) => x[0] === 'q'), [['q', 'XAUUSD', 4000.1]]);
  assert.deepEqual(ev.a2.filter((x) => x[0] === 'q').map((x) => x[1] + ' ' + x[2]), ['XAUUSDc 4001.5', 'XAUUSD 4001.5'], 'each account gets only its own EA ticks (+ the watchlist alias)');
  assert.equal(b1.status().login, 111); assert.equal(b1.status().currency, 'USD'); assert.equal(b1.status().port, p1);
  assert.equal(b2.status().eaBuild, 104); assert.equal(b2.status().currency, 'USC', 'currency from the positions push for EA < 1.05');
  assert.ok(e2.cmds.some((c) => c.startsWith('WATCH|XAUUSDc')), 'watchlist resolved per terminal (broker suffix)');
  assert.ok(e2.cmds.includes('POS|1') && !e1.cmds.includes('POS|1'));
  e2.sock.destroy(); await wait(100);
  assert.equal(b2.status().connected, false); assert.equal(b1.status().connected, true, 'the other account stays connected');
  assert.ok(b2.link().lostAt > 0); assert.deepEqual(ev.a2.at(-1), ['bye']);
  e1.sock.destroy(); b1.stop(); b2.stop();
});

test('port already in use → the bridge retries with backoff instead of giving up', async (t) => {
  const port = 19500 + Math.floor(Math.random() * 400);
  const blocker = net.createServer(); await new Promise((r) => blocker.listen(port, '127.0.0.1', r));
  const b = mt5.createBridge('a9'); let st = 0;
  t.after(() => { b.stop(); if (blocker.listening) blocker.close(); });
  b.start(port, { symbols: () => [], quote() {}, chart() {}, status: () => { st++; } });
  await wait(100);
  assert.ok(b.link().backoffUntil > Date.now(), 'waiting to retry'); assert.equal(b.status().listening, false); assert.ok(st > 0);
  await new Promise((r) => blocker.close(r));
  await wait(1300);
  assert.equal(b.status().listening, true, 'listening after the retry'); assert.equal(b.link().backoffUntil, 0);
  b.stop();
});

test('journal: every deal carries the account id (also deals stored before multi-account)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-jacc-'));
  const ds = [{ ticket: 1, pos: 10, s: 'XAUUSD', side: 'buy', entry: 'in', vol: 0.1, price: 4000, profit: 0, commission: -0.5, swap: 0, time: 1.7e9 },
    { ticket: 2, pos: 10, s: 'XAUUSD', side: 'sell', entry: 'out', vol: 0.1, price: 4010, profit: 10, commission: -0.5, swap: 0, time: 1.7e9 + 600 }];
  const j = createJournal({ dir, timers: false, accountId: 'a2', now: () => 1.7e9 + 3600, mt5: { connected: () => true, deals: async () => ds } });
  j.onConnect({ server: 'B-Cent', login: 222, caps: ['deals'] });
  await j.sync(); await wait(20);
  assert.ok(j.get().deals.length === 2 && j.get().deals.every((d) => d.acc === 'a2'));
  j.flush();
  const old = createJournal({ dir, timers: false, accountId: 'a7', mt5: { connected: () => false, deals: async () => [] } });
  assert.ok(old.openLast().deals.every((d) => d.acc === 'a7'), 'opened files get the id of the journal that opens them');
});

test('"all accounts" money: USC converted to USD, other currencies kept apart (no FX guess)', () => {
  const t = M.combineAccounts([
    { currency: 'USD', balance: 1000, equity: 1010, floating: 10, margin: 50, free: 960, positions: 1 },
    { currency: 'USC', balance: 100000, equity: 98000, floating: -2000, margin: 1000, free: 97000, positions: 2 },
    { currency: 'EUR', balance: 500, equity: 500, floating: 0, positions: 0 },
    { currency: '' , balance: 1 },
  ]);
  assert.deepEqual(t.map((x) => x.currency), ['USD', 'EUR']);
  assert.deepEqual({ ...t[0] }, { currency: 'USD', balance: 2000, equity: 1990, floating: -10, margin: 60, free: 1930, accounts: 2, positions: 3, fromCent: 1 });
  assert.equal(t[1].balance, 500); assert.equal(t[1].fromCent, 0);
  assert.deepEqual(M.combineAccounts([]), []);
});
