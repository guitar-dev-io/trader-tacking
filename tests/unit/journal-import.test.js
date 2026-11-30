const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createJournal, importHistory, stopAfter, newStopState, openingDeposit, balanceBefore } = require('../../gen/main/journal-store.js');

const DAY = 86400, NOW = 1795680000;
const dep = (ticket, time, profit) => ({ ticket, pos: 0, s: '', side: 'balance', entry: 'in', vol: 0, price: 0, profit, commission: 0, swap: 0, time });
const trade = (ticket, time, profit) => ({ ticket, pos: ticket, s: 'XAUUSD', side: 'sell', entry: 'out', vol: 0.01, price: 3000, profit, commission: -0.1, swap: 0, time });
/** fake EA: deals in [from, to), at most `cap` per answer (like the EA's 2000) */
function fakeEA(all, { cap = 2000, fail } = {}) {
  const calls = [];
  return { calls, fetch: async (a, b) => { calls.push([a, b]); if (fail && fail(a, b)) throw new Error('timeout'); return all.filter((x) => x.time >= a && (!b || x.time < b)).sort((x, y) => x.time - y.time).slice(0, cap); } };
}
function run(all, o = {}) {
  const ea = fakeEA(all, o), store = new Map();
  let cancel = false;
  const p = importHistory({
    fetch: ea.fetch, now: NOW, until: o.until, emptyStop: o.emptyStop,
    merge: (ds) => { let n = 0; for (const d of ds) { if (!store.has(d.ticket)) n++; store.set(d.ticket, { ...store.get(d.ticket), ...d }); } return n; },
    all: () => [...store.values()], balance: () => (o.balance === undefined ? null : o.balance),
    cancelled: () => cancel || (o.cancelAfter != null && ea.calls.length >= o.cancelAfter),
  });
  return { p, ea, store, cancel: () => { cancel = true; } };
}

test('stopAfter: 3 empty windows in a row', () => {
  const st = newStopState(), o = { start: NOW, limit: NOW - 20 * 365 * DAY };
  assert.equal(stopAfter([], st, o), null);
  assert.equal(stopAfter([], st, o), null);
  assert.equal(stopAfter([trade(1, NOW - 5, 1)], st, o), null, 'a non-empty window resets the count');
  assert.equal(st.empty, 0);
  assert.equal(stopAfter([], st, o), null); assert.equal(stopAfter([], st, o), null);
  assert.equal(stopAfter([], st, o), 'empty');
});

test('stopAfter: first deposit — balance rebuilt to ~0 stops at once, a top-up does not', () => {
  const o = { start: NOW - 100 * DAY, limit: NOW - 20 * 365 * DAY };
  const first = dep(1, NOW - 100 * DAY, 1000), t = trade(2, NOW - 90 * DAY, 50);   // net 49.9 → balance 1049.9
  assert.equal(openingDeposit([t, first]).ticket, 1);
  assert.ok(Math.abs(balanceBefore(first, [first, t], 1049.9)) < 1e-9);
  assert.equal(stopAfter([first, t], newStopState(), { ...o, all: [first, t], balanceNow: 1049.9 }), 'first-deposit');
  // same window, but the balance says there was money before → a top-up: keep going
  assert.equal(stopAfter([first, t], newStopState(), { ...o, all: [first, t], balanceNow: 1549.9 }), null);
  // a trade before the deposit in the window → not an opening deposit
  assert.equal(openingDeposit([trade(3, NOW - 101 * DAY, 1), first]), null);
  // balance unknown: an opening deposit followed by an empty window
  const st = newStopState();
  assert.equal(stopAfter([first, t], st, o), null);
  assert.equal(st.depositAt, first.time);
  assert.equal(stopAfter([], st, o), 'first-deposit');
});

test('stopAfter: 20 years back', () => {
  const limit = NOW - 20 * 365.25 * DAY;
  assert.equal(stopAfter([trade(1, limit + 5, 1)], newStopState(), { start: limit, limit }), 'max-years');
  assert.equal(stopAfter([trade(1, limit + 5, 1)], newStopState(), { start: limit + DAY, limit }), null);
});

test('importHistory: pages back one month per request and stops after 3 empty windows', async () => {
  const all = [trade(1, NOW - 10 * DAY, 1), trade(2, NOW - 70 * DAY, 2), trade(3, NOW - 150 * DAY, 3), trade(4, NOW - 300 * DAY, 4)];
  const { p, ea, store } = run(all);
  const r = await p;
  assert.equal(r.reason, 'empty'); assert.equal(r.state, 'done');
  assert.equal(store.size, 3, 'the deal 300 days back is after 3 empty months'); assert.equal(r.added, 3);
  assert.ok(ea.calls.every(([a, b]) => b - a <= 31 * DAY), 'one month per request');
  for (let i = 1; i < ea.calls.length; i++) assert.equal(ea.calls[i][1], ea.calls[i - 1][0], 'contiguous windows');
  // the deal 150 days back is in window 5; windows 6, 7, 8 are empty → 8 requests
  assert.equal(ea.calls.length, 8);
});

