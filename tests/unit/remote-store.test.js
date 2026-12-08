// Remote key store (src/main/remote-store.ts): the host secret key is only ever written encrypted, and never without the OS key store.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createRemoteStore, NO_SECURE_STORAGE } = require('../../gen/main/remote-store.js');
const P = require('../../gen/remote-proto.js');
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pt-remote-')), 'remote.json');
// fake safeStorage: "encrypts" by reversing and tagging; decrypt only understands that format
const fake = (available = true) => ({ available: () => available, encrypt: (s) => Buffer.from('ENC1:' + [...s].reverse().join('')), decrypt: (b) => { const t = b.toString(); if (!t.startsWith('ENC1:')) throw new Error('not ours'); return [...t.slice(5)].reverse().join(''); } });
test('secret key is not in plain text on disk, and survives a restart', () => {
  const file = tmp(), s = createRemoteStore({ file, crypto: fake() });
  assert.deepEqual(s.ready(), { ok: true });
  const sk = P.b64enc(s.hostKeys().secretKey), disk = fs.readFileSync(file, 'utf8');
  assert.ok(!disk.includes(sk) && !disk.includes(sk.split('').reverse().join('')), 'secret key (or its trivial reversal) must not be on disk');
  assert.ok(disk.includes(P.b64enc(s.hostKeys().publicKey)), 'public key is fine');
  assert.equal(fs.statSync(file).mode & 0o077, 0, 'file only for the owner');
  const s2 = createRemoteStore({ file, crypto: fake() }); assert.deepEqual(s2.ready(), { ok: true });
  assert.deepEqual(Array.from(s2.hostKeys().secretKey), Array.from(s.hostKeys().secretKey));
});
test('refuses (and writes nothing) when the OS key store is unavailable', () => {
  const file = tmp(), s = createRemoteStore({ file, crypto: fake(false) });
  assert.deepEqual(s.ready(), { ok: false, reason: NO_SECURE_STORAGE });
  assert.equal(fs.existsSync(file), false); assert.throws(() => s.hostKeys());
  // an existing file is not read without it either
  createRemoteStore({ file, crypto: fake() }).ready();
  const s2 = createRemoteStore({ file, crypto: fake(false) }); assert.equal(s2.ready().ok, false);
});
test('a key that cannot be decrypted is reported, not replaced (paired devices would be lost)', () => {
  const file = tmp(); createRemoteStore({ file, crypto: fake() }).ready();
  const before = fs.readFileSync(file, 'utf8');
  const broken = { ...fake(), decrypt: () => { throw new Error('keychain changed'); } };
  const r = createRemoteStore({ file, crypto: broken }).ready();
  assert.equal(r.ok, false); assert.match(r.reason, /remote\.json/); assert.equal(fs.readFileSync(file, 'utf8'), before);
  fs.writeFileSync(file, '{not json'); assert.equal(createRemoteStore({ file, crypto: fake() }).ready().ok, false);
});
test('devices: add, list without keys, revoke, persist, lastSeen written at most once a minute', () => {
  const file = tmp(), t = { v: 1_000_000 }, now = () => t.v, s = createRemoteStore({ file, crypto: fake(), now });
  s.ready(); const k = P.newKeyPair(), id = P.deviceId(k.publicKey);
  s.add(id, 'iPhone', k.publicKey);
  assert.deepEqual(s.devices(), [{ id, name: 'iPhone', createdAt: 1_000_000, lastSeen: 1_000_000 }]);
  assert.deepEqual(Array.from(s.devicePk(id)), Array.from(k.publicKey)); assert.equal(s.devicePk('0'.repeat(16)), null);
  assert.throws(() => s.add('1'.repeat(16), 'x', k.publicKey), /does not match/);
  t.v += 10_000; s.touch(id);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).devices[0].lastSeen, 1_000_000, 'not written yet');
  assert.equal(s.devices()[0].lastSeen, 1_010_000);
  t.v += 61_000; s.touch(id); assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).devices[0].lastSeen, 1_071_000);
  const s2 = createRemoteStore({ file, crypto: fake(), now }); s2.ready(); assert.equal(s2.devices().length, 1);
  assert.equal(s.revoke(id), true); assert.equal(s.revoke(id), false); assert.equal(s.devicePk(id), null);
  const s3 = createRemoteStore({ file, crypto: fake(), now }); s3.ready(); assert.deepEqual(s3.devices(), []);
});
test('settings.json never gets the remote keys: only {enabled, port, allowTrade}; phone orders only with exactly true; remote.json is not part of the exported backup', () => {
  const { applySavedSettings } = (() => { const { buildSync } = require('esbuild'); const m = { exports: {} }; new Function('module', 'exports', 'require', buildSync({ entryPoints: [path.join(__dirname, '../../src/main/settings-migrate.ts')], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(m, m.exports, require); return m.exports; })();
  const base = { api: { port: 8787 }, webhook: {}, telegram: {}, claude: {}, net: {}, mt5: { port: 7788 }, accounts: [], remote: { enabled: false, port: 8788 } };
  assert.deepEqual(applySavedSettings(base, null).settings.remote, { enabled: false, port: 8788, allowTrade: false });
  assert.deepEqual(applySavedSettings(base, { source: 'mt5', remote: { enabled: true, port: 9000, secretKey: 'x' } }).settings.remote, { enabled: true, port: 9000, allowTrade: false });
  assert.deepEqual(applySavedSettings(base, { source: 'mt5', remote: { enabled: 'yes', port: 80, allowTrade: true } }).settings.remote, { enabled: false, port: 8788, allowTrade: false });
  assert.deepEqual(applySavedSettings(base, { source: 'mt5', remote: { enabled: true, port: 8788, allowTrade: 'true' } }).settings.remote, { enabled: true, port: 8788, allowTrade: false });
  assert.deepEqual(applySavedSettings(base, { source: 'mt5', remote: { enabled: true, port: 8788, allowTrade: true } }).settings.remote, { enabled: true, port: 8788, allowTrade: true });
  assert.deepEqual(applySavedSettings(base, { source: 'mt5', remote: { enabled: false, port: 8788, allowTrade: true } }).settings.remote.allowTrade, false, 'link off → phone orders off');
  const ui = fs.readFileSync(path.join(__dirname, '../../src/ui/settings/Settings.svelte'), 'utf8');
  assert.ok(!/main:\s*\{[^}]*remote/.test(ui), 'the backup file (main: {...}) does not list remote');
});
