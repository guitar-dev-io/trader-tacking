// src/core/backtest-stats.ts + the trade lists of analysis.ts / bounce.ts: honest back-test numbers and NO look-ahead.
const { test } = require('node:test');
const assert = require('node:assert');
const BT = require('../../gen/backtest-stats.js');
const AN = require('../../gen/analysis.js');
const BOUNCE = require('../../gen/bounce.js');
const { series } = require('./helpers');
const near = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('Wilson 95% interval: textbook values, edges, small-sample flag in the text', () => {
  const w = BT.wilson(8, 10); near(w.lo, 0.4902); near(w.hi, 0.9433);
  const z = BT.wilson(0, 10); assert.equal(z.lo, 0); near(z.hi, 0.2775);
  assert.equal(BT.wilson(0, 0), null);
  assert.match(BT.wrText(8, 10), /^80% \(n=10, 95% CI 49%–94%\) · ตัวอย่างน้อย เชื่อถือได้ต่ำ$/);
  assert.equal(/ตัวอย่างน้อย/.test(BT.wrText(30, 60)), false);
  assert.deepEqual(BT.wrCell(3, 4).small, true);
});

test('summary: expectancy, profit factor, max consecutive losses, max drawdown in R', () => {
  const s = BT.summarize([2, -1, -1, -1, 2, 2, -1, 0.5]);
  assert.equal(s.n, 8); assert.equal(s.wins, 4); near(s.expectancy, 2.5 / 8); near(s.profitFactor, 6.5 / 4);
  assert.equal(s.maxConsecLosses, 3); near(s.maxDrawdown, 3); assert.equal(s.small, true);
  assert.equal(BT.summarize([1, 1]).profitFactor, Infinity);
  assert.equal(BT.summarize([]).expectancy, null);
});

test('costs: spread + commission + 2× slippage in price, turned into R per trade; results before and after', () => {
  const c = { spread: 0.3, commission: 0.1, slippage: 0.05 };
  near(BT.costPrice(c), 0.5);
  near(BT.netR({ r: 2, risk: 5 }, c), 1.9);
  const tr = Array.from({ length: 40 }, (_, i) => ({ confirm: i, entryIdx: i * 10 + 1, exitIdx: i * 10 + 5, dir: 1, entry: 100, sl: 99, risk: 1, r: i % 2 ? 2 : -1, res: i % 2 ? 'win' : 'loss', key: 'ob' }));
  const h = BT.honest(tr, 400, c);
  near(h.all.gross.expectancy, 0.5); near(h.all.net.expectancy, 0); near(h.costR, 0.5);
  assert.equal(h.all.gross.n, 40); assert.equal(h.is.gross.n + h.oos.gross.n, 40);
  assert.equal(h.is.gross.n, 28);                                 // trades entered in the first 70% of the 400 bars
  assert.equal(BT.summaryPayload(h).afterCosts.n, 40); assert.match(BT.summaryPayload(h).disclaimer, /ไม่ได้รับประกัน/);
});

test('out-of-sample: a big in-sample vs out-of-sample difference is flagged as possible over-fitting', () => {
  const mk = (i, win) => ({ confirm: i, entryIdx: i, exitIdx: i + 1, dir: 1, entry: 1, sl: 0, risk: 1, r: win ? 2 : -1, res: win ? 'win' : 'loss', key: 'x' });
  const good = Array.from({ length: 70 }, (_, i) => mk(i, i % 3 !== 0)), bad = Array.from({ length: 30 }, (_, i) => mk(70 + i, i % 5 === 0));
  const h = BT.honest([...good, ...bad], 100);
  assert.equal(h.overfit.flag, true); assert.ok(h.overfit.why.length >= 1, JSON.stringify(h.overfit));
  const even = Array.from({ length: 100 }, (_, i) => mk(i, i % 2 === 0));
  assert.equal(BT.honest(even, 100).overfit.flag, false);
  assert.equal(BT.honest(even.slice(0, 12), 100).overfit.flag, false); // too few out-of-sample trades: no verdict, says why
});

