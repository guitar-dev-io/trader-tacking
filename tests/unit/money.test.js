// src/core/money.ts — money of the user's own MT5 positions (read-only display math).
const { test } = require('node:test');
const assert = require('node:assert');
const M = require('../../gen/money.js');
const near = (a, b, eps = 0.005) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('XAUUSD SELL 0.02 @3575.35, SL 3585.00 → −$19.30 at SL (contract 100 oz)', () => {
  const p = { s: 'XAUUSDbrex.', side: 'sell', vol: 0.02, open: 3575.35, sl: 3585.0, tp: 0, price: 3575.35, profit: 0, swap: 0 };
  near(M.valuePerUnit(p), 100);
  near(M.riskAtSL(p), -19.3);
  assert.equal(M.rewardAtTP(p), null);
  assert.equal(M.fmtMoney(M.riskAtSL(p), 'USD'), '−$19.30');
});
test('value per unit: EA tick value wins, then live profit, then contract size', () => {
  const base = { s: 'XAUUSD', side: 'buy', vol: 0.1, open: 2000, price: 2010, profit: 99, swap: 0 };
  near(M.valuePerUnit({ ...base, tv: 1, tsz: 0.01 }), 100);            // EA: $1 per 0.01 per lot
  near(M.valuePerUnit(base), 99);                                      // from profit: 99 / (10 × 0.1)
  near(M.valuePerUnit({ ...base, price: 2000, profit: 0 }), 100);      // fallback: 100 oz × USD quote
  assert.equal(M.valuePerUnit({ s: 'EURJPY', side: 'buy', vol: 1, open: 160, price: 160, profit: 0 }), null);   // needs a JPY→USD rate
  near(M.valuePerUnit({ s: 'EURJPY', side: 'buy', vol: 1, open: 160, price: 160, profit: 0 }, 1 / 150), 100000 / 150);
});
test('forex: EURUSD BUY 0.50 @1.08500, SL 1.08300 (20 pips) → −$100, TP 1.09000 → +$250', () => {
  const p = { s: 'EURUSD.m', side: 'buy', vol: 0.5, open: 1.085, sl: 1.083, tp: 1.09, price: 1.085, profit: 0 };
  near(M.riskAtSL(p), -100); near(M.rewardAtTP(p), 250);
  assert.equal(M.points(1.085, 1.083, 5), 200);
});
test('cent accounts: USC detection, formatting and USD equivalent', () => {
  assert.ok(M.isCentCurrency('USC') && M.isCentCurrency('USc') && M.isCentCurrency('US cent'));
  assert.ok(!M.isCentCurrency('USD') && !M.isCentCurrency('EUR'));
  assert.equal(M.fmtMoney(-1930, 'USC'), '−1,930.00 USC');
  assert.equal(M.usdEquivalent(-1930, 'USC'), '≈ −$19.30');
  assert.equal(M.fmtMoneyFull(1234.5, 'USC'), '+1,234.50 USC (≈ +$12.35)');
  assert.equal(M.usdEquivalent(10, 'USD'), '');
  assert.equal(M.fmtMoney(1234567.891, 'USD', { sign: false }), '$1,234,567.89');
});
test('missing data never produces NaN/undefined', () => {
  assert.equal(M.fmtMoney(undefined), '—'); assert.equal(M.fmtMoney(NaN, 'USD'), '—'); assert.equal(M.fmtMoney(null, 'USD'), '—');
  const t = M.accountTotals(undefined, [{ s: 'XAUUSD', side: 'buy', vol: 0.01, open: 2000 }]);
  assert.equal(t.currency, 'USD'); assert.equal(t.balance, null); assert.equal(t.riskPct, null); assert.equal(t.marginLevel, null);
  assert.equal(t.noSL, 1); assert.equal(t.floating, 0);
  assert.equal(M.pnlAt({ s: 'X', side: 'buy', vol: 0, open: 1 }, 2), null);
});
test('aggregate: break-even of several positions (incl. hedge) and totals', () => {
  const a = M.aggregate([{ s: 'XAUUSD', side: 'buy', vol: 0.02, open: 2000, profit: 4, swap: -0.5 }, { s: 'XAUUSD', side: 'buy', vol: 0.01, open: 2006, profit: -1, swap: 0 }]);
  assert.equal(a.lots, 0.03); assert.equal(a.side, 'buy'); near(a.be, 2002); near(a.floating, 2.5);
  const h = M.aggregate([{ s: 'X', side: 'buy', vol: 0.02, open: 2000 }, { s: 'X', side: 'sell', vol: 0.01, open: 2010 }]);
  assert.equal(h.netLots, 0.01); assert.equal(h.side, 'buy'); near(h.be, 1990);   // 0.02×(P−2000) = 0.01×(P−2010) → P = 1990
  assert.equal(M.aggregate([{ s: 'X', side: 'buy', vol: 0.01, open: 1 }, { s: 'X', side: 'sell', vol: 0.01, open: 2 }]).be, null);
});
test('account totals: risk/reward at SL/TP, % of balance, margin level, positions without SL', () => {
  const acct = { currency: 'USD', balance: 1000, equity: 990, margin: 50, free: 940 };
  const t = M.accountTotals(acct, [
    { s: 'XAUUSD', side: 'sell', vol: 0.02, open: 3575.35, sl: 3585, tp: 3560, price: 3575.35, profit: 0, swap: 0 },
    { s: 'XAUUSD', side: 'buy', vol: 0.01, open: 3570, sl: 0, tp: 0, price: 3570, profit: 0, swap: 0 },
  ]);
  near(t.risk, -19.3); near(t.riskPct, -1.93); near(t.reward, 30.7); assert.equal(t.noSL, 1); assert.equal(t.noTP, 1);
  near(t.marginLevel, 1980);
});
test('realized P/L excludes deposits and counts commissions', () => {
  const deals = [
    { side: 'balance', entry: 'in', profit: 500, commission: 0, swap: 0, time: 10 },
    { side: 'buy', entry: 'in', profit: 0, commission: -0.7, swap: 0, time: 20 },
    { side: 'sell', entry: 'out', profit: 12, commission: -0.7, swap: -0.1, time: 30 },
    { side: 'sell', entry: 'out', profit: 5, commission: 0, swap: 0, time: 100 },
  ];
  near(M.realized(deals), 15.5); near(M.realized(deals, 0, 50), 10.5);
});
test('formatting: signs, zero, percent, class', () => {
  assert.equal(M.fmtMoney(3.3, 'USD'), '+$3.30'); assert.equal(M.fmtMoney(0, 'USD'), '$0.00'); assert.equal(M.fmtMoney(-0.001, 'USD'), '$0.00');
  assert.equal(M.fmtMoney(5, 'EUR'), '+5.00 EUR'); assert.equal(M.fmtPct(-1.934), '−1.9%'); assert.equal(M.signCls(-2), 'down'); assert.equal(M.signCls(0.001), '');
});
// broker credit / bonus: part of equity, not of balance, never in % of balance
test('credit: zero credit changes nothing, non-zero credit is shown but keeps % on balance', () => {
  const pos = [{ s: 'XAUUSD', side: 'buy', vol: 0.1, open: 100, sl: 90, tp: 0, price: 100, profit: 0, swap: 0 }];
  const base = M.accountTotals({ currency: 'USD', balance: 1000, equity: 1000, margin: 50, free: 950 }, pos);
  const zero = M.accountTotals({ currency: 'USD', balance: 1000, equity: 1000, margin: 50, free: 950, credit: 0 }, pos);
  const bonus = M.accountTotals({ currency: 'USD', balance: 1000, equity: 1300, margin: 50, free: 1250, credit: 300 }, pos);
  assert.equal(base.credit, 0); assert.deepEqual(zero, base);
  assert.equal(bonus.credit, 300); near(bonus.riskPct, base.riskPct); near(bonus.risk, base.risk);
  near(bonus.marginLevel, 2600);
  assert.equal(M.creditOf({ credit: 'x' }), 0); assert.equal(M.creditOf(null), 0); assert.equal(M.creditOf({ credit: -50 }), -50);
  near(M.realEquity({ balance: 1000, equity: 1290, credit: 300 }), 990); assert.equal(M.realEquity({ equity: 5 }), 5); assert.equal(M.realEquity({}), null);
});
test('credit: totals over accounts (USC converted) and missing credit = 0', () => {
  const t = M.combineAccounts([{ currency: 'USD', balance: 100, equity: 130, credit: 30 }, { currency: 'USC', balance: 10000, equity: 10000, credit: 5000 }, { currency: 'USD', balance: 1, equity: 1 }]);
  assert.equal(t.length, 1); near(t[0].credit, 80); assert.equal(t[0].accounts, 3);
  assert.equal('credit' in M.combineAccounts([{ currency: 'EUR', balance: 5, equity: 5 }])[0], false);
});
