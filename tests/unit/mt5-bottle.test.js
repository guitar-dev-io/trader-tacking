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
  const r = await B.runSetup({ userData: ud, arch: 'arm64', deps, builds: [build] });
  assert.equal(r.ok, true, JSON.stringify(r.steps));
  assert.equal(r.installDir, p.installDir);
  assert.ok(r.wine.endsWith(path.join('wine', 'bin', 'wine')));
  assert.deepEqual(calls.find((c) => c[0] === 'start'), ['start', 'C:\\mt5setup.exe', '/auto']);
  assert.ok(calls.some((c) => c[0] === 'wineserver' && c[1] === '-k'), 'closes the MT5 the installer opened');
  // second run: everything there → no downloads
  calls.length = 0;
  const r2 = await B.runSetup({ userData: ud, arch: 'arm64', wine: r.wine, deps, builds: [build] });
  assert.equal(r2.ok, true); assert.equal(calls.filter((c) => c[0] === 'dl').length, 0);
});
test('runSetup refuses a wine archive whose sha256 does not match', async () => {
  const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'ud-'));
  const deps = { download: async (_u, f) => fs.writeFileSync(f, 'tampered'), run: async () => ({ code: 0 }), start: () => {}, progress: () => {}, sleep: async () => {} };
  const r = await B.runSetup({ userData: ud, arch: 'x64', deps, builds: [{ id: 'w', arch: 'x64', url: 'https://e/w.tar.xz', sha256: '0'.repeat(64) }] });
  assert.equal(r.ok, false); assert.match(r.steps.at(-1).t, /sha256/);
});
