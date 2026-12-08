// MT5 bridge server against a fake EA speaking the PriceTrackerBridge protocol.
const test = require('node:test'), assert = require('node:assert'), net = require('node:net');
process.env.PT_LOG_DIR = require('node:os').tmpdir();
const mt5 = require('../../gen/main/mt5.js');

test('EA hello → watch, ticks become quotes, HIST → candles', async () => {
  const quotes = [], charts = []; const port = 17000 + Math.floor(Math.random() * 2000);
  mt5.start(port, { symbols: () => ['XAUUSD.m'], quote: (q) => quotes.push(q), chart: (c) => charts.push(c), status: () => {} });
  await new Promise((r) => setTimeout(r, 100));
  const cmds = [];
  const sock = net.connect(port, '127.0.0.1');
  await new Promise((r) => sock.on('connect', r));
  let buf = '';
  sock.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); cmds.push(line);
    const f = line.split('|');
    if (f[0] === 'HIST') { const [, id, sym, tf] = f; const t0 = 1.7e9; sock.write(JSON.stringify({ t: 'bars', id: +id, s: sym, tf, dg: 2, bars: [[t0, 1, 2, 0.5, 1.5], [t0 + 3600, 1.5, 2.5, 1, 2]] }) + '\n'); } } });
  sock.write(JSON.stringify({ t: 'hello', v: 1, broker: 'Test', server: 'T-1', offset: 0, symbols: ['XAUUSD.m'] }) + '\n');
  await new Promise((r) => setTimeout(r, 100));
  sock.write(JSON.stringify({ t: 'tick', s: 'XAUUSD.m', bid: 3500.1, ask: 3500.3, ms: Date.now(), dg: 2 }) + '\n');
  mt5.request({ symbol: 'XAUUSD.m', candleType: 3, limit: 2, to: new Date().toISOString(), inclusive: true, slot: 'main' });
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(cmds.some((c) => c.startsWith('WATCH|XAUUSD.m')), 'WATCH sent');
  assert.equal(quotes[0].symbol, 'XAUUSD.m'); assert.equal(quotes[0].bid, 3500.1);
  const h = charts.find((c) => c.type === 'chart' && c.data.history);
  assert.ok(h && h.data.history.candles.length === 2, 'history delivered');
  assert.ok(mt5.status().connected);
  sock.end(); mt5.stop();
});

test('finds MT5 Experts folders in macOS Wine bottles (MetaQuotes app, broker-branded, terminal data folders)', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pt-home-'));
  const mk = (...p) => fs.mkdirSync(path.join(home, ...p), { recursive: true });
  const AS = ['Library', 'Application Support'];
  mk(...AS, 'net.metaquotes.wine.metatrader5', 'drive_c', 'Program Files', 'MetaTrader 5', 'MQL5', 'Experts');
  mk(...AS, 'com.brex.mt5', 'drive_c', 'users', 'user', 'AppData', 'Roaming', 'MetaQuotes', 'Terminal', 'ABC123', 'MQL5', 'Experts');
  mk(...AS, 'Slack', 'Cache');                                           // unrelated app
  const dirs = mt5.findExpertDirs({ home, platform: 'darwin' });
  assert.equal(dirs.length, 2);
  assert.ok(dirs.some((d) => d.includes('MetaTrader 5')) && dirs.some((d) => d.includes('ABC123')));
  assert.deepEqual(mt5.findExpertDirs({ home: path.join(home, 'nope'), platform: 'darwin' }), []);
});

test('resolve maps watchlist names to broker MT5 names', () => {
  const { resolve } = require('../../gen/main/mt5.js');
  const L = ['XAUUSDbrex.', 'EURUSDbrex.', 'BTCUSD'];
  assert.equal(resolve('XAUUSD', L), 'XAUUSDbrex.');
  assert.equal(resolve('XAUUSDBREX.', L), 'XAUUSDbrex.');
  assert.equal(resolve('BTCUSD', L), 'BTCUSD');
  assert.equal(resolve('GBPJPY', L), 'GBPJPY');
});

