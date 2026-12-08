const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const U = require('../../gen/main/app-update.js');
const ASSETS = ['Price-Tracker-mac-arm64.zip', 'Price-Tracker-mac-x64.zip', 'Price-Tracker-Setup-3.3.0.exe', 'Price-Tracker-portable-3.3.0.exe', 'Price-Tracker-3.3.0-win-x64.zip', 'price-tracker.apk']
  .map((name) => ({ name, browser_download_url: 'https://x/' + name }));

test('versions compare numerically', () => {
  assert.ok(U.cmpVersion('v3.10.0', '3.9.9') > 0);
  assert.equal(U.cmpVersion('v3.2.1', '3.2.1'), 0);
  assert.ok(U.cmpVersion('3.2.0', 'v3.2.1') < 0);
});
test('the right file for this computer; portable Windows gets none', () => {
  assert.equal(U.pickAsset(ASSETS, 'darwin', 'arm64').name, 'Price-Tracker-mac-arm64.zip');
  assert.equal(U.pickAsset(ASSETS, 'darwin', 'x64').name, 'Price-Tracker-mac-x64.zip');
  assert.equal(U.pickAsset(ASSETS, 'win32', 'x64').name, 'Price-Tracker-Setup-3.3.0.exe');
  assert.equal(U.pickAsset(ASSETS, 'win32', 'x64', true), null);
  assert.equal(U.pickAsset(ASSETS, 'linux', 'x64'), null);
});
test('mac: bundle of the running exe, and a swap script that keeps the old app until the new one is in place', () => {
  assert.equal(U.bundleOf('/Applications/Price Tracker.app/Contents/MacOS/Price Tracker'), '/Applications/Price Tracker.app');
  assert.equal(U.bundleOf('/usr/bin/node'), null);
  const s = U.macSwapScript({ pid: 42, oldApp: "/A/It's.app", newApp: '/tmp/n/Price Tracker.app' });
  assert.match(s, /kill -0 42/);
  assert.match(s, /mv '\/A\/It'\\''s.app' '\/A\/It'\\''s.old.app' \|\| exit 1/);
  assert.match(s, /open '\/A\/It'\\''s.app'/);
});
function deps(files, extra = {}) {
  const calls = { spawned: [] };
  return { calls, d: {
    fetchJson: async () => ({ tag_name: 'v9.0.0', html_url: 'https://rel', assets: Object.keys(files).map((name) => ({ name, browser_download_url: 'u/' + name, size: files[name].length, ...(extra[name] || {}) })) }),
    download: async (url, file, pr) => { fs.writeFileSync(file, files[path.basename(url)]); pr(1, 1); },
    run: async () => 0, spawnDetached: (cmd, args) => calls.spawned.push([cmd, ...args]), log: () => {},
  } };
}
test('install: up to date → nothing; size or sha256 mismatch → refused; windows → silent installer', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'));
  const ctx = { version: '9.0.0', platform: 'win32', arch: 'x64', exe: 'C:\\x.exe', pid: 1, dir, portable: false };
  const body = Buffer.from('installer');
  let r = await U.install(ctx, deps({ 'Price-Tracker-Setup-9.0.0.exe': body }).d, () => {});
  assert.equal(r.ok, false); assert.match(r.msg, /ล่าสุดแล้ว/);
  ctx.version = '3.2.1';
  const bad = deps({ 'Price-Tracker-Setup-9.0.0.exe': body }, { 'Price-Tracker-Setup-9.0.0.exe': { digest: 'sha256:' + '0'.repeat(64) } });
  await assert.rejects(U.install(ctx, bad.d, () => {}), /sha256/);
  const good = deps({ 'Price-Tracker-Setup-9.0.0.exe': body }, { 'Price-Tracker-Setup-9.0.0.exe': { digest: 'sha256:' + crypto.createHash('sha256').update(body).digest('hex') } });
  r = await U.install(ctx, good.d, () => {});
  assert.equal(r.ok, true);
  assert.deepEqual(good.calls.spawned[0].slice(1), ['/S', '--updated', '--force-run']);
  r = await U.install({ ...ctx, portable: true }, deps({ 'Price-Tracker-Setup-9.0.0.exe': body }).d, () => {});
  assert.equal(r.ok, false); assert.equal(r.url, 'https://rel');
});
