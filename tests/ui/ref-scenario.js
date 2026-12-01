// UI scenario: reference prices while MT5 is closed (src/app/ref-feed.ts, opt-in, off by default). Crypto symbols show
// Binance candles on the chart with a badge; gold / forex say there is no reference; reference prices never reach the
// quotes (positions / money / risk / alerts keep the last MT5 data, marked stale); MT5 back → broker candles reload.
// Runs on the desktop window A (still open); leaves it as it found it: opt-in off, XAUUSD, MT5 connected.
module.exports = async function refScenario({ A, check, reqs }) {
  const { js, send, shot } = A;
  const w8 = (ms) => new Promise((r) => setTimeout(r, ms));
  const H = 3600e3, t0 = Math.floor(Date.now() / H) * H, kl = [];
  for (let i = 0; i < 300; i++) { const o = 90000 + Math.sin(i / 9) * 800; kl.push([t0 - (299 - i) * H, String(o), String(o + 150), String(o - 150), String(o + 40)]); }
  globalThis.__klines = kl; globalThis.__refUrl = null;
  // the live stream would go to the real Binance host: a stub records the URL instead (no network in the suite)
  await js(`window.__RealWS = window.WebSocket; window.__refWs = []; window.WebSocket = class { constructor(u) { window.__refWs.push(u); this.readyState = 0; } close() {} }; 1`);
  const down = { connected: false, loggedIn: true, stage: 'connected', symbols: ['XAUUSD', 'BTCUSD'], traySymbol: 'XAUUSD', source: 'mt5', mt5: { connected: false, listening: true, port: 7788, symbols: [] } };
  await js(`PT.S.source = 'mt5'; PT.REF.set(false); 1`); send('status', down); await w8(6000);
  const r0 = JSON.parse(await js(`JSON.stringify({ active: PT.REF.active(), enabled: PT.REF.enabled(), stored: PT.store.get('refWhenClosed', null), map: ['BTCUSD', 'ETHUSDm', 'BTCUSD.x', 'XAUUSD', 'EURUSD'].map((s) => PT.REF.symbol(s)) })`));
  check('reference: off by default (MT5 closed, nothing switches); crypto maps to Binance, gold/forex have none', !r0.active && !r0.enabled && JSON.stringify(r0.map) === JSON.stringify(['BTCUSDT', 'ETHUSDT', 'BTCUSDT', null, null]), r0);
  await js(`PT.openSettings('source'); 1`); await w8(300);
  const tg = JSON.parse(await js(`(() => { const c = document.getElementById('st-ref-closed'); const r = { has: !!c, lbl: c ? c.closest('label').textContent : '', off: c && !c.checked }; c && c.click(); return JSON.stringify(r); })()`));
  await js(`document.getElementById('modal-settings').classList.add('hidden'); 1`); await w8(200);
  check('reference: setting "แสดงราคาอ้างอิงเมื่อ MT5 ปิด", off by default; ticking it turns it on', tg.has && /แสดงราคาอ้างอิงเมื่อ MT5 ปิด/.test(tg.lbl) && tg.off && (await js('PT.REF.enabled()')) === true, tg);
  await js(`PT.REF.go('XAUUSD'); PT.REF.evaluate(); 1`); await w8(6000); await js(`PT.REF.evaluate(); 1`); await w8(300);
  const r1 = JSON.parse(await js(`(() => { const b = document.getElementById('ref-badge'); return JSON.stringify({ active: PT.REF.active(), shown: PT.REF.shown(), text: b && !b.hidden ? b.textContent : '' }); })()`));
  check('reference: gold while MT5 is closed → "ไม่มีราคาอ้างอิงสำหรับ symbol นี้", no reference candles', r1.active && !r1.shown && /ไม่มีราคาอ้างอิงสำหรับ symbol นี้/.test(r1.text), r1);
  const q0 = await js(`JSON.stringify(PT.S.quotes.BTCUSD || null)`);
  await js(`PT.REF.go('BTCUSD'); 1`); await w8(1500);
  const r2 = JSON.parse(await js(`(() => { const b = document.getElementById('ref-badge'), p = document.getElementById('ref-price-badge'), c = PT.S.candles;
    return JSON.stringify({ shown: PT.REF.shown(), badge: b && !b.hidden ? b.textContent : '', pill: p && !p.hidden ? p.textContent : '', n: c.length, last: c.length ? c[c.length - 1].close : null,
      title: PT.main && PT.main.options ? PT.main.options().title : '', quote: JSON.stringify(PT.S.quotes.BTCUSD || null), ws: window.__refWs.slice(-1)[0] || '', stale: !!document.querySelector('#positions-panel .pos-stale[data-stale]'), acct: !!document.querySelector('#positions-panel .pos-acct') }); })()`));
  await shot('reference-btc');
  check('reference: BTCUSD while MT5 is closed shows Binance candles with the badge on the chart, price label and price axis', r2.shown && r2.n === 300 && Math.abs(r2.last - (+kl[299][4])) < 1e-6 && /ราคาอ้างอิง \(Binance\) — ไม่ใช่ราคาโบรกเกอร์/.test(r2.badge) && /ไม่ใช่ราคาโบรกเกอร์/.test(r2.pill) && /อ้างอิง/.test(r2.title || '') && /data-stream\.binance\.vision.*btcusdt@kline_/.test(r2.ws), { ...r2, url: globalThis.__refUrl });
  check('reference: never written into quotes; the orders panel keeps the last MT5 data, marked stale', r2.quote === q0 && /BTCUSDT/.test(globalThis.__refUrl || '') && r2.acct && r2.stale, { q0, q: r2.quote, acct: r2.acct, stale: r2.stale });
  reqs.length = 0;
  send('status', { ...down, connected: true, mt5: { connected: true, listening: true, port: 7788, broker: 'Test', symbols: ['XAUUSD', 'BTCUSD'] } }); await w8(800);
  const r3 = JSON.parse(await js(`(() => { const b = document.getElementById('ref-badge'); return JSON.stringify({ active: PT.REF.active(), shown: PT.REF.shown(), badge: !!b && !b.hidden, pending: PT.S.pendingHistory }); })()`));
  check('reference: MT5 back → switches back and reloads the broker candles', !r3.active && !r3.shown && !r3.badge && r3.pending && reqs.some((o) => o.symbol === 'BTCUSD'), { ...r3, reqs: reqs.map((o) => o.symbol) });
  // leave it as the next checks expect: opt-in off, XAUUSD, MT5 connected, the real WebSocket back
  await js(`PT.REF.set(false); PT.REF.go('XAUUSD'); window.WebSocket = window.__RealWS; PT.SETUP && PT.SETUP.close(); 1`);   // the MT5 guide may have opened while MT5 was down
  send('status', { connected: true, loggedIn: true, stage: 'connected', symbols: ['XAUUSD'], traySymbol: 'XAUUSD', source: 'mt5', mt5: { connected: true, listening: true, port: 7788, broker: 'Test', symbols: ['XAUUSD'] } });
  globalThis.__klines = null; await w8(500);
};