test('importHistory: stops at the first balance deposit (balance known)', async () => {
  // an older account (deals 2 years before the first deposit can't exist: nothing before it), a top-up 100 days back
  // that opens its window (the balance check says it is not the first), trades every 60 days in between
  const all = [dep(1, NOW - 400 * DAY, 500), dep(3, NOW - 100 * DAY, 300)];
  for (const d of [380, 320, 260, 200, 140, 60, 5]) all.push(trade(10 + d, NOW - d * DAY, 2));
  const bal = 500 + 300 + 7 * 1.9;
  const { p, ea } = run(all, { balance: bal });
  const r = await p;
  assert.equal(r.reason, 'first-deposit');
  assert.ok(r.reached <= NOW - 400 * DAY && r.reached > NOW - 400 * DAY - 32 * DAY, 'stopped in the window of the first deposit');
  assert.equal(r.added, 9);
  assert.equal(ea.calls.length, Math.ceil((400 * DAY + 3600) / (31 * DAY)), 'no extra request after the first deposit');
  // balance unknown: the top-up window is followed by a non-empty one, so it goes on to the real first deposit + 1 empty window
  const u = await run(all).p;
  assert.equal(u.reason, 'first-deposit'); assert.equal(u.added, 9);
});

test('importHistory: 20-year limit, cancel keeps what was fetched, EA cap splits a full month', async () => {
  // one deal every 200 days for 25 years: never 3 empty months in a row? (200 days ≈ 6.5 windows → would stop on empty)
  // so use a deal every 40 days: at most 1 empty window between deals
  const all = []; for (let i = 1; i <= 25 * 9; i++) all.push(trade(i, NOW - i * 40 * DAY, 1));
  const r = await run(all).p;
  assert.equal(r.reason, 'max-years');
  assert.ok(r.reached <= NOW - 20 * 365 * DAY && r.reached >= NOW - 20 * 366 * DAY, String((NOW - r.reached) / 365.25 / DAY));

  const c = run(all, { cancelAfter: 5 });
  const rc = await c.p;
  assert.equal(rc.reason, 'cancelled'); assert.equal(rc.state, 'cancelled');
  assert.ok(c.store.size > 0 && c.store.size < 10, String(c.store.size));

  const dense = []; for (let i = 0; i < 2500; i++) dense.push(trade(10000 + i, NOW - 1000 - i * 600, 1));   // 2500 deals in ~17 days
  const rd = await run(dense, { cap: 2000 }).p;
  assert.equal(rd.added, 2500, 'nothing lost to the EA cap');
});

test('importHistory: an EA request failing twice stops with error, a single failure is retried', async () => {
  let n = 0;
  const all = [trade(1, NOW - 10 * DAY, 1)];
  const once = await run(all, { fail: () => n++ === 0 }).p;
  assert.equal(once.reason, 'empty');
  const r = await run(all, { fail: (a) => a < NOW - 60 * DAY }).p;
  assert.equal(r.reason, 'error'); assert.equal(r.state, 'error');
});

test('journal.importAll: same store, dedupe by ticket, keeps the account field, progress', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jri-'));
  const all = [dep(1, NOW - 900 * DAY, 1000)];
  for (let d = 0; d < 800; d += 3) all.push(trade(100 + d, NOW - d * DAY - 60, 1));
  const mt5 = { connected: () => true, deals: async (from, to) => all.filter((x) => x.time >= from && (!to || x.time < to)) };
  const j = createJournal({ dir, mt5, now: () => NOW, timers: false, accountId: 'a2' });
  j.onConnect({ server: 'Demo-Server', broker: 'Demo', login: 42, caps: ['pos', 'deals', 'balance'] });
  await new Promise((r) => setTimeout(r, 20)); await j.sync();
  const before = j.get().deals.length;
  assert.ok(before > 100 && before < all.length, 'the 365-day backfill does not reach the start');
  const seen = [];
  const r = await j.importAll((p) => seen.push(p));
  const g = j.get();
  assert.equal(g.deals.length, all.length, 'everything since the account was opened');
  assert.equal(new Set(g.deals.map((d) => d.ticket)).size, g.deals.length, 'no duplicates');
  assert.equal(r.added, all.length - before);
  assert.ok(g.deals.every((d) => d.acc === undefined || d.acc === 'a2'), 'account field intact');
  assert.ok(seen.some((p) => p.state === 'running') && seen[seen.length - 1].state === 'done');
  assert.ok(g.from <= NOW - 900 * DAY, 'coverage moved back');
  j.flush();
  const file = fs.readdirSync(dir).find((f) => f.endsWith('.json'));
  const saved = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  assert.equal(saved.deals.length, all.length); assert.ok(saved.fullImport && saved.fullImport.reason);
  // running it again adds nothing
  const r2 = await j.importAll();
  assert.equal(r2.added, 0); assert.equal(j.get().deals.length, all.length);
});

test('journal merge keeps fields the app added (acc) when the EA sends a deal again', () => {
  const J = require('../../gen/journal.js');
  const m = J.merge([{ ...trade(5, NOW, 1), acc: 'a1' }], [trade(5, NOW, 2), trade(6, NOW, 3)]);
  assert.equal(m.added, 1);
  const d5 = m.deals.find((d) => d.ticket === 5);
  assert.equal(d5.acc, 'a1'); assert.equal(d5.profit, 2);
});
