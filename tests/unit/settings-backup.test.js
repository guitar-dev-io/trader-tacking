// settings.json backup before a migration rewrites it (src/main/settings-backup.ts)
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { buildSync } = require('esbuild');
const bundle = (rel) => { const m = { exports: {} }; new Function('module', 'exports', 'require', buildSync({ entryPoints: [path.join(__dirname, '../..', rel)], bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(m, m.exports, require); return m.exports; };
const { backupBeforeMigrate } = bundle('src/main/settings-backup.ts');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pt-bak-'));

test('backup is created once with identical content', () => {
  const d = tmp(), f = path.join(d, 'settings.json'), orig = '{"source":"vcg","mt5":{"port":7788}}';
  fs.writeFileSync(f, orig);
  assert.strictEqual(backupBeforeMigrate(f), true);
  assert.strictEqual(fs.readFileSync(f + '.v2.16.bak', 'utf8'), orig);
});
test('an existing backup is never overwritten by a later migration', () => {
  const d = tmp(), f = path.join(d, 'settings.json'), orig = '{"v":"2.16.3"}';
  fs.writeFileSync(f, orig); backupBeforeMigrate(f);
  fs.writeFileSync(f, '{"v":"migrated"}');
  assert.strictEqual(backupBeforeMigrate(f), false);
  assert.strictEqual(fs.readFileSync(f + '.v2.16.bak', 'utf8'), orig);
});
test('no file (first run) means no backup', () => {
  const d = tmp(), f = path.join(d, 'settings.json');
  assert.strictEqual(backupBeforeMigrate(f), false);
  assert.deepStrictEqual(fs.readdirSync(d), []);
});
test('main.ts only calls it when a migration changed the file', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../src/main/main.ts'), 'utf8');
  assert.match(src, /if \(r\.changed && s\) \{\s*try \{ if \(backupBeforeMigrate\(settingsFile\(\)\)\)/);
});