test('planLaunch builds a Wine command for a macOS MT5 bottle', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mt5-'));
  const inst = path.join(root, 'bottle', 'drive_c', 'Program Files', 'MetaTrader 5'), exp = path.join(inst, 'MQL5', 'Experts');
  fs.mkdirSync(exp, { recursive: true }); fs.writeFileSync(path.join(inst, 'terminal64.exe'), ''); fs.writeFileSync(path.join(inst, 'MetaEditor64.exe'), '');
  const bin = path.join(root, 'MetaTrader 5.app', 'Contents', 'SharedSupport', 'wine', 'bin'); fs.mkdirSync(bin, { recursive: true }); fs.writeFileSync(path.join(bin, 'wine64'), '');
  const p = mt5.planLaunch({ expertsDir: exp, platform: 'darwin', appBundles: [path.join(root, 'MetaTrader 5.app')], symbol: 'XAUUSDbrex.' });
  assert.equal(p.launch.cmd, path.join(bin, 'wine64'));
  assert.equal(p.env.WINEPREFIX, path.join(root, 'bottle'));
  assert.deepEqual(p.launch.args, ['C:\\Program Files\\MetaTrader 5\\terminal64.exe', '/portable', '/config:C:\\Program Files\\MetaTrader 5\\config\\pricetracker-start.ini']);
  assert.match(p.compile.args[1], /^\/compile:C:\\Program Files\\MetaTrader 5\\MQL5\\Experts\\PriceTrackerBridge\.mq5$/);
  assert.match(p.ini, /Expert=PriceTrackerBridge\r\nSymbol=XAUUSDbrex\.\r\nPeriod=M5/);
  assert.equal(mt5.planLaunch({ expertsDir: exp, platform: 'darwin', appBundles: [] }).missing, 'wine');
});

test('planLaunch on Windows: portable install and AppData data folder', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mt5w-'));
  const port = path.join(root, 'MT5'), exp = path.join(port, 'MQL5', 'Experts'); fs.mkdirSync(exp, { recursive: true }); fs.writeFileSync(path.join(port, 'terminal64.exe'), '');
  const p = mt5.planLaunch({ expertsDir: exp, platform: 'win32' });
  assert.equal(p.launch.cmd, path.join(port, 'terminal64.exe'));
  assert.equal(p.launch.args[0], '/portable');
  const inst = path.join(root, 'Program Files', 'MetaTrader 5'); fs.mkdirSync(inst, { recursive: true }); fs.writeFileSync(path.join(inst, 'terminal64.exe'), '');
  const data = path.join(root, 'AppData', 'MetaQuotes', 'Terminal', 'ABC123'), exp2 = path.join(data, 'MQL5', 'Experts'); fs.mkdirSync(exp2, { recursive: true });
  fs.writeFileSync(path.join(data, 'origin.txt'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(inst, 'utf16le')]));
  const q = mt5.planLaunch({ expertsDir: exp2, platform: 'win32' });
  assert.equal(q.launch.cmd, path.join(inst, 'terminal64.exe'));
  assert.ok(!q.launch.args.includes('/portable'));
});

