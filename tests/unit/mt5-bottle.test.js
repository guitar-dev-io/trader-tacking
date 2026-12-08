const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const B = require('../../gen/main/mt5-bottle.js');

test('bottle paths live under <userData>/mt5; Windows paths only inside drive_c', () => {
  const p = B.bottlePaths('/U/Price Tracker');
  assert.equal(p.prefix, path.join('/U/Price Tracker', 'mt5', 'bottle'));
  assert.equal(p.terminal, path.join(p.prefix, 'drive_c', 'Program Files', 'MetaTrader 5', 'terminal64.exe'));
  assert.equal(B.winPath(p, p.terminal), 'C:\\Program Files\\MetaTrader 5\\terminal64.exe');
  assert.equal(B.winPath(p, '/tmp/x.exe'), null);
});
test('remaining steps and build choice', () => {
  assert.deepEqual(B.remaining({ wine: false, prefix: false, mt5: false }), ['wine', 'prefix', 'mt5']);
  assert.deepEqual(B.remaining({ wine: true, prefix: true, mt5: true }), []);
  const x64 = { id: 'x', arch: 'x64', url: 'u', sha256: 's' }, arm = { id: 'a', arch: 'arm64', url: 'u', sha256: 's' };
  assert.equal(B.pickBuild('arm64', [x64, arm]).id, 'a');
  assert.equal(B.pickBuild('x64', [x64, arm]).id, 'x');
  assert.equal(B.pickBuild('arm64', [x64]).id, 'x', 'x64 build through Rosetta when no arm64 build is listed');
  assert.ok(B.WINE_BUILDS.every((b) => /^https:\/\//.test(b.url) && /^[0-9a-f]{64}$/.test(b.sha256)));
});
test('wineIn finds wine inside an unpacked "Wine Devel.app", never a system wine', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-'));
  assert.equal(B.wineIn(d), null);
  const bin = path.join(d, 'Wine Devel.app', 'Contents', 'Resources', 'wine', 'bin'); fs.mkdirSync(bin, { recursive: true }); fs.writeFileSync(path.join(bin, 'wine'), '');
  assert.equal(B.wineIn(d), path.join(bin, 'wine'));
});
test('runSetup: downloads + verifies wine, makes the bottle, installs MT5, then closes our bottle', async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'ud-')), p = B.bottlePaths(ud);
  const body = Buffer.from('fake wine archive'), sum = crypto.createHash('sha256').update(body).digest('hex');
  const build = { id: 'w1', arch: 'x64', url: 'https://example.com/w.tar.xz', sha256: sum };
  const calls = [];
  const deps = {
    download: async (url, file) => { calls.push(['dl', url]); fs.writeFileSync(file, url === build.url ? body : 'exe'); },
    run: async (cmd, args, env) => {
      calls.push([path.basename(cmd), ...args]);
      if (cmd === '/usr/bin/tar') { const bin = path.join(args[3], 'Wine Devel.app', 'Contents', 'Resources', 'wine', 'bin'); fs.mkdirSync(bin, { recursive: true }); fs.writeFileSync(path.join(bin, 'wine'), ''); fs.writeFileSync(path.join(bin, 'wineserver'), ''); }
      if (args[0] === 'wineboot') { assert.equal(env.WINEPREFIX, p.prefix); fs.mkdirSync(p.driveC, { recursive: true }); fs.writeFileSync(path.join(p.prefix, 'system.reg'), ''); }
      return { code: 0 };
    },
    start: (cmd, args) => { calls.push(['start', ...args]); fs.mkdirSync(p.installDir, { recursive: true }); fs.writeFileSync(p.terminal, ''); },
    progress: () => {}, sleep: async () => {},
  };
  const pyBody = 'py', pySum = crypto.createHash('sha256').update(pyBody).digest('hex');
  const py = { embed: { url: 'https://e/python-embed.zip', sha256: pySum }, wheels: [{ url: 'https://e/metatrader5-x.whl', sha256: pySum }] };
  const dl = deps.download, run = deps.run;
  deps.download = async (url, file, pr) => (url.startsWith('https://e/') ? (calls.push(['dl', url]), fs.writeFileSync(file, pyBody)) : dl(url, file, pr));
  deps.run = async (cmd, args, env) => {
    if (cmd === '/usr/bin/unzip') {
      const dest = args[args.indexOf('-d') + 1];
      if (/python-embed/.test(args[2])) { fs.writeFileSync(path.join(dest, 'python.exe'), ''); fs.writeFileSync(path.join(dest, 'python311._pth'), 'python311.zip\r\n.\r\n#import site\r\n'); }
      else { fs.mkdirSync(path.join(dest, 'MetaTrader5'), { recursive: true }); fs.writeFileSync(path.join(dest, 'MetaTrader5', '__init__.py'), ''); }
      calls.push(['unzip', path.basename(args[2])]); return { code: 0 };
    }
    return run(cmd, args, env);
  };
  const r = await B.runSetup({ userData: ud, arch: 'arm64', deps, builds: [build], py });
  assert.equal(r.ok, true, JSON.stringify(r.steps));
  assert.equal(r.installDir, p.installDir);
  assert.ok(r.wine.endsWith(path.join('wine', 'bin', 'wine')));
  assert.deepEqual(calls.find((c) => c[0] === 'start'), ['start', 'C:\\mt5setup.exe', '/auto']);
  assert.ok(calls.some((c) => c[0] === 'wineserver' && c[1] === '-k'), 'closes the MT5 the installer opened');
  // second run: everything there → no downloads
  calls.length = 0;
  assert.ok(B.pyReady(p), 'python + MetaTrader5 package in the bottle');
  assert.match(fs.readFileSync(path.join(p.pyDir, 'python311._pth'), 'utf8'), /Lib\\site-packages\r\nimport site/);
  const r2 = await B.runSetup({ userData: ud, arch: 'arm64', wine: r.wine, deps, builds: [build], py });
  assert.equal(r2.ok, true); assert.equal(calls.filter((c) => c[0] === 'dl').length, 0);
});
test('runSetup refuses a wine archive whose sha256 does not match', async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'ud-'));
  const deps = { download: async (_u, f) => fs.writeFileSync(f, 'tampered'), run: async () => ({ code: 0 }), start: () => {}, progress: () => {}, sleep: async () => {} };
  const r = await B.runSetup({ userData: ud, arch: 'x64', deps, builds: [{ id: 'w', arch: 'x64', url: 'https://e/w.tar.xz', sha256: '0'.repeat(64) }] });
  assert.equal(r.ok, false); assert.match(r.steps.at(-1).t, /sha256/);
});

