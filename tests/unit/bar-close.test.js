// src/core/bar-close.ts — candle countdown: next bar close per timeframe, broker day boundary, weekend / no ticks.
const { test } = require('node:test');
const assert = require('node:assert');
const B = require('../../gen/bar-close.js');

const T = (s) => Date.parse(s) / 1000;          // ISO (UTC) → UNIX seconds
const H = 3600, OFF2 = 2 * H, OFF3 = 3 * H;     // typical broker servers: GMT+2 (winter) / GMT+3 (summer)

test('timeframe labels and seconds', () => {
  assert.equal(B.tfSeconds('M1'), 60); assert.equal(B.tfSeconds('M15'), 900); assert.equal(B.tfSeconds('H4'), 14400);
  assert.equal(B.tfSeconds('1H'), 3600); assert.equal(B.tfSeconds('D1'), 86400); assert.equal(B.tfSeconds('W1'), 604800);
  assert.equal(B.tfSeconds('MN'), B.MN_SEC); assert.equal(B.tfSeconds(300), 300); assert.equal(B.tfSeconds('X9'), null);
  assert.deepEqual([60, 14400, 86400, 604800, B.MN_SEC].map(B.tfKind), ['fixed', 'fixed', 'day', 'week', 'month']);
});

test('M1 … H4: fixed periods', () => {
  const open = T('2026-11-25T10:00:00Z');   // Wednesday
  for (const [tf, sec] of [['M1', 60], ['M5', 300], ['M15', 900], ['M30', 1800], ['H1', 3600], ['H4', 14400]]) {
    assert.equal(B.nextBarClose(tf, open), open + sec, tf);
    const c = B.barCountdown({ tf, barOpen: open, now: open + 15, lastTick: open + 14 });
    assert.equal(c.closed, false, tf); assert.equal(c.remaining, sec - 15, tf);
  }
  assert.equal(B.barCountdown({ tf: 'M5', barOpen: open, now: open + 15 }).text, '04:45');
  assert.equal(B.barCountdown({ tf: 'H4', barOpen: open, now: open + 15 }).text, '03:59:45');
});

test('D1: broker day boundary from the EA offset', () => {
  // GMT+2 server: the D1 bar of Wed 25 Nov opens at server midnight = Tue 22:00 UTC and closes Wed 22:00 UTC
  const open = T('2026-11-24T22:00:00Z');
  assert.equal(B.nextBarClose('D1', open, OFF2), T('2026-11-25T22:00:00Z'));
  const c = B.barCountdown({ tf: 'D1', barOpen: open, now: T('2026-11-25T20:30:00Z'), offset: OFF2, lastTick: T('2026-11-25T20:29:59Z') });
  assert.equal(c.closed, false); assert.equal(c.text, '01:30:00');
  // a bar time off the boundary (built from ticks) still closes at server midnight
  assert.equal(B.nextBarClose('D1', T('2026-11-25T08:13:00Z'), OFF2), T('2026-11-25T22:00:00Z'));
  // GMT+3 (summer) and a UTC server
  assert.equal(B.nextBarClose('D1', T('2026-06-09T21:00:00Z'), OFF3), T('2026-06-10T21:00:00Z'));
  assert.equal(B.nextBarClose('D1', T('2026-06-10T00:00:00Z'), 0), T('2026-06-11T00:00:00Z'));
});

test('D1: offset derived from the bar times when the EA did not report one', () => {
  const bars = [T('2026-11-22T22:00:00Z'), T('2026-11-23T22:00:00Z'), T('2026-11-24T22:00:00Z')];
  assert.equal(B.deriveServerOffset(bars), OFF2);
  assert.equal(B.deriveServerOffset([T('2026-06-09T21:00:00Z')]), OFF3);
  assert.equal(B.deriveServerOffset([T('2026-06-09T00:00:00Z')]), 0);
  assert.equal(B.deriveServerOffset([T('2026-06-09T05:00:00Z')]), -5 * H);          // GMT−5 server
  assert.equal(B.deriveServerOffset([T('2026-03-01T22:00:00Z'), T('2026-03-29T21:00:00Z'), T('2026-03-30T21:00:00Z')]), OFF3);   // after a DST switch
  assert.equal(B.deriveServerOffset([]), null);
  // barCountdown without an offset uses the bar's own open time
  const c = B.barCountdown({ tf: 'D1', barOpen: bars[2], now: T('2026-11-25T21:00:00Z'), lastTick: T('2026-11-25T21:00:00Z') });
  assert.equal(c.closeAt, T('2026-11-25T22:00:00Z')); assert.equal(c.text, '01:00:00');
});

test('W1: closes at the next Sunday 00:00 server time; long counts as "Xd hh:mm"', () => {
  const open = T('2026-11-21T22:00:00Z');    // Sun 22 Nov 00:00 at GMT+2
  assert.equal(B.nextBarClose('W1', open, OFF2), T('2026-11-28T22:00:00Z'));
  assert.equal(B.nextBarClose('W1', open), T('2026-11-28T22:00:00Z'));          // derived offset
  assert.equal(B.nextBarClose('W1', T('2026-11-25T09:00:00Z'), OFF2), T('2026-11-28T22:00:00Z'));   // mid-week bar time
  const c = B.barCountdown({ tf: 'W1', barOpen: open, now: T('2026-11-24T10:15:00Z'), offset: OFF2, lastTick: T('2026-11-24T10:15:00Z') });
  assert.equal(c.closed, false); assert.equal(c.text, '4d 11:45');
});

