// UI scenario: a BTCUSD 1H dashboard widget must never build or draw zero-price bars (FEAT-001).
// Inputs that used to reach the widget unchecked: history rows with open/close 0 or '', and live quotes with bid 0 / null
// (a broker symbol that is not quoted, market closed) that tickFeeds() turned into the forming bar.
// Called from tests/ui/run.js with the main window (A) after the trader scenario.
module.exports = async function zeroBarsScenario({ A, check, sleep, reqs, walk }) {
  const { js, send, shot } = A;
  reqs.length = 0;
  const id = await js(`(() => { PT.DASH.open(); for (const x of [...PT.DASH.layout()]) PT.DASH.remove(x.id); return PT.DASH.add('chart', { symbol: 'BTCUSD', tf: 3 }).id; })()`);
  for (let i = 0; i < 30 && !reqs.find((r) => /^w\d/.test(r.slot || '') && r.symbol === 'BTCUSD'); i++) await sleep(100);
  const r = reqs.find((x) => /^w\d/.test(x.slot || '') && x.symbol === 'BTCUSD');
  // history ending at 96,800 with three broken rows (open/close 0 or '')
  const c = walk(400, 3600, 96800, 0.0016, 5), k = 96800 / c.at(-1).close;
  const rows = c.map((x) => ({ ...x, open: x.open * k, high: x.high * k, low: x.low * k, close: x.close * k }));
  rows[100] = { ...rows[100], open: 0, close: 0 }; rows[200] = { ...rows[200], open: '', close: '' }; rows[300] = { ...rows[300], open: 0, close: '' };
  if (r) send('chart', { type: 'chart', slot: r.slot, data: { symbol: 'BTCUSD', history: { candles: rows } } });
  await sleep(600);
  const state = () => js(`JSON.stringify({ feed: PT.DASH.feeds().find((f) => f.sym === 'BTCUSD' && f.tf === 3) || null,
    low: +((document.querySelector('#dashboard .wd[data-id="${id}"] .wd-cv') || { dataset: {} }).dataset.low ?? NaN) })`).then(JSON.parse);
  const hist = await state();
  const q = (bid) => send('quotes', [{ symbol: 'BTCUSD', time: new Date().toISOString(), bid, ask: bid, digits: 2 }]);
  q(0); await sleep(1500);
  const z = await state();
  q(null); await sleep(1500);
  const n = await state();
  q(96800); await sleep(1500);
  const ok = (s) => !!s.feed && s.feed.n > 300 && s.feed.min > 80000 && s.low > 0;
  const fin = await state();
  check('zero bars: BTCUSD widget drops broken history rows (open/close 0 or \'\')', !!r && ok(hist), { req: !!r, hist });
  check('zero bars: a quote with bid 0 does not pull the forming bar to 0', ok(z), z);
  check('zero bars: a quote with bid null does not pull the forming bar to 0', ok(n), n);
  check('zero bars: a valid quote afterwards keeps every bar above 80,000', ok(fin), fin);
  await shot('zero-bars-btc');
  await js(`(() => { PT.DASH.remove('${id}'); const sel = document.querySelector('#dashboard .dash-layout'); sel.value = '__p:ทองคำ'; sel.dispatchEvent(new Event('change')); PT.DASH.close(); })(); true`);
  await sleep(300);
};
