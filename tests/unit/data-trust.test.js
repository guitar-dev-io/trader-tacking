// src/core/data-trust.ts — spread vs median, tick age, market state (EA session or inferred), source label, gaps.
const { test } = require('node:test');
const assert = require('node:assert');
const T = require('../../gen/data-trust.js');

const WED = Date.UTC(2026, 10, 25, 10, 0, 0), SAT = Date.UTC(2026, 10, 28, 10, 0, 0), XMAS = Date.UTC(2026, 11, 25, 10, 0, 0);
const src = { source: 'mt5', nickname: 'บัญชีหลัก' };

test('spread: median of recent samples, wide at N× the median, needs enough samples', () => {
  assert.equal(T.median([3, 1, 2]), 2); assert.equal(T.median([1, 2, 3, 4]), 2.5); assert.equal(T.median([]), null);
  const buf = []; for (let i = 0; i < 400; i++) T.pushSample(buf, 0.2 + (i % 3) * 0.01, 300);
  assert.equal(buf.length, 300);
  const s = T.spreadStatus(0.9, buf);
  assert.ok(s.wide && s.ratio > 4, JSON.stringify(s));
  assert.equal(T.spreadStatus(0.22, buf).wide, false);
  assert.equal(T.spreadStatus(5, [0.2, 0.2]).median, null);           // too few samples: no verdict
});

test('market state: EA session info wins; otherwise inferred from ticks + weekday; crypto 24/7', () => {
  assert.equal(T.marketState({ symbol: 'XAUUSD', now: WED, lastTick: WED - 600e3, session: { open: true } }).state, 'open');
  assert.equal(T.marketState({ symbol: 'XAUUSD', now: WED, lastTick: WED, session: { holiday: true } }).from, 'ea');
  assert.equal(T.marketState({ symbol: 'XAUUSD', now: SAT, lastTick: SAT - 3600e3, session: { open: false } }).state, 'weekend');
  assert.equal(T.marketState({ symbol: 'XAUUSD', now: WED, lastTick: WED - 2000 }).state, 'open');
  assert.equal(T.marketState({ symbol: 'XAUUSD', now: SAT, lastTick: SAT - 20 * 3600e3 }).state, 'weekend');
  assert.equal(T.marketState({ symbol: 'EURUSD', now: XMAS, lastTick: XMAS - 3600e3 }).state, 'holiday');
  assert.equal(T.marketState({ symbol: 'XAUUSD', now: WED, lastTick: WED - 30 * 60e3 }).state, 'closed');
  assert.equal(T.marketState({ symbol: 'XAUUSD', now: WED, lastTick: WED - 60e3 }).state, 'open');      // quiet, not yet closed
  assert.equal(T.marketState({ symbol: 'BTCUSD', now: SAT, lastTick: SAT - 1000 }).state, 'open');
  assert.equal(T.marketState({ symbol: 'BTCUSD', now: SAT, lastTick: SAT - 3600e3 }).state, 'unknown');
});

test('trust: live only when open + fresh; stale / closed / replay produce a note for analysis and alerts', () => {
  const ok = T.assess({ symbol: 'XAUUSD', now: WED, lastTick: WED - 1500, quoteTime: WED - 1700, spread: 0.2, spreads: Array(30).fill(0.2), src });
  assert.equal(ok.live, true); assert.equal(ok.level, 'ok'); assert.equal(ok.latencyMs, 200); assert.equal(ok.source, 'MT5 · บัญชีหลัก');
  assert.equal(T.trustNote(ok), null);
  const stale = T.assess({ symbol: 'XAUUSD', now: WED, lastTick: WED - 120e3, src });
  assert.equal(stale.live, false); assert.equal(stale.stale, true); assert.match(T.trustNote(stale), /ข้อมูลไม่สด.*2 นาที/);
  const wk = T.assess({ symbol: 'XAUUSD', now: SAT, lastTick: SAT - 20 * 3600e3, src });
  assert.equal(wk.state, 'weekend'); assert.match(T.trustNote(wk), /ปิดเสาร์–อาทิตย์.*ไม่ใช่ราคาสด/);
  const wide = T.assess({ symbol: 'XAUUSD', now: WED, lastTick: WED - 500, spread: 1, spreads: Array(30).fill(0.2), src });
  assert.equal(wide.level, 'warn'); assert.ok(wide.warnings.some((w) => /สเปรดกว้าง/.test(w)));
  assert.equal(T.assess({ symbol: 'XAUUSD', now: WED, lastTick: WED, replay: true, src }).live, false);
  assert.equal(T.assess({ symbol: 'XAUUSD', now: WED, lastTick: null, src }).live, false);
});

test('source labels: MT5 nickname / broker, Binance demo, VCG on mobile', () => {
  assert.equal(T.sourceLabel({ source: 'mt5', broker: 'Exness', login: 123 }), 'MT5 · Exness #123');
  assert.equal(T.sourceLabel({ source: 'mt5' }), 'MT5');
  assert.equal(T.sourceLabel({ source: 'demo' }), 'Binance (เดโม)');
  assert.equal(T.sourceLabel({ source: 'vcg' }), 'VCG (มือถือ)');
});

test('gaps: missing bars are marked, weekend / daily break / crypto continuity are not', () => {
  const H = 3600, wedT = WED / 1000;
  const t = []; for (let i = 0; i < 10; i++) t.push(wedT + i * H);
  const holed = [...t.slice(0, 3), ...t.slice(6)];                  // 3 missing hours on a Wednesday morning
  assert.deepEqual(T.findGaps(holed, H, 'XAUUSD'), [{ from: wedT + 2 * H, to: wedT + 6 * H, missing: 3 }]);
  // Friday 20:00 → Sunday 22:00 UTC (weekend close) is not a gap for FX, but is one for crypto
  const fri = Date.UTC(2026, 10, 27, 20, 0, 0) / 1000, sun = Date.UTC(2026, 10, 29, 22, 0, 0) / 1000;
  assert.deepEqual(T.findGaps([fri, sun], H, 'EURUSD'), []);
  assert.equal(T.findGaps([fri, sun], H, 'BTCUSD')[0].missing, 49);
  // the 21:00–22:00 UTC daily break is not a gap
  const b20 = Date.UTC(2026, 10, 25, 20, 0, 0) / 1000;
  assert.deepEqual(T.findGaps([b20, b20 + 2 * H], H, 'XAUUSD'), []);
  // timezone offset: chart times shifted by +7h give the same answer
  assert.equal(T.findGaps(holed.map((x) => x + 7 * H), H, 'XAUUSD', { offset: 7 * H })[0].missing, 3);
  // daily bars skip Saturday/Sunday
  const D = 86400, mon = Date.UTC(2026, 10, 23) / 1000;
  assert.deepEqual(T.findGaps([mon + 4 * D, mon + 7 * D], D, 'XAUUSD'), []);       // Fri → Mon
  assert.equal(T.findGaps([mon, mon + 3 * D], D, 'XAUUSD')[0].missing, 2);       // Mon → Thu
});
