// src/core/mtf-link.ts — link groups (A/B/C), the hub that relays symbol / time range / crosshair, timeframe mapping,
// and the higher-timeframe overlay for lower-timeframe charts.
const { test } = require('node:test');
const assert = require('node:assert');
const L = require('../../gen/mtf-link.js');
const AN = require('../../gen/analysis.js');
const { series } = require('./helpers');

const H = 3600, H4 = 4 * H, M15 = 900, T0 = 1_700_006_400;   // T0 is a multiple of 4H

test('groups: none → A → B → C → none; junk normalises to none', () => {
  assert.deepEqual([L.nextGroup(null), L.nextGroup('A'), L.nextGroup('B'), L.nextGroup('C'), L.nextGroup('x')], ['A', 'B', 'C', null, 'A']);
  assert.equal(L.normGroup('B'), 'B'); assert.equal(L.normGroup(''), null); assert.equal(L.normGroup(3), null);
  for (const g of L.LINK_GROUPS) assert.match(L.LINK_COLORS[g], /^#[0-9a-f]{6}$/i);
});

test('crosshair: a M15 time maps to the H4 bar that contains it (and back to the M15 bar)', () => {
  const h4 = Array.from({ length: 10 }, (_, i) => T0 + i * H4);
  const m15 = Array.from({ length: 200 }, (_, i) => T0 + i * M15);
  const t = T0 + H4 + 2 * H + 45 * 60;                                   // 06:45 inside the 04:00 bar
  assert.equal(L.containingBarTime(h4, t), T0 + H4);
  assert.equal(L.containingBarTime(h4, T0 + H4), T0 + H4);               // exactly on the open
  assert.equal(L.containingBarTime(h4, T0 - 1), null);                   // before the first bar
  assert.equal(L.containingBarTime(h4, T0 + 9 * H4 + 100), T0 + 9 * H4); // inside the last (forming) bar
  assert.equal(L.containingBarTime(h4, T0 + 10 * H4 + 1, H4), null);     // past the last bar's end
  assert.equal(L.containingBarTime(m15, T0 + H4), T0 + H4);              // H4 open → the M15 bar at that open
  // a gap (weekend): a time in the gap maps to the last bar before it
  const gapped = [T0, T0 + H4, T0 + 20 * H4];
  assert.equal(L.containingBarTime(gapped, T0 + 5 * H4), T0 + H4);
  // no bars: fall back to the timeframe bucket (with the chart's timezone offset)
  assert.equal(L.crosshairTime([], t, H4), T0 + H4);
  assert.equal(L.bucketTime(T0 + 7 * H + 1, H4, 3 * H), T0 + 7 * H);
});

test('time range: same span of time, never zoomed into fewer than minBars of the target', () => {
  assert.deepEqual(L.mapRange({ from: T0, to: T0 + 100 * M15 }, M15), { from: T0, to: T0 + 100 * M15 });
  const r = L.mapRange({ from: T0, to: T0 + 4 * M15 }, H4, 8);            // 1 hour of M15 → 8 H4 bars around its middle
  assert.equal(r.to - r.from, 8 * H4);
  assert.ok(r.from < T0 && r.to > T0 + 4 * M15);
});

test('hub: relays only inside the group, never back to the sender, and drops echoes', () => {
  const hub = L.createLinkHub(), got = { a: [], b: [], c: [], d: [] }, grp = { a: 'A', b: 'A', c: 'B', d: 'A' };
  const mk = (id, onE) => hub.add({ id, group: () => grp[id], on: (e) => { got[id].push(e); if (onE) onE(e); } });
  mk('a'); mk('c');
  // b re-broadcasts what it receives (what a chart does when it moves because another one moved) → must be dropped
  mk('b', (e) => { assert.equal(hub.publish('b', e), 0); });
  const offD = mk('d');
  assert.equal(hub.publish('a', { kind: 'symbol', symbol: 'XAUUSD' }), 2);
  assert.deepEqual([got.a.length, got.b.length, got.c.length, got.d.length], [0, 1, 0, 1]);
  assert.equal(hub.symbolOf('A'), 'XAUUSD'); assert.equal(hub.symbolOf('B'), null);
  // crosshair from a M15 chart reaches the others with its own bar length
  hub.publish('b', { kind: 'cross', time: T0, price: 2000, sec: M15 });
  assert.equal(got.a[0].kind, 'cross'); assert.equal(got.a[0].sec, M15);
  offD(); grp.a = null;
  assert.equal(hub.publish('a', { kind: 'symbol', symbol: 'EURUSD' }), 0);  // unlinked: nothing is sent
  assert.equal(hub.publish('b', { kind: 'range', range: { from: 1, to: 2 }, sec: H }), 0); // a unlinked, d removed
  // send() for widgets that are not mounted + listen() sees every delivery
  const seen = []; const off = hub.listen((g, e, from) => seen.push([g, e.kind, from]));
  hub.send('B', { kind: 'symbol', symbol: 'BTCUSD' }, 'w1');
  assert.deepEqual(seen, [['B', 'symbol', 'w1']]); assert.equal(got.c.at(-1).symbol, 'BTCUSD');
  off(); assert.equal(hub.send(null, { kind: 'symbol', symbol: 'X' }), 0);
  assert.deepEqual(hub.members('A').sort(), ['b']);
});

test('higher timeframes for a chart: M15 → 1H/4H list, default overlay M15 → 4H + 1D', () => {
  const TFS = [{ label: '1m', sec: 60 }, { label: '5m', sec: 300 }, { label: '15m', sec: 900 }, { label: '1H', sec: 3600 }, { label: '4H', sec: 14400 }, { label: '1D', sec: 86400 }, { label: '1W', sec: 604800 }];
  assert.deepEqual(L.higherTfs(TFS, 900).map((t) => t.label), ['1H', '4H']);
  assert.deepEqual(L.defaultOverlayTfs(TFS, 900).map((t) => t.label), ['4H', '1D']);
  assert.deepEqual(L.defaultOverlayTfs(TFS, 300).map((t) => t.label), ['1H', '4H']);
  assert.deepEqual(L.defaultOverlayTfs(TFS, 86400).map((t) => t.label), ['1W']);
  assert.deepEqual(L.defaultOverlayTfs(TFS, 604800), []);
});

test('HTF overlay: zones / swings / last BOS of the H4 analysis become labelled items placed by time', () => {
  const c = series(400, { step: H4 }), A = AN.analyze(c.slice(0, -1));
  const D = L.htfOverlay(A, c.slice(0, -1), '4H');
  assert.equal(D.tf, '4H');
  assert.ok(D.zones.length > 0 && D.zones.length <= 6);
  for (const z of D.zones) {
    assert.match(z.label, /^4H (แนวรับ|แนวต้าน) ×\d+$/);
    assert.ok(z.top > z.bottom);
    assert.ok(c.some((b) => b.time === z.from), 'zone start is a bar time');
  }
  assert.ok(D.levels.some((l) => l.kind === 'swingH') && D.levels.some((l) => l.kind === 'swingL'));
  if (A.events.length) assert.match(D.levels.find((l) => l.kind === 'event').label, /^4H (BOS|CHoCH) [▲▼]$/);
  assert.deepEqual(L.htfOverlay(null, c, '1D'), { tf: '1D', zones: [], levels: [] });
});
