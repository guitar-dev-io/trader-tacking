// src/core/risk-rules.ts — personal risk guardrails (information only: the app never places/changes/closes orders).
const { test } = require('node:test');
const assert = require('node:assert');
const RR = require('../../gen/risk-rules.js');
const near = (a, b, eps = 0.005) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

const DAY = 1_700_000_000 - (1_700_000_000 % 86400), NOW = DAY + 10 * 3600;
const on = (patch) => RR.normalizeRules({ ...JSON.parse(JSON.stringify(RR.DEFAULT_RULES)), ...patch });
// XAUUSD: 100 oz per lot → 0.10 lot, SL 10.00 away = $100 at SL
const pos = (o = {}) => ({ ticket: 1, s: 'XAUUSD', side: 'buy', vol: 0.1, open: 2000, sl: 1990, tp: 0, price: 2000, profit: 0, swap: 0, time: DAY - 3600, ...o });
const deal = (o) => ({ pos: 0, side: 'buy', entry: 'in', profit: 0, commission: 0, swap: 0, time: DAY + 3600, ...o });
const closed = (id, net, t) => [deal({ pos: id, entry: 'in', time: t - 600 }), deal({ pos: id, side: 'sell', entry: 'out', profit: net, time: t })];
const run = (rules, items = [], deals = [], acct = { currency: 'USD', balance: 1000, equity: 1000 }) => RR.evaluate({ rules, acct, items, deals, dayStart: DAY, now: NOW });
const ids = (r) => r.issues.map((x) => x.id);

test('defaults: every rule off; presets 1%/3% and 2%/5%; normalize fills gaps and clamps junk', () => {
  const d = RR.normalizeRules(undefined);
  assert.equal(RR.anyOn(d), false);
  const c = RR.PRESETS.find((p) => p.id === 'conservative').rules, s = RR.PRESETS.find((p) => p.id === 'standard').rules;
  assert.deepEqual([c.perTrade.pct, c.dailyLoss.value, s.perTrade.pct, s.dailyLoss.value], [1, 3, 2, 5]);
  const n = RR.normalizeRules({ perTrade: { on: true, pct: 'abc' }, perSymbol: { on: true, max: -3 }, dailyLoss: { on: true, mode: 'x' } });
  assert.equal(n.perTrade.pct, 2); assert.equal(n.perSymbol.max, 3); assert.equal(n.dailyLoss.mode, 'pct'); assert.equal(n.notify, true);
});

test('all rules off: only the no-SL heads-up (warning), no violations', () => {
  const r = run(RR.DEFAULT_RULES, [pos(), pos({ ticket: 2, sl: 0 })]);
  assert.deepEqual(ids(r), ['noSL:2']);
  assert.equal(r.issues[0].level, 'warning');
  assert.match(r.issues[0].msg, /ไม่ได้ตั้ง Stop Loss/);
  assert.equal(r.summary.noSL, 1); near(r.summary.openRisk, 100);
});

test('per trade: $100 at SL on $1,000 = 10% > 2% rule → violation with numbers and a Thai, non-advisory message', () => {
  const r = run(on({ perTrade: { on: true, pct: 2 } }), [pos()]);
  const x = r.issues.find((i) => i.rule === 'perTrade');
  assert.ok(x); assert.equal(x.level, 'violation'); near(x.value, 100); near(x.limit, 20); near(x.pct, 10);
  assert.match(x.msg, /ตามกฎที่คุณตั้งไว้/); assert.match(x.msg, /\$100\.00/); assert.match(x.msg, /\$20\.00/);
  assert.doesNotMatch(x.msg, /ควรซื้อ|ควรขาย|ปิดไม้|ซื้อเลย|ขายเลย/);
  assert.equal(r.byTicket[1], 'violation');
  // exactly at the limit is fine; SL in profit risks nothing
  assert.equal(run(on({ perTrade: { on: true, pct: 10 } }), [pos()]).issues.length, 0);
  assert.equal(run(on({ perTrade: { on: true, pct: 1 } }), [pos({ sl: 2005 })]).issues.length, 0);
});

test('per trade: pending orders are checked too; no SL becomes a violation when a risk rule is on', () => {
  const r = run(on({ perTrade: { on: true, pct: 1 } }), [pos({ ticket: 5, pending: true, vol: 0.05 }), pos({ ticket: 6, sl: 0 })]);
  assert.ok(ids(r).includes('perTrade:5'));
  const ns = r.issues.find((i) => i.id === 'noSL:6');
  assert.equal(ns.level, 'violation'); assert.match(ns.msg, /วัดกับกฎความเสี่ยงตามกฎที่คุณตั้งไว้ไม่ได้/);
});