test('python bridge: ._pth gets site-packages + import site; bridge command uses Windows paths inside the bottle', () => {
  assert.equal(B.pthWithSite('python311.zip\r\n.\r\n\r\n# Uncomment to run site.main() automatically\r\n#import site\r\n'),
    'python311.zip\r\n.\r\n# Uncomment to run site.main() automatically\r\nLib\\site-packages\r\nimport site\r\n');
  assert.equal(B.pthWithSite(B.pthWithSite('a\r\n#import site')), 'a\r\nLib\\site-packages\r\nimport site\r\n', 'idempotent');
  const p = B.bottlePaths('/U');
  assert.deepEqual(B.bridgeArgs(p, { port: 7789, hide: true }), ['C:\\PriceTracker\\python\\python.exe', 'C:\\PriceTracker\\python\\pt_bridge.py', '--port', '7789',
    '--terminal', 'C:\\Program Files\\MetaTrader 5\\terminal64.exe', '--portable', '--hide', '--log', 'C:\\Program Files\\MetaTrader 5\\logs\\pt_bridge.log']);
  assert.ok(B.PY_WHEELS.every((w) => /^[0-9a-f]{64}$/.test(w.sha256)) && /^[0-9a-f]{32}$/.test(B.PY_EMBED.md5));
});

test('python bridge login: fields are escaped for the |-separated LOGIN line; the reply parses', () => {
  const { encField } = require('../../gen/main/mt5.js');
  const P = require('../../gen/mt5-protocol.js');
  assert.equal(encField('pa|ss%1'), 'pa%7Css%251');
  assert.equal(decodeURIComponent(encField('a|b%c')), 'a|b%c', 'the bridge url-decodes it back');
  assert.deepEqual(P.parseEAMessage('{"t":"login","id":3,"ok":false,"code":-6,"msg":"Terminal: Authorization failed"}'), { t: 'login', id: 3, ok: false, code: -6, msg: 'Terminal: Authorization failed' });
  assert.ok(P.isReadOnlyCommand('LOGIN|1|2|s|p') && P.isReadOnlyCommand('SHOW|1') && !P.isReadOnlyCommand('TRADE|1'));
});

test('a second account runs its own terminal copy: bridge args point at that folder', () => {
  const p = B.bottlePaths('/U');
  const dir = path.join(p.driveC, 'MT5-Accounts', 'a2');
  const a = B.bridgeArgs(p, { port: 7790, hide: false, dir });
  assert.equal(a[a.indexOf('--terminal') + 1], 'C:\\MT5-Accounts\\a2\\terminal64.exe');
  assert.equal(a[a.indexOf('--log') + 1], 'C:\\MT5-Accounts\\a2\\logs\\pt_bridge.log');
  assert.ok(!a.includes('--hide'));
});
test('Algo Trading on in common.ini: only [Experts] Enabled changes', () => {
  assert.equal(B.withAlgoTrading(''), '[Experts]\r\nEnabled=1\r\n');
  assert.equal(B.withAlgoTrading('[Common]\r\nLogin=1\r\n'), '[Common]\r\nLogin=1\r\n\r\n[Experts]\r\nEnabled=1\r\n');
  assert.equal(B.withAlgoTrading('[Experts]\r\nAllowDllImport=0\r\nEnabled=0\r\n[Charts]\r\nX=1'), '[Experts]\r\nAllowDllImport=0\r\nEnabled=1\r\n[Charts]\r\nX=1');
  assert.equal(B.withAlgoTrading('[experts]\r\nAccount=0\r\n[Charts]\r\nEnabled=0'), '[experts]\r\nEnabled=1\r\nAccount=0\r\n[Charts]\r\nEnabled=0');
  const done = '[Experts]\r\nEnabled=1\r\n'; assert.equal(B.withAlgoTrading(done), done);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'algo-'));
  assert.equal(B.setAlgoTrading(dir), true);
  const b = fs.readFileSync(path.join(dir, 'Config', 'common.ini'));
  assert.deepEqual([b[0], b[1]], [0xff, 0xfe]);
  assert.match(b.subarray(2).toString('utf16le'), /Enabled=1/);
  assert.equal(B.setAlgoTrading(dir), false);
});