test('EA v2: positions push (POS|1) and deal history (DEALS) are read-only requests', async () => {
  const port = 19500 + Math.floor(Math.random() * 400), pushed = [];
  mt5.start(port, { symbols: () => [], quote: () => {}, chart: () => {}, status: () => {}, positions: (p) => pushed.push(p) });
  mt5.positions(true);                                   // asked before the EA connects
  await new Promise((r) => setTimeout(r, 100));
  const sock = net.connect(port, '127.0.0.1'); await new Promise((r) => sock.on('connect', r));
  const cmds = []; let buf = '';
  sock.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); cmds.push(line); const f = line.split('|');
    if (f[0] === 'POS') sock.write(JSON.stringify({ t: 'pos', acct: { currency: 'USD', balance: 1000, equity: 990.5, demo: true }, positions: [{ ticket: 1, s: 'XAUUSDbrex.', side: 'buy', vol: 0.01, open: 3581.39, sl: 3570, tp: 0, price: 3570.55, profit: -10.84, swap: 0, time: 1.79e9 }], orders: [] }) + '\n');
    if (f[0] === 'DEALS') sock.write(JSON.stringify({ t: 'deals', id: +f[1], deals: [{ ticket: 9, pos: 1, s: 'XAUUSDbrex.', side: 'buy', entry: 'in', vol: 0.01, price: 3581.39, profit: 0, commission: 0, swap: 0, time: 1.79e9 }] }) + '\n'); } });
  sock.write(JSON.stringify({ t: 'hello', v: 2, caps: ['pos', 'deals'], broker: 'Brex', server: 'B-1', offset: 7200, symbols: ['XAUUSDbrex.'] }) + '\n');
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(cmds.includes('POS|1'), 'subscribed on hello');
  assert.equal(pushed.at(-1).positions[0].profit, -10.84);
  assert.equal(mt5.getPositions().acct.equity, 990.5);
  const d = await mt5.deals(1.78e9, 0);
  assert.equal(d[0].entry, 'in');
  assert.ok(cmds.every((c) => /^(WATCH|POS|DEALS|SUB|HIST|PING)\b/.test(c)), 'only read commands sent: ' + cmds.join(','));
  sock.destroy(); await new Promise((r) => setTimeout(r, 50));
  assert.equal(mt5.getPositions(), null, 'cleared on disconnect');
  mt5.stop();
});
test('resolveWith: Market Watch first, then the broker catalog', () => {
  assert.equal(mt5.resolveWith('XAUUSD', ['XAUUSDbrex.'], ['XAUUSD', 'XAUUSDbrex.']), 'XAUUSDbrex.');
  assert.equal(mt5.resolveWith('USOIL', ['XAUUSDbrex.'], ['USOILbrex.']), 'USOILbrex.');
  assert.equal(mt5.resolveWith('NOPE', ['XAUUSDbrex.'], ['USOILbrex.']), 'NOPE');
  assert.equal(mt5.resolveWith('USOIL', ['XAUUSDbrex.'], []), 'USOIL');
});
async function symsEA(port, caps, onCmd) {
  const sock = net.connect(port, '127.0.0.1'); await new Promise((r) => sock.on('connect', r));
  const cmds = []; let buf = '';
  sock.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); cmds.push(line); onCmd(line.split('|'), sock); } });
  sock.write(JSON.stringify({ t: 'hello', v: 3, build: 109, caps, broker: 'Brex', server: 'B-1', offset: 0, symbols: ['XAUUSDbrex.'] }) + '\n');
  return { sock, cmds };
}
test('EA 1.09: SYMS catalog (chunked) resolves symbols outside Market Watch and re-requests charts', async () => {
  const port = 20000 + Math.floor(Math.random() * 400), b = mt5.createBridge('t'), charts = [];
  b.start(port, { symbols: () => ['XAUUSD', 'USOIL'], quote: () => {}, chart: (c) => charts.push(c), status: () => {} });
  await new Promise((r) => setTimeout(r, 100));
  let symsId = null;
  const { sock, cmds } = await symsEA(port, ['pos', 'deals', 'syms'], (f, s) => {
    if (f[0] === 'SYMS') symsId = f[1];
    if (f[0] === 'HIST') s.write(JSON.stringify({ t: 'bars', id: +f[1], s: f[2], tf: f[3], dg: 2, bars: [[1.7e9, 1, 2, 0.5, 1.5]] }) + '\n');
  });
  await new Promise((r) => setTimeout(r, 100));
  assert.ok(symsId, 'SYMS sent: ' + cmds.join(','));
  b.request({ symbol: 'USOIL', candleType: 3, limit: 1, to: new Date().toISOString(), inclusive: true, slot: 'w1' });   // before the catalog
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(cmds.some((c) => c.startsWith('HIST|') && c.includes('|USOIL|')), 'first request uses the plain name');
  sock.write(JSON.stringify({ t: 'syms', id: +symsId, n: 2, done: 0, list: [['XAUUSDbrex.', 'Gold vs US Dollar', 'Metals\\XAUUSDbrex.']] }) + '\n');
  sock.write(JSON.stringify({ t: 'syms', id: +symsId, n: 2, done: 1, list: [['USOILbrex.', 'Crude Oil WTI', 'Energies\\USOILbrex.']] }) + '\n');
  await new Promise((r) => setTimeout(r, 150));
  const watches = cmds.filter((c) => c.startsWith('WATCH|'));
  assert.ok(watches.at(-1).includes('USOILbrex.'), 'last WATCH: ' + watches.at(-1));
  const cat = b.symbols();
  assert.equal(cat.from, 'broker'); assert.equal(cat.list.length, 2);
  assert.equal(cat.list.find((e) => e.s === 'USOILbrex.').d, 'Crude Oil WTI');
  assert.equal(b.status().catalog, 2);
  assert.ok(cmds.some((c) => c.startsWith('HIST|') && c.includes('|USOILbrex.|')), 'chart re-requested with the broker name: ' + cmds.join(','));
  assert.ok(cmds.every((c) => /^(WATCH|POS|DEALS|SUB|HIST|PING|SYMS)\b/.test(c)), 'only read commands sent: ' + cmds.join(','));
  sock.destroy(); b.stop();
});
test('old EA (no syms cap): no SYMS, catalog falls back to Market Watch', async () => {
  const port = 20400 + Math.floor(Math.random() * 400), b = mt5.createBridge('t');
  b.start(port, { symbols: () => ['XAUUSD'], quote: () => {}, chart: () => {}, status: () => {} });
  await new Promise((r) => setTimeout(r, 100));
  const { sock, cmds } = await symsEA(port, ['pos', 'deals'], () => {});
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(!cmds.some((c) => c.startsWith('SYMS')), cmds.join(','));
  assert.deepEqual(b.symbols(), { from: 'marketwatch', list: [{ s: 'XAUUSDbrex.' }] });
  assert.equal(b.status().catalog, 0);
  sock.destroy(); b.stop();
});