test('per trade: the caller can pass the money at SL (EA tick value, cent accounts)', () => {
  const r = run(on({ perTrade: { on: true, pct: 1 } }), [pos({ slMoney: -1930 })], [], { currency: 'USC', balance: 100000 });
  const x = r.issues.find((i) => i.rule === 'perTrade');
  near(x.value, 1930); near(x.limit, 1000); assert.match(x.msg, /1,930\.00 USC/);
});

test('open risk: total money at SL vs the rule (violation over, warning from 80%)', () => {
  const items = [pos(), pos({ ticket: 2, vol: 0.05 })];   // 100 + 50
  const over = run(on({ openRisk: { on: true, pct: 10 } }), items);
  const x = over.issues.find((i) => i.id === 'openRisk');
  assert.equal(x.level, 'violation'); near(x.value, 150); near(x.limit, 100); assert.deepEqual(x.tickets, [1, 2]);
  const near80 = run(on({ openRisk: { on: true, pct: 18 } }), items);
  assert.deepEqual(ids(near80), ['openRisk:near']);
  assert.equal(run(on({ openRisk: { on: true, pct: 50 } }), items).issues.length, 0);
});

test('positions per symbol: more than the max → violation naming every ticket; pending orders do not count', () => {
  const items = [pos(), pos({ ticket: 2 }), pos({ ticket: 3 }), pos({ ticket: 4, pending: true }), pos({ ticket: 9, s: 'EURUSD', open: 1.1, sl: 1.09, price: 1.1 })];
  const r = run(on({ perSymbol: { on: true, max: 2 } }), items);
  const x = r.issues.find((i) => i.rule === 'perSymbol');
  assert.equal(x.symbol, 'XAUUSD'); assert.equal(x.value, 3); assert.equal(x.limit, 2); assert.deepEqual(x.tickets, [1, 2, 3]);
  assert.equal(r.byTicket[9], undefined); assert.equal(r.byTicket[4], undefined);
  assert.equal(run(on({ perSymbol: { on: true, max: 3 } }), items).issues.length, 0);
});

test('trades per day: opening deals today + positions opened today (no double count); full = warning, over = violation', () => {
  const deals = [...closed(7, 5, DAY + 3600), ...closed(8, 5, DAY + 7200), deal({ pos: 3, time: DAY + 8000 }), deal({ pos: 99, time: DAY - 100 })];
  const items = [pos({ ticket: 3, time: DAY + 8000 }), pos({ ticket: 4, time: DAY + 9000 }), pos({ ticket: 5, time: DAY - 50 })];
  assert.equal(RR.tradesToday(deals, items, DAY), 4);   // 7, 8, 3 (deal + position), 4
  assert.equal(run(on({ tradesPerDay: { on: true, max: 4 } }), items, deals).issues.find((i) => i.rule === 'tradesPerDay').level, 'warning');
  const v = run(on({ tradesPerDay: { on: true, max: 3 } }), items, deals).issues.find((i) => i.rule === 'tradesPerDay');
  assert.equal(v.level, 'violation'); assert.equal(v.value, 4); assert.match(v.msg, /เกิน 3 ไม้ต่อวัน/);
});

test('daily loss: realized today without deposits; % of the balance at the start of the day; floating optional', () => {
  // start of day 1,050 → −50 closed today → balance 1,000. A $500 deposit today must not hide the loss.
  const deals = [deal({ pos: 0, side: 'balance', profit: 500 }), ...closed(7, -30, DAY + 3600), ...closed(8, -20, DAY + 7200), ...closed(6, 999, DAY - 60)];
  assert.equal(RR.realizedToday(deals, DAY), -50);
  const acct = { currency: 'USD', balance: 1000 };
  const r = run(on({ dailyLoss: { on: true, mode: 'pct', value: 4, floating: true } }), [pos({ profit: -5 })], deals, acct);
  near(r.summary.dayStartBalance, 1050); near(r.summary.dailyLimit, 42); near(r.summary.dailyLoss, 55);
  assert.ok(r.dailyLossHit); const x = r.issues.find((i) => i.id === 'dailyLoss');
  assert.equal(x.level, 'violation'); assert.match(x.msg, /ถึงขีดขาดทุนต่อวัน/); assert.match(x.msg, /พัก/);
  // closed only, amount limit
  const c = run(on({ dailyLoss: { on: true, mode: 'amt', value: 60, floating: false } }), [pos({ profit: -40, sl: 0 })], deals, acct);
  assert.equal(c.dailyLossHit, false); near(c.summary.dailyLoss, 50);
  assert.ok(ids(c).includes('dailyLoss:near'));
  // nothing lost → nothing to say
  assert.equal(run(on({ dailyLoss: { on: true, mode: 'pct', value: 3, floating: true } }), [], [], acct).issues.length, 0);
});

