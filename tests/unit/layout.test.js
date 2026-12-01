// Screen layout (src/core/layout.ts): stored layout normalisation, panel width bounds, the fit-to-screen range
// and the Alt/Option+R shortcut.
const { test } = require('node:test');
const assert = require('node:assert');
const L = require('../../gen/layout.js');
test('normLayout: garbage → defaults, partial → filled in, valid → kept', () => {
  for (const v of [null, undefined, 42, 'auto', [], { panel: 'huge', focus: 'yes' }]) assert.deepEqual(L.normLayout(v), { panel: 'default', focus: false }, JSON.stringify(v));
  assert.deepEqual(L.normLayout({ panel: 'auto' }), { panel: 'auto', focus: false });
  assert.deepEqual(L.normLayout({ focus: true }), { panel: 'default', focus: true });
  assert.deepEqual(L.normLayout({ panel: 'wide', focus: true, extra: 1 }), { panel: 'wide', focus: true });
  assert.deepEqual(L.DEFAULT_LAYOUT, { panel: 'default', focus: false });
});
test('clampSideW: bounds 260–640, not a number → 330', () => {
  assert.equal(L.clampSideW(100), 260); assert.equal(L.clampSideW(260), 260);
  assert.equal(L.clampSideW(400), 400); assert.equal(L.clampSideW(640), 640); assert.equal(L.clampSideW(2000), 640);
  assert.equal(L.clampSideW('450'), 450);
  for (const v of [NaN, Infinity, undefined, null, 'abc', '', {}]) assert.equal(L.clampSideW(v), 330, String(v));
  assert.equal(L.WIDE_W, 520); assert.equal(L.DEFAULT_SIDE_W, 330); assert.equal(L.MIN_SIDE_W, 260); assert.equal(L.MAX_SIDE_W, 640);
});
test('fitRange: about 8 px per bar, at least 20 bars, 5 bars of right margin, last bar always in view', () => {
  // many bars, wide window: 1000 px / 8 = 125 slots - 5 margin = 120 bars
  assert.deepEqual(L.fitRange(1500, 1000), { from: 1380, to: 1504 });
  // narrow window: still at least 20 bars
  assert.deepEqual(L.fitRange(1500, 100), { from: 1480, to: 1504 });
  // fewer bars than fit: all of them
  assert.deepEqual(L.fitRange(12, 1000), { from: 0, to: 16 });
  assert.deepEqual(L.fitRange(50, 1000), { from: 0, to: 54 });
  // options
  assert.deepEqual(L.fitRange(1000, 1000, { spacing: 10, minBars: 5, right: 0 }), { from: 900, to: 999 });
  // nothing to fit
  assert.equal(L.fitRange(0, 1000), null); assert.equal(L.fitRange(100, 0), null); assert.equal(L.fitRange(100, -5), null);
  for (const [n, w] of [[1, 50], [20, 300], [300, 2560], [5000, 390], [7, 7]]) {
    const r = L.fitRange(n, w);
    assert.ok(r.to >= n - 1 && r.from <= n - 1 && r.from >= 0, `${n} bars at ${w}px: ${JSON.stringify(r)}`);
  }
});
test('isFitKey: Alt/Option+R by physical key or character, never with ⌘/Ctrl or without Alt', () => {
  assert.equal(L.isFitKey({ altKey: true, code: 'KeyR', key: '®' }), true);   // macOS Option+R
  assert.equal(L.isFitKey({ altKey: true, code: 'KeyR', key: 'r' }), true);   // Windows Alt+R
  assert.equal(L.isFitKey({ altKey: true, key: 'R' }), true);
  assert.equal(L.isFitKey({ altKey: true, ctrlKey: true, code: 'KeyR', key: 'r' }), false);
  assert.equal(L.isFitKey({ altKey: true, metaKey: true, code: 'KeyR', key: 'r' }), false);
  assert.equal(L.isFitKey({ altKey: false, code: 'KeyR', key: 'r' }), false);
  assert.equal(L.isFitKey({ altKey: true, code: 'KeyT', key: '†' }), false);
});
