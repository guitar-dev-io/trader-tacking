// src/core/offline-sync.ts — offline mode + periodic sync decisions (pure).
const { test } = require('node:test');
const assert = require('node:assert');
const OS = require('../../gen/offline-sync.js');
const MIN = 60000;
test('normalizeSyncPrefs: defaults and junk', () => {
  assert.deepStrictEqual(OS.normalizeSyncPrefs(undefined), { on: true, everyMin: 15, prefetch: true });
  assert.deepStrictEqual(OS.normalizeSyncPrefs({ everyMin: 7, on: 'x', prefetch: 1 }), { on: true, everyMin: 15, prefetch: true });
  assert.deepStrictEqual(OS.normalizeSyncPrefs({ everyMin: 0, on: false, prefetch: false }), { on: false, everyMin: 0, prefetch: false });
  assert.strictEqual(OS.normalizeSyncPrefs({ everyMin: 60 }).everyMin, 60);
});
test('connectivity matrix', () => {
  const c = (navOnline, sourceConnected, netLevel) => OS.connectivity({ navOnline, sourceConnected, netLevel });
  assert.strictEqual(c(false, true, 'ok'), 'offline');
  assert.strictEqual(c(true, true, 'offline'), 'offline');
  assert.strictEqual(c(true, false, 'ok'), 'limited');
  assert.strictEqual(c(true, true, 'down'), 'limited');
  assert.strictEqual(c(true, true, 'stale'), 'limited');
  assert.strictEqual(c(true, true, 'ok'), 'online');
  assert.strictEqual(c(true, true, undefined), 'online');
  assert.strictEqual(c(true, true, 'slow'), 'online');
});
test('isDue', () => {
  assert.strictEqual(OS.isDue(0, 1e9, 0), false);
  assert.strictEqual(OS.isDue(5, 1e9, 0), false);
  assert.strictEqual(OS.isDue(0, 1e9, 15), true);
  assert.strictEqual(OS.isDue(1000, 1000 + 15 * MIN - 1, 15), false);
  assert.strictEqual(OS.isDue(1000, 1000 + 15 * MIN, 15), true);
});
test('ageLabel boundaries', () => {
  assert.strictEqual(OS.ageLabel(59000), 'เมื่อสักครู่');
  assert.strictEqual(OS.ageLabel(60000), '1 นาทีที่แล้ว');
  assert.strictEqual(OS.ageLabel(59 * MIN), '59 นาทีที่แล้ว');
  assert.strictEqual(OS.ageLabel(60 * MIN), '1 ชม.ที่แล้ว');
  assert.strictEqual(OS.ageLabel(36 * 60 * MIN), '1 วันที่แล้ว');
  assert.strictEqual(OS.ageLabel(-5), 'เมื่อสักครู่');
});
test('isStale', () => {
  assert.strictEqual(OS.isStale(0, 120000, 60), false);
  assert.strictEqual(OS.isStale(0, 120001, 60), true);
});
test('pickPrefetch', () => {
  const now = 100 * MIN;
  const base = { current: 'A', now, everyMin: 15 };
  assert.deepStrictEqual(OS.pickPrefetch({ ...base, symbols: [], savedAt: {} }), []);
  assert.deepStrictEqual(OS.pickPrefetch({ ...base, symbols: ['A', 'B'], savedAt: {} }), ['B']);
  assert.deepStrictEqual(OS.pickPrefetch({ ...base, symbols: ['B', 'C'], savedAt: { B: now - MIN } }), ['C']);
  assert.deepStrictEqual(OS.pickPrefetch({ ...base, symbols: ['B', 'C', 'D'], savedAt: { B: now - 40 * MIN, C: now - 90 * MIN } }), ['D', 'C', 'B']);
  assert.deepStrictEqual(OS.pickPrefetch({ ...base, symbols: ['B', 'C', 'D', 'E'], savedAt: {}, max: 2 }).length, 2);
  assert.deepStrictEqual(OS.pickPrefetch({ ...base, symbols: ['B', 'B'], savedAt: {} }), ['B']);
  assert.strictEqual(OS.pickPrefetch({ ...base, symbols: 'BCDEFGH'.split(''), savedAt: {} }).length, 5);
});
test('pruneKeys', () => {
  const e = (n) => Array.from({ length: n }, (_, i) => ({ key: 'k' + i, saved: 1000 - i }));
  assert.deepStrictEqual(OS.pruneKeys(e(60)), []);
  assert.deepStrictEqual(OS.pruneKeys([]), []);
  assert.deepStrictEqual(OS.pruneKeys(e(62)), ['k61', 'k60']);
  assert.deepStrictEqual(OS.pruneKeys(e(5), 3), ['k4', 'k3']);
});