test('a watchlist name with a broker suffix (XAUUSD → XAUUSDbrex.): the broker name quote is marked watched', async () => {
  const quotes = []; const port = 19100 + Math.floor(Math.random() * 500);
  const b = mt5.createBridge('wq');
  b.start(port, { symbols: () => ['XAUUSD'], quote: (q) => quotes.push(q), chart: () => {}, status: () => {} });
  await new Promise((r) => setTimeout(r, 100));
  const cmds = []; const sock = net.connect(port, '127.0.0.1');
  await new Promise((r) => sock.on('connect', r));
  sock.on('data', (d) => String(d).split('\n').filter(Boolean).forEach((l) => cmds.push(l)));
  sock.write(JSON.stringify({ t: 'hello', v: 3, broker: 'Brex', server: 'B-1', offset: 0, symbols: ['XAUUSDbrex.'] }) + '\n');
  await new Promise((r) => setTimeout(r, 100));
  sock.write(JSON.stringify({ t: 'tick', s: 'XAUUSDbrex.', bid: 3788.01, ask: 3788.37, ms: Date.now(), dg: 2 }) + '\n');
  await new Promise((r) => setTimeout(r, 150));
  assert.ok(cmds.includes('WATCH|XAUUSDbrex.'), 'WATCH uses the broker name');
  const broker = quotes.find((q) => q.symbol === 'XAUUSDbrex.'), wl = quotes.find((q) => q.symbol === 'XAUUSD');
  assert.ok(broker && broker.watched === true, 'broker name marked watched');
  assert.ok(wl && !wl.watched, 'watchlist name not marked');
  // a late "unknown" for the raw name from a WATCH sent before this hello is stale; one for a current name counts
  sock.write(JSON.stringify({ t: 'unknown', s: 'XAUUSD' }) + '\n');
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(b.status().unknown, [], 'stale unknown ignored');
  sock.write(JSON.stringify({ t: 'unknown', s: 'XAUUSDbrex.' }) + '\n');
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(b.status().unknown, ['XAUUSDbrex.'], 'current unknown kept');
  sock.end(); b.stop();
});
