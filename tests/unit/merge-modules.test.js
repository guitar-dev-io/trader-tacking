// The release merges three branches that each added modules to scripts/build-core.mjs (NODE_ONLY): none may be lost.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), path = require('node:path');
const root = path.join(__dirname, '..', '..');
const src = fs.readFileSync(path.join(root, 'scripts', 'build-core.mjs'), 'utf8');
test('build-core: NODE_ONLY keeps the modules of v3-fixes, multi-symbol and trading', () => {
  const list = /NODE_ONLY = \[([^\]]*)\]/.exec(src)[1].match(/'([^']+)'/g).map((x) => x.slice(1, -1));
  for (const n of ['candles', 'drawing-ops', 'symbol-catalog', 'mt5-trade']) {
    assert.ok(list.includes(n), n + ' missing from NODE_ONLY');
    assert.ok(fs.existsSync(path.join(root, 'src', 'core', n + '.ts')), 'src/core/' + n + '.ts');
    assert.ok(fs.existsSync(path.join(root, 'gen', n + '.js')), 'gen/' + n + '.js (npm test builds it)');
  }
  assert.equal(new Set(list).size, list.length, 'duplicate entry');
});
test('title bar markup: the v3-fixes buttons are still there (journal, dashboard, shrinking #sym-title)', () => {
  // #sym-title shrinks (min-width 0 + overflow hidden): Tailwind classes from src/ui/chrome/shell.ts
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'), shell = fs.readFileSync(path.join(root, 'src/ui/chrome/shell.ts'), 'utf8');
  const sym = /'sym-title': '([^']*)'/.exec(shell);
  assert.ok(/id="sym-title"/.test(html) && sym && /\bmin-w-0\b/.test(sym[1]) && /\boverflow-hidden\b/.test(sym[1]));
  const j = fs.readFileSync(path.join(root, 'src/pages/journal/index.ts'), 'utf8'), d = fs.readFileSync(path.join(root, 'src/pages/dashboard/index.ts'), 'utf8');
  assert.ok(/id = 'journal-btn'/.test(j) && j.includes('ผลการเทรด') && /id = 'dash-btn'/.test(d) && d.includes('แดชบอร์ด'));
  assert.ok(/addChart/.test(d) && /feeds/.test(d));
});