// ---------------------------------------------------------------- no look-ahead
const opt = { swingLen: 5, rr1: 1, rr2: 2, maxBars: 40 };
function run(c) {
  const A = AN.analyze(c, opt), B = BOUNCE.find(c, A, { maxBars: 40 });
  return { A, B, sig: BT.signalTrades(A.signals, c.map((x) => x.close), 2, 40), bounce: [...B.trades.buy, ...B.trades.sell] };
}
const key = (t) => JSON.stringify([t.key, t.dir, t.confirm, t.entryIdx, t.exitIdx, +t.entry.toFixed(6), +t.sl.toFixed(6), +t.r.toFixed(6)]);

test('no look-ahead: every trade enters only after the bar that confirmed its zone / setup', () => {
  const c = series(1500, { seed: 11, wave: 60, amp: 2, noise: 9 }), r = run(c);
  assert.ok(r.bounce.length > 30 && r.sig.length > 10, `${r.bounce.length} bounce / ${r.sig.length} signal trades`);
  for (const t of r.bounce) {
    assert.ok(t.entryIdx > t.confirm, `bounce ${t.key}: entered on ${t.entryIdx}, zone confirmed on ${t.confirm}`);
    assert.ok(t.exitIdx >= t.entryIdx);
  }
  for (const s of r.A.signals) {
    assert.ok(s.basis <= s.idx, `signal at ${s.idx} used bar ${s.basis}`);          // entry at the close of the signal bar
    if (s.zoneConf != null) assert.ok(s.zoneConf <= s.idx);
  }
});

test('no look-ahead: changing the future never changes a trade that was already decided', () => {
  const c = series(1500, { seed: 5, wave: 50, amp: 2, noise: 9 }), full = run(c);
  for (const m of [700, 1000, 1300]) {
    // poison every bar from m on: a huge crash, then a squeeze — anything that peeks ahead would change
    const p = c.map((b, i) => (i < m ? b : { time: b.time, open: b.open * 0.5, high: b.high * 1.8, low: b.low * 0.3, close: b.close * (i % 2 ? 0.4 : 1.6) }));
    const pois = run(p), pre = run(c.slice(0, m));
    for (const kind of ['bounce', 'sig']) {
      const want = full[kind].filter((t) => t.exitIdx < m).map(key).sort();
      assert.ok(want.length > 5, `${kind} @${m}: ${want.length} decided trades`);
      assert.deepEqual(pois[kind].filter((t) => t.exitIdx < m).map(key).sort(), want, `${kind} @${m}: poisoned future`);
      assert.deepEqual(pre[kind].map(key).sort(), want, `${kind} @${m}: only the first ${m} bars`);
    }
  }
});

test('bounce stats: the touch bar never counts as a win (its high may come before the fill)', () => {
  // flat, then a bearish bar → impulse up (order block), price comes back down into the block on a bar whose high is
  // far above (+3R) but closes inside: with a conservative fill that bar is not a win
  const c = []; let t = 1.7e9; const bar = (o, h, l, cl) => c.push({ time: (t += 3600), open: o, high: h, low: l, close: cl });
  for (let i = 0; i < 70; i++) bar(100, 100.5, 99.5, 100 + (i % 2 ? 0.1 : -0.1));
  bar(100, 100.2, 99, 99.2); bar(99.3, 102, 99.2, 101.8); bar(101.8, 103.5, 101.7, 103.4); bar(103.4, 105, 103.3, 104.9);
  for (let i = 0; i < 6; i++) bar(104.9, 105.2, 104.5, 104.8);
  bar(104.8, 110, 99.5, 99.8);                                    // the touch bar: wick to 110 and down into the block
  for (let i = 0; i < 50; i++) bar(99.8, 100, 99.4, 99.7);
  const A = AN.analyze(c, opt), B = BOUNCE.find(c, A, { maxBars: 40 });
  const ob = B.trades.buy.filter((x) => x.key === 'ob');
  assert.ok(ob.length >= 1, JSON.stringify(B.trades.buy.map((x) => x.key)));
  for (const x of ob) assert.notEqual(x.res, 'win');
});