test('MN: calendar months (30/31 days, February, year end)', () => {
  assert.equal(B.nextBarClose('MN', T('2026-10-31T22:00:00Z'), OFF2), T('2026-11-30T22:00:00Z'));   // Nov, 30 days
  assert.equal(B.nextBarClose('MN', T('2026-11-30T22:00:00Z'), OFF2), T('2026-12-31T22:00:00Z'));   // Dec, 31 days
  assert.equal(B.nextBarClose('MN', T('2026-12-31T22:00:00Z'), OFF2), T('2027-01-31T22:00:00Z'));   // into the next year
  assert.equal(B.nextBarClose('MN', T('2028-02-01T00:00:00Z'), 0), T('2028-03-01T00:00:00Z'));      // leap February
  assert.equal(B.nextBarClose('MN', T('2026-10-31T22:00:00Z')), T('2026-11-30T22:00:00Z'));          // derived offset
});

test('format: mm:ss, hh:mm:ss, Xd hh:mm', () => {
  assert.equal(B.formatCountdown(0), '00:00'); assert.equal(B.formatCountdown(59.9), '00:59');
  assert.equal(B.formatCountdown(754), '12:34'); assert.equal(B.formatCountdown(3600), '01:00:00');
  assert.equal(B.formatCountdown(86399), '23:59:59'); assert.equal(B.formatCountdown(86400 * 2 + 3 * H + 60 * 7), '2d 03:07');
  assert.equal(B.formatCountdown(-5), '00:00');
});

test('weekend: "ตลาดปิด" instead of a negative count', () => {
  // last H1 bar of Friday 27 Nov (GMT+2 server: 23:00 server = 21:00 UTC), now Saturday noon
  const open = T('2026-11-27T21:00:00Z'), now = T('2026-11-28T12:00:00Z');
  const c = B.barCountdown({ tf: 'H1', barOpen: open, now, offset: OFF2, lastTick: T('2026-11-27T21:59:58Z') });
  assert.equal(c.closed, true); assert.equal(c.reason, 'weekend'); assert.equal(c.text, 'ตลาดปิด'); assert.equal(c.text, B.CLOSED_TEXT); assert.equal(c.remaining, 0);
  // no tick time known: the expired bar alone says closed
  const c2 = B.barCountdown({ tf: 'M15', barOpen: T('2026-11-27T21:45:00Z'), now, offset: OFF2 });
  assert.ok(c2.closed && c2.reason === 'weekend' && c2.text === 'ตลาดปิด');
  // W1 on Saturday with the last tick on Friday: closed although the week bar has not ended
  const c3 = B.barCountdown({ tf: 'W1', barOpen: T('2026-11-21T22:00:00Z'), now, offset: OFF2, lastTick: T('2026-11-27T21:59:58Z') });
  assert.ok(c3.closed && c3.reason === 'weekend');
  assert.ok(B.isWeekend(now, OFF2) && !B.isWeekend(T('2026-11-25T12:00:00Z'), OFF2));
  // crypto keeps ticking on the weekend → still counting
  const c4 = B.barCountdown({ tf: 'H1', barOpen: T('2026-11-28T11:00:00Z'), now: T('2026-11-28T11:20:00Z'), lastTick: T('2026-11-28T11:19:59Z') });
  assert.ok(!c4.closed && c4.text === '40:00');
});

test('no ticks on a weekday: closed; a quiet minute rolls on to the next bar', () => {
  const open = T('2026-11-25T10:00:00Z');
  const stale = B.barCountdown({ tf: 'M5', barOpen: open, now: open + 60 * 30, lastTick: open + 30 });
  assert.ok(stale.closed && stale.reason === 'stale' && stale.text === 'ตลาดปิด');
  // bar expired 20 s ago, ticks still arriving but no new bar yet → count the following bar, never negative
  const roll = B.barCountdown({ tf: 'M1', barOpen: open, now: open + 80, lastTick: open + 79 });
  assert.ok(!roll.closed); assert.equal(roll.closeAt, open + 120); assert.equal(roll.text, '00:40');
  const dRoll = B.barCountdown({ tf: 'D1', barOpen: T('2026-11-24T22:00:00Z'), now: T('2026-11-25T22:00:30Z'), offset: OFF2, lastTick: T('2026-11-25T22:00:29Z') });
  assert.equal(dRoll.closeAt, T('2026-11-26T22:00:00Z'));
  assert.ok(B.barCountdown({ tf: 'M1', barOpen: open, now: open + 30, lastTick: open + 30, staleSec: 5 }).closed === false);
  assert.ok(B.barCountdown({ tf: 'bad', barOpen: open, now: open }).closed);
});
