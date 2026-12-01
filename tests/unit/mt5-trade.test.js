// src/core/mt5-trade.ts — validation, limits and wire format of the trade commands (pure; nothing is ever sent).
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const T = require('../../gen/mt5-trade.js'), P = require('../../gen/mt5-protocol.js');
const open = (o = {}) => ({ op: 'open', symbol: 'XAUUSD', side: 'buy', type: 'market', vol: 0.1, price: 0, sl: 0, tp: 0, ...o });
const mod = (o = {}) => ({ op: 'modify', ticket: 1, side: 'buy', ref: 100, sl: 0, tp: 0, ...o });
test('protocol: TRADE is a known command but not a read-only one; the trade reply parses; the capability is "trade"', () => {
  assert.ok(P.EA_COMMANDS.includes('TRADE'));
  assert.equal(P.isReadOnlyCommand('TRADE|1|CLOSE|5|0'), false);
  assert.equal(P.isReadOnlyCommand('SYMS|1'), true); assert.equal(P.isReadOnlyCommand('NOPE|1'), false);
  assert.equal(P.parseEAMessage('{"t":"trade","id":3,"ok":true,"ticket":9}').t, 'trade');
  assert.equal(T.supportsTrade(['pos', 'trade']), true); assert.equal(T.supportsTrade(['pos']), false); assert.equal(T.supportsTrade(undefined), false);
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../../src/core/mt5-protocol.ts'), 'utf8'), /Nothing in this protocol can place|None can trade/);
});
test('limits: 10 lots per order, step 0.01, positive and finite', () => {
  assert.equal(T.MAX_LOTS, 10); assert.equal(T.MAX_BATCH, 20);
  assert.equal(T.validateItem(open({ vol: 10 })), null);
  assert.equal(T.validateItem(open({ vol: 0.07 })), null, '0.07 * 100 is 7.000000000000001 in floating point');
  assert.match(T.validateItem(open({ vol: 10.01 })), /เกิน 10 lot/);
  assert.match(T.validateItem(open({ vol: 11 })), /เกิน 10 lot/);
  for (const v of [0, -1, NaN, Infinity, '1']) assert.ok(T.validateItem(open({ vol: v })), 'rejected: ' + v);
  assert.match(T.validateItem(open({ vol: 0.015 })), /0\.01/);
  assert.match(T.validateItem({ op: 'close', ticket: 1, vol: 10.5 }), /เกิน 10 lot/);
  assert.equal(T.validateItem({ op: 'close', ticket: 1, vol: 0.5, posVol: 1 }), null);
  assert.match(T.validateItem({ op: 'close', ticket: 1, vol: 2, posVol: 1 }), /ไม่เกินขนาด/);
  assert.match(T.validateItem({ op: 'close', ticket: 1, posVol: 12 }), /ปิดทีละส่วน/, 'a position above 10 lots cannot be closed in one go');
  assert.equal(T.validateItem({ op: 'close', ticket: 1, posVol: 10 }), null);
  assert.ok(T.validateItem({ op: 'close', ticket: 0 })); assert.ok(T.validateItem({ op: 'close', ticket: 1.5 })); assert.ok(T.validateItem({ op: 'x' })); assert.ok(T.validateItem(null));
});
test('limits: 1..20 orders per bulk call, no ticket twice, per-item reasons', () => {
  const many = (n) => Array.from({ length: n }, (_, i) => ({ op: 'close', ticket: i + 1 }));
  assert.equal(T.validateBatch(many(20)).ok, true);
  assert.match(T.validateBatch(many(21)).error, /ไม่เกิน 20/);
  assert.equal(T.validateBatch([]).ok, false); assert.equal(T.validateBatch(null).ok, false);
  const dup = T.validateBatch([{ op: 'close', ticket: 4 }, { op: 'cancel', ticket: 4 }]);
  assert.equal(dup.ok, false); assert.equal(dup.errors[0], null); assert.match(dup.errors[1], /ซ้ำ/);
  const mixed = T.validateBatch([{ op: 'close', ticket: 1 }, open({ vol: 11 }), open()]);
  assert.equal(mixed.ok, false); assert.deepEqual(mixed.errors.map(Boolean), [false, true, false]);
  assert.equal(T.validateBatch([open(), open(), open()]).ok, true, 'new orders have no ticket: the same order three times is allowed');
});
test('SL/TP direction: BUY needs SL < price < TP, SELL needs TP < price < SL, 0 clears', () => {
  assert.equal(T.validateItem(mod({ sl: 95, tp: 105 })), null);
  assert.match(T.validateItem(mod({ sl: 101 })), /SL ต้องต่ำกว่า/); assert.match(T.validateItem(mod({ sl: 100 })), /SL ต้องต่ำกว่า/);
  assert.match(T.validateItem(mod({ tp: 99 })), /TP ต้องสูงกว่า/);
  assert.equal(T.validateItem(mod({ side: 'sell', sl: 105, tp: 95 })), null);
  assert.match(T.validateItem(mod({ side: 'sell', sl: 95 })), /SL ต้องสูงกว่า/);
  assert.match(T.validateItem(mod({ side: 'sell', tp: 105 })), /TP ต้องต่ำกว่า/);
  assert.equal(T.validateItem(mod({ sl: 0, tp: 0 })), null, '0 = clear both');
  assert.ok(T.validateItem(mod({ sl: -1 }))); assert.ok(T.validateItem(mod({ tp: NaN }))); assert.ok(T.validateItem(mod({ ref: 0, sl: 1 })));
  // a new order: against the market price (market) or the order price (pending)
  assert.match(T.validateItem(open({ ref: 100, sl: 101 })), /SL ต้องต่ำกว่า/);
  assert.equal(T.validateItem(open({ side: 'sell', ref: 100, sl: 101, tp: 99 })), null);
  assert.match(T.validateItem(open({ type: 'limit', price: 90, ref: 100, sl: 91 })), /SL ต้องต่ำกว่า/, 'SL is compared with the limit price, not the market');
  assert.equal(T.validateItem(open({ type: 'limit', price: 90, ref: 100, sl: 85, tp: 120 })), null);
});
test('pending orders: price needed and on the right side of the market', () => {
  assert.match(T.validateItem(open({ type: 'limit', price: 0 })), /ราคา/);
  assert.equal(T.validateItem(open({ type: 'limit', price: 99, ref: 100 })), null);          // buy limit below
  assert.match(T.validateItem(open({ type: 'limit', price: 101, ref: 100 })), /Buy Limit/);
  assert.equal(T.validateItem(open({ type: 'stop', price: 101, ref: 100 })), null);          // buy stop above
  assert.match(T.validateItem(open({ type: 'stop', price: 99, ref: 100 })), /Buy Stop/);
  assert.equal(T.validateItem(open({ side: 'sell', type: 'limit', price: 101, ref: 100 })), null);
  assert.match(T.validateItem(open({ side: 'sell', type: 'limit', price: 99, ref: 100 })), /Sell Limit/);
  assert.equal(T.validateItem(open({ side: 'sell', type: 'stop', price: 99, ref: 100 })), null);
  assert.match(T.validateItem(open({ side: 'sell', type: 'stop', price: 101, ref: 100 })), /Sell Stop/);
  assert.ok(T.validateItem(open({ symbol: 'A|B' }))); assert.ok(T.validateItem(open({ symbol: '' }))); assert.ok(T.validateItem(open({ side: 'long' }))); assert.ok(T.validateItem(open({ type: 'now' })));
});
test('wire: one TRADE line per order, fields escaped', () => {
  assert.equal(T.toWire(7, { op: 'close', ticket: 55 }), 'TRADE|7|CLOSE|55|0');
  assert.equal(T.toWire(7, { op: 'close', ticket: 55, vol: 0.5 }), 'TRADE|7|CLOSE|55|0.5');
  assert.equal(T.toWire(8, { op: 'cancel', ticket: 56 }), 'TRADE|8|CANCEL|56');
  assert.equal(T.toWire(9, mod({ ticket: 57, sl: 1.08123, tp: 0 })), 'TRADE|9|MODIFY|57|1.08123|0');
  assert.equal(T.toWire(10, open({ vol: 0.1, sl: 1, tp: 3, comment: 'a' })), 'TRADE|10|OPEN|XAUUSD|buy|market|0.1|0|1|3|a');
  assert.equal(T.toWire(11, open({ type: 'limit', price: 2000.5, vol: 2 })), 'TRADE|11|OPEN|XAUUSD|buy|limit|2|2000.5|0|0|');
  const w = T.toWire(12, open({ comment: 'x|y\nz%\u0007' + 'q'.repeat(40) })), f = w.split('|');
  assert.equal(f.length, 11, 'a "|" in the comment never adds a field'); assert.ok(!/[\r\n\u0007]/.test(w));
  assert.ok(f[10].startsWith('x%7Cy z%25')); assert.ok(decodeURIComponent(f[10]).length <= 31 + 2);
  assert.equal(T.toWire(13, open({ symbol: 'XAUUSDbrex.' })).split('|')[3], 'XAUUSDbrex.');
});
test('summarise: ok / failed / unknown', () => {
  assert.deepEqual(T.summarise([{ key: 'a', ok: true }, { key: 'b', ok: false, error: 'x' }, { key: 'c', ok: false, unknown: true, error: '?' }]), { total: 3, ok: 1, failed: 1, unknown: 1 });
  assert.deepEqual(T.summarise([]), { total: 0, ok: 0, failed: 0, unknown: 0 });
});
test('bindToSnapshot: the account decides side / price / size, unknown tickets are errors', () => {
  const snap = { positions: [{ ticket: 1, s: 'X', side: 'buy', vol: 0.5, open: 100, price: 101, sl: 0, tp: 0, profit: 0, swap: 0, time: 0 }], orders: [{ ticket: 2, s: 'X', type: 'sell_limit', vol: 1, price: 110, sl: 0, tp: 0, time: 0 }] };
  const r = T.bindToSnapshot([{ op: 'close', ticket: 1, vol: 5 }, mod({ ticket: 1, side: 'sell', ref: 50 }), mod({ ticket: 2, side: 'buy', ref: 1 }), { op: 'cancel', ticket: 2 }, { op: 'cancel', ticket: 1 }, { op: 'close', ticket: 9 }], snap);
  assert.equal(r.items[0].posVol, 0.5); assert.ok(T.validateItem(r.items[0]), 'closing more than the position is refused');
  assert.equal(r.items[1].side, 'buy'); assert.equal(r.items[1].ref, 101);
  assert.equal(r.items[2].side, 'sell'); assert.equal(r.items[2].ref, 110);
  assert.deepEqual(r.errors.map(Boolean), [false, false, false, false, true, true]);
  assert.deepEqual(T.bindToSnapshot([{ op: 'close', ticket: 9 }], null).errors, [null], 'no snapshot: the EA checks');
});
test('exposure: lots already open plus new orders stay within the limit (0 = off); over the line is rejected, not clamped', () => {
  const snap = { positions: [{ ticket: 1, vol: 4 }], orders: [{ ticket: 2, vol: 1 }] };
  const items = [open({ vol: 2 }), open({ vol: 2 }), { op: 'close', ticket: 1 }, open({ vol: 0.5 })];
  assert.deepEqual(T.checkExposure(items, snap, 0), [null, null, null, null]);
  assert.deepEqual(T.checkExposure(items, snap, 9).map(Boolean), [false, false, false, true]);
  assert.match(T.checkExposure([open({ vol: 6 })], snap, 10)[0], /เกินวงเงินรวม/);
  assert.deepEqual(T.checkExposure([open({ vol: 6 })], null, 10), [null]);
});
test('rules text: the user is told it is a tool, no advice, their own responsibility', () => {
  assert.ok(T.TERMS_VERSION >= 1); const all = T.TRADE_TERMS.join(' ');
  assert.match(all, /เครื่องมือ/); assert.match(all, /ไม่ให้คำแนะนำ/); assert.match(all, /รับผิดชอบเพียงผู้เดียว/); assert.match(T.TRADE_NOTICE, /รับผิดชอบ/);
});
test('EA source: trading off by default, gate first, limits and risk checks present, one checked OrderSend', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../mt5/PriceTrackerBridge.mq5'), 'utf8');
  assert.match(src, /input bool\s+InpAllowTrading\s*=\s*false;/); assert.match(src, /input bool\s+InpAllowLive\s*=\s*false;/); assert.match(src, /input double InpMaxTotalLots\s*=\s*0;/);
  assert.match(src, /#define\s+PT_MAX_LOTS\s+10\.0/); assert.match(src, /#define\s+PT_MAX_RATE\s+20/);
  const cmd = src.slice(src.indexOf('void TradeCommand(const string &f[], int n)\n  {'));
  assert.ok(cmd.indexOf('TradeGate(id)') > 0 && cmd.indexOf('TradeGate(id)') < cmd.indexOf('TradeOpen(id'), 'the gate runs before any operation');
  const gate = src.slice(src.indexOf('bool TradeGate(string id)'), src.indexOf('bool TradeVolume'));
  assert.ok(gate.indexOf('InpAllowTrading') < gate.indexOf('InpAllowLive') && gate.indexOf('InpAllowLive') < gate.indexOf('TERMINAL_TRADE_ALLOWED'));
  for (const k of ['SYMBOL_VOLUME_MIN', 'SYMBOL_VOLUME_MAX', 'SYMBOL_VOLUME_STEP', 'OrderCalcMargin', 'ACCOUNT_MARGIN_FREE', 'SYMBOL_TRADE_STOPS_LEVEL', 'SYMBOL_TRADE_FREEZE_LEVEL', 'InpMaxTotalLots']) assert.ok(src.includes(k), k);
  assert.doesNotMatch(src, /Never trades|read-only EA/);
});