test('daily loss: warns when every open SL would take the day past the limit', () => {
  const deals = closed(7, -10, DAY + 3600);
  const r = run(on({ dailyLoss: { on: true, mode: 'amt', value: 80, floating: true } }), [pos()], deals);
  const x = r.issues.find((i) => i.id === 'dailyLoss:atSL');
  assert.equal(x.level, 'warning'); near(x.value, 110); assert.match(x.msg, /ถ้าทุกไม้ที่เปิดอยู่โดน SL/);
});

test('cool-down: N losses in a row → reminder until N minutes after the last one; a win resets the streak', () => {
  const rules = on({ coolDown: { on: true, losses: 2, minutes: 60 } });
  const deals = [...closed(1, 10, NOW - 9000), ...closed(2, -5, NOW - 3000), ...closed(3, -7, NOW - 1200)];
  assert.deepEqual(RR.lossStreak(deals, DAY), { n: 2, last: NOW - 1200 });
  const r = run(rules, [], deals);
  const x = r.issues.find((i) => i.rule === 'coolDown');
  assert.equal(x.level, 'warning'); assert.ok(r.coolingDown); assert.equal(r.summary.coolUntil, NOW - 1200 + 3600);
  assert.match(x.msg, /ขาดทุนติดกัน 2 ไม้/); assert.match(x.msg, /เหลืออีก 40 นาที/);
  // over: the hour has passed
  assert.equal(RR.evaluate({ rules, acct: { balance: 1000 }, items: [], deals, dayStart: DAY, now: NOW + 3600 }).coolingDown, false);
  // a win after the losses
  assert.equal(run(rules, [], [...deals, ...closed(4, 3, NOW - 60)]).coolingDown, false);
});

test('several accounts: items/deals grouped by account id; no id → first account', () => {
  const rules = on({ perTrade: { on: true, pct: 2 }, tradesPerDay: { on: true, max: 1 } });
  const reps = RR.evaluateAccounts({ rules, dayStart: DAY, now: NOW,
    accounts: [{ id: 111, currency: 'USD', balance: 1000 }, { id: '222', currency: 'USD', balance: 100000 }],
    items: [pos({ ticket: 1 }), pos({ ticket: 2, account: 222, time: DAY + 100 }), pos({ ticket: 3, account: '222', time: DAY + 200 })],
    deals: [deal({ pos: 50, acc: '222', time: DAY + 50 })] });
  assert.equal(reps.length, 2);
  assert.equal(reps[0].account, '111'); assert.ok(ids(reps[0]).includes('perTrade:1'));
  assert.equal(reps[1].account, '222'); assert.ok(!reps[1].issues.some((i) => i.rule === 'perTrade'));   // $100 of $100k is fine
  assert.equal(reps[1].summary.tradesToday, 3);   // 2 positions + a deal tagged with the accounts-list field `acc`
  assert.equal(reps[0].summary.tradesToday, 0); assert.ok(ids(reps[1]).includes('tradesPerDay'));
  assert.ok(reps[1].issues.every((i) => i.account === '222'));
  // one account, no ids at all
  assert.equal(RR.evaluateAccounts({ rules, dayStart: DAY, now: NOW, accounts: [{ balance: 1000 }], items: [pos()], deals: [] })[0].account, null);
});

test('planner: planned lot over the per-trade rule → suggests the max lot (rounded down to the lot step)', () => {
  const rules = on({ perTrade: { on: true, pct: 1 } });
  const c = RR.checkPlan(rules, { balance: 1000, loss: 25, lot: 0.05, step: 0.01, minLot: 0.01 });
  assert.ok(c.over); near(c.limit, 10); assert.equal(c.maxLot, 0.02);
  assert.match(c.msg, /เกินความเสี่ยงต่อไม้ 1%/); assert.match(c.msg, /lot สูงสุดตามกฎนี้ ≈ 0\.02/);
  assert.equal(RR.checkPlan(rules, { balance: 1000, loss: 10, lot: 0.02 }).over, false);
  assert.equal(RR.checkPlan(rules, { balance: 100, loss: 50, lot: 0.01 }).maxLot, null);
  assert.equal(RR.checkPlan(RR.DEFAULT_RULES, { balance: 1000, loss: 25, lot: 0.05 }), null);
});
