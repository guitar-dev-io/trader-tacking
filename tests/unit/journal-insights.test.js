const test = require('node:test'), assert = require('node:assert');
const J = require('../../gen/journal.js');
const I = require('../../gen/journal-insights.js');
const D = (ticket, pos, side, entry, vol, price, profit, time, s = 'XAUUSD') => ({ ticket, pos, s, side, entry, vol, price, profit, commission: 0, swap: 0, time });

// 4 closed trades: +10 (OB, followed), -5 (Breakout, FOMO, early), +20 (OB), -8 (Breakout, no plan)
const deals = [
  D(1, 1, 'buy', 'in', 0.01, 3000, 0, 100), D(2, 1, 'sell', 'out', 0.01, 3010, 10, 200),
  D(3, 2, 'sell', 'in', 0.02, 3010, 0, 300), D(4, 2, 'buy', 'out', 0.02, 3012.5, -5, 400),
  D(5, 3, 'buy', 'in', 0.01, 3000, 0, 500), D(6, 3, 'sell', 'out', 0.01, 3020, 20, 600),
  D(7, 4, 'buy', 'in', 0.01, 3000, 0, 700), D(8, 4, 'sell', 'out', 0.01, 2992, -8, 800),
];
const trades = J.trades(deals);
const notes = {
  1: { setups: ['OB'], mistakes: [], followed: true, emoBefore: 'calm', rating: 5 },
  2: { setups: ['Breakout'], mistakes: ['early'], followed: false, emoBefore: 'fomo', rating: 1 },
  3: { setups: ['OB', 'Liquidity sweep'], mistakes: [], followed: true, emoBefore: 'calm', rating: 4 },
  4: { setups: ['Breakout'], mistakes: ['chased'], followed: false, emoBefore: 'fomo', rating: 2 },
};
const plans = { 1: { pos: 1, s: 'XAUUSD', side: 'buy', vol: 0.01, openPrice: 3000, sl: 2995, tp: 0, seen: 100 },
  2: { pos: 2, s: 'XAUUSD', side: 'sell', vol: 0.02, openPrice: 3010, sl: 3015, tp: 0, seen: 300 },
  4: { pos: 4, s: 'XAUUSD', side: 'buy', vol: 0.01, openPrice: 3000, sl: 0, tp: 0, seen: 700 } };

test('R multiple from the plan: buy +10 points with 5 risk = 2R; sell −2.5 with 5 risk = −0.5R; no SL = null', () => {
  const t = (p) => trades.find((x) => x.pos === p);
  assert.equal(I.rMultiple(t(1), plans[1]), 2);
  assert.equal(I.rMultiple(t(2), plans[2]), -0.5);
  assert.equal(I.rMultiple(t(4), plans[4]), null);
  assert.equal(I.rMultiple(t(3), undefined), null);
});

test('insights: per setup, emotion, mistake, followed plan; best/worst setup; small-sample flag', () => {
  const r = I.insights(trades, notes, plans);
  assert.equal(r.total, 4); assert.equal(r.annotated, 4);
  const ob = r.bySetup.find((g) => g.key === 'OB'), br = r.bySetup.find((g) => g.key === 'Breakout');
  assert.deepEqual([ob.n, ob.net, ob.winRate, ob.pf], [2, 30, 1, Infinity]);
  assert.deepEqual([br.n, br.net, br.wins, br.losses, br.pf], [2, -13, 0, 2, 0]);
  assert.equal(ob.exp, 15); assert.equal(br.exp, -6.5);   // expectancy = net per trade
  assert.equal(ob.avgR, 2);              // only trade 1 has a plan with SL
  assert.equal(ob.small, true);           // n < 10
  assert.equal(r.best.key, 'OB'); assert.equal(r.worst.key, 'Breakout');
  assert.equal(r.byEmotion.find((g) => g.key === 'fomo').label, 'FOMO');
  assert.equal(r.byPlan.find((g) => g.key === 'yes').net, 30);
  assert.equal(r.byPlan.find((g) => g.key === 'no').net, -13);
  assert.equal(r.byMistake.find((g) => g.key === 'early').label, 'เข้าเร็วไป');
  assert.equal(r.noSl.n, 1); assert.equal(r.noSl.net, -8);
  assert.equal(r.avgR, 0.75);            // (2 + −0.5) / 2
});

test('normalize: trims, dedupes, clamps rating, empty → null', () => {
  assert.equal(I.normalize({ setups: [], mistakes: [] }), null);
  const n = I.normalize({ setups: ['OB', 'OB', ' FVG '], mistakes: [], rating: 9, reason: '  เข้าที่ OB  ', followed: 'x' }, 123);
  assert.deepEqual(n.setups, ['OB', 'FVG']); assert.equal(n.rating, 5); assert.equal(n.reason, 'เข้าที่ OB'); assert.equal(n.followed, null); assert.equal(n.updated, 123);
});

test('trackPositions: records the plan, reports opened/closed, flags SL moved away (not trailing)', () => {
  const p0 = [{ ticket: 9, s: 'XAUUSD', side: 'buy', vol: 0.02, open: 3000, sl: 2990, tp: 3030 }];
  const a = I.trackPositions({}, p0, 100, true);
  assert.equal(a.opened.length, 0, 'first snapshot after connect is not a new entry');
  assert.equal(a.open[9].sl, 2990);
  const b = I.trackPositions(a.open, [{ ...p0[0], sl: 2995 }], 110);           // trailing up: fine
  assert.equal(b.open[9].slMoved, undefined); assert.equal(b.open[9].sl, 2990, 'plan keeps the first SL');
  const c = I.trackPositions(b.open, [{ ...p0[0], sl: 2980 }], 120);           // moved away: risk grew
  assert.equal(c.open[9].slMoved, true);
  const d = I.trackPositions(c.open, [{ ticket: 10, s: 'EURUSD', side: 'sell', vol: 0.1, open: 1.1, sl: 0, tp: 0 }], 130);
  assert.deepEqual(d.opened.map((x) => x.pos), [10]); assert.deepEqual(d.closed.map((x) => x.pos), [9]);
});

test('CSV includes plan and annotations', () => {
  const csv = I.csvWithNotes(trades, notes, plans).split('\n');
  assert.match(csv[0], /plan_sl,plan_tp,r_multiple,setups,reason,emotion_before/);
  const row1 = csv.find((l) => l.startsWith('1,'));
  assert.match(row1, /,2995,,2,OB,,calm,,yes,,5,$/);
});

test('sample notes are deterministic and produce insights', () => {
  const s = J.sample(7, 1_790_000_000), ts = J.trades(s.deals);
  const a = I.sampleNotes(ts), b = I.sampleNotes(ts);
  assert.deepEqual(a, b);
  const r = I.insights(ts, a.notes, a.plans);
  assert.ok(r.annotated > 20 && r.bySetup.length >= 4 && r.best && r.avgR != null);
});
