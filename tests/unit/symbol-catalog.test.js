// The broker's symbol list (EA 1.09 SYMS): wire parsing and the search the symbol picker uses.
const test = require('node:test'), assert = require('node:assert');
const C = require('../../gen/symbol-catalog.js'), P = require('../../gen/mt5-protocol.js');
const BREX = C.fromWire([
  ['XAUUSDbrex.', 'Gold vs US Dollar', 'Metals\\XAUUSDbrex.'],
  ['XAGUSDbrex.', 'Silver vs US Dollar', 'Metals\\XAGUSDbrex.'],
  ['USOILbrex.', 'Crude Oil WTI', 'Energies\\USOILbrex.'],
  ['UKOILbrex.', 'Brent Crude Oil', 'Energies\\UKOILbrex.'],
  ['USDXbrex.', 'US Dollar Index', 'Indices\\USDXbrex.'],
  ['EURUSDbrex.', 'Euro vs US Dollar', 'Forex\\EURUSDbrex.'],
  ['USDTHBbrex.', 'US Dollar vs Thai Baht', 'Forex\\USDTHBbrex.'],
]);
const names = (r) => r.map((e) => e.s);
test('fromWire drops bad rows, trims and omits empty fields', () => {
  assert.deepEqual(C.fromWire([['  EURUSD ', ' Euro ', ''], ['', 'x', 'y'], [5, 'n'], 'XAU', null, ['GBPUSD']]),
    [{ s: 'EURUSD', d: 'Euro' }, { s: 'GBPUSD' }]);
  assert.deepEqual(C.fromWire('nope'), []);
  assert.equal(C.fromWire([['A'.repeat(100), 'd'.repeat(300), 'p'.repeat(300)]])[0].s.length, 64);
  assert.equal(C.fromWire([['A', 'd'.repeat(300), 'p'.repeat(300)]])[0].d.length, 128);
  assert.equal(C.fromWire([['A', 'd', 'p'.repeat(300)]])[0].p.length, 160);
  assert.equal(BREX.length, 7);
});
test('groupOf: first folder of the MT5 path', () => {
  assert.equal(C.groupOf({ s: 'XAGUSDbrex.', p: 'Metals\\XAGUSDbrex.' }), 'Metals');
  assert.equal(C.groupOf({ s: 'X', p: 'Forex/Majors/X' }), 'Forex');
  assert.equal(C.groupOf({ s: 'X', p: 'X' }), '');
  assert.equal(C.groupOf({ s: 'X' }), '');
});
test('search: Thai / English words find oil, silver, the dollar', () => {
  assert.deepEqual(names(C.searchCatalog(BREX, 'น้ำมัน')).slice(0, 2), ['USOILbrex.', 'UKOILbrex.']);
  assert.equal(names(C.searchCatalog(BREX, 'oil'))[0], 'USOILbrex.');
  // the path Indices\\USDXbrex. must not match XBR (Brent) through the broker suffix
  for (const q of ['น้ำมัน', 'oil']) assert.ok(!names(C.searchCatalog(BREX, q)).some((s) => s.startsWith('USDX')), q);
  assert.equal(names(C.searchCatalog(BREX, 'เงิน'))[0], 'XAGUSDbrex.');
  assert.equal(names(C.searchCatalog(BREX, 'silver'))[0], 'XAGUSDbrex.');
  const usd = names(C.searchCatalog(BREX, 'ดอลลาร์'));
  assert.equal(usd[0], 'USDXbrex.');
  assert.ok(usd.includes('USDTHBbrex.') && usd.includes('EURUSDbrex.'), usd.join(','));
  assert.equal(names(C.searchCatalog(BREX, 'ทอง'))[0], 'XAUUSDbrex.');
});
test('search: names, descriptions, empty query and limit', () => {
  assert.equal(names(C.searchCatalog(BREX, 'usdthb'))[0], 'USDTHBbrex.');
  assert.deepEqual(names(C.searchCatalog(BREX, 'crude')).sort(), ['UKOILbrex.', 'USOILbrex.']);
  assert.deepEqual(names(C.searchCatalog(BREX, '')), names(BREX));
  assert.equal(C.searchCatalog(BREX, '', 3).length, 3);
  assert.equal(C.searchCatalog(BREX, 'ดอลลาร์', 2).length, 2);
  assert.deepEqual(C.searchCatalog(BREX, 'zzzz'), []);
  assert.ok(C.QUICK.every((q) => C.ALIASES[q.q]), 'every quick pick has aliases');
});
test('protocol: syms reply, SYMS is read-only, syms capability', () => {
  assert.notEqual(P.parseEAMessage('{"t":"syms","id":1,"list":[]}'), null);
  assert.equal(P.isReadOnlyCommand('SYMS|1'), true);
  assert.equal(P.supportsSymbols(['draw']), false);
  assert.equal(P.supportsSymbols(['syms']), true);
  assert.equal(P.supportsSymbols(undefined), false);
});
