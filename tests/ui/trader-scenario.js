// UI scenario: trader features — multi-timeframe link groups (A/B/C) between the main chart and dashboard charts,
// the higher-timeframe overlay, the data-trust chip / gap markers and the honest back-test statistics.
// Called from tests/ui/run.js with the main window (A) after the dashboard scenario.
module.exports = async function traderScenario({ A, check, sleep, reqs, walk, candles }) {
  const { js, send, shot, w } = A;
  const answered = new Set();
  // answer every dashboard-slot chart request (w1…w6) with candles ending at the main chart's price
  async function feed() {
    const px = await js(`(PT.S.candles.at(-1) || { close: 3500 }).close`);
    for (const r of reqs) {
      if (!/^w\d/.test(r.slot || '') || answered.has(r)) continue;
      answered.add(r);
      const sec = [60, 300, 900, 3600, 14400, 86400, 604800][r.candleType] || 3600;
      const c = walk(400, sec, px, 0.0016, r.slot.length + r.candleType * 7), k = px / c.at(-1).close;
      send('chart', { type: 'chart', slot: r.slot, data: { symbol: r.symbol, history: { candles: c.map((x) => ({ ...x, open: x.open * k, high: x.high * k, low: x.low * k, close: x.close * k })) } } });
    }
    await sleep(400);
  }

  // ---------------- 1. MTF link groups
  {
    reqs.length = 0;
    const ids = JSON.parse(await js(`(() => { PT.DASH.open(); for (const x of [...PT.DASH.layout()]) PT.DASH.remove(x.id);
      const a = PT.DASH.add('chart', { symbol: 'EURUSD', tf: 3, link: 'A' }), b = PT.DASH.add('chart', { symbol: 'XAUUSD', tf: 4, link: 'A' }), c = PT.DASH.add('chart', { symbol: 'BTCUSD', tf: 3, link: '' });
      return JSON.stringify([a.id, b.id, c.id]); })()`));
    await sleep(700); await feed();
    // linking the main chart to A: the chart you link leads → the group's widgets take its symbol; the unlinked one keeps its own
    await js(`PT.MTF.setLink('A'); true`); await sleep(700); await feed(); await sleep(500);
    const ln = JSON.parse(await js(`JSON.stringify({ main: PT.S.symbol, syms: PT.DASH.layout().map((x) => x.opts.symbol), chip: document.getElementById('link-btn').dataset.g,
      wchips: [...document.querySelectorAll('#dashboard .wd-link')].map((b) => b.dataset.g) })`));
    check('mtf link: main chart joins A → linked widgets take its symbol, unlinked widget keeps its own', ln.chip === 'A' && ln.syms[0] === ln.main && ln.syms[1] === ln.main && ln.syms[2] === 'BTCUSD' && ln.wchips.join() === 'A,A,', ln);
    // crosshair: real mouse over the 1H widget → the 4H widget shows the 4H bar that contains that time, the main chart the 1H bar
    const box = JSON.parse(await js(`JSON.stringify(document.querySelector('#dashboard .wd[data-id="${ids[0]}"] .wd-cv').getBoundingClientRect())`));
    for (let i = 0; i < 4; i++) { w.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(box.x + box.width * (0.45 + i * 0.03)), y: Math.round(box.y + box.height / 2) }); await sleep(60); }
    await sleep(300);
    const cr = JSON.parse(await js(`JSON.stringify({ main: PT.LINK.applied('main'), h4: PT.LINK.applied('${ids[1]}'), other: PT.LINK.applied('${ids[2]}') })`));
    const c1 = cr.main && cr.main.cross, c4 = cr.h4 && cr.h4.cross;
    check('mtf link: crosshair on 1H → 4H widget lands on the containing 4H bar, main chart on the same 1H bar, unlinked chart untouched',
      c1 != null && c4 != null && c1 - c4 >= 0 && c1 - c4 < 14400 && (c1 - c4) % 3600 === 0 && !cr.other, { c1, c4, other: cr.other });
    // time range: wheel-zoom the 1H widget → the others follow with the same span of time
    w.webContents.sendInputEvent({ type: 'mouseWheel', x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2), deltaX: 0, deltaY: -240, canScroll: true });
    await sleep(500);
    const rg = JSON.parse(await js(`JSON.stringify({ main: PT.LINK.applied('main'), h4: PT.LINK.applied('${ids[1]}') })`));
    check('mtf link: zoom / scroll on one chart moves the group (main chart + 4H widget)', !!(rg.main && rg.main.range && rg.h4 && rg.h4.range && rg.h4.range.to > rg.h4.range.from), rg);
    await shot('mtf-link-dashboard');
    // HTF option on a widget: faded 4H zones / swing levels as price lines
    await js(`(() => { const x = PT.DASH.layout().find((y) => y.id === '${ids[0]}'); x.opts.htf = true; return 1; })()`);
    await sleep(600); await feed(); await sleep(600);
    const wh = JSON.parse(await js(`JSON.stringify({ lines: +(document.querySelector('#dashboard .wd[data-id="${ids[0]}"] .wd-cv') || { dataset: {} }).dataset.htf || 0, tag: !!document.querySelector('#dashboard .wd[data-id="${ids[0]}"] .wd-htf') })`));
    check('mtf link: dashboard chart with the HTF option draws the 4H zones / levels', wh.lines > 0 && wh.tag, wh);
    // main chart: HTF overlay (1H chart → 4H + 1D zones drawn faded with a TF label)
    await js(`PT.DASH.close(); PT.MTF.setOverlay(true); true`); await sleep(600); await feed(); await sleep(800);
    const ov = JSON.parse(await js(`JSON.stringify({ ov: PT.MTF.overlays(), zones: document.querySelectorAll('.htf-zone').length, labels: [...document.querySelectorAll('text')].map((t) => t.textContent).filter((t) => /^HTF (4H|1D) /.test(t)).slice(0, 4), active: document.getElementById('htf-btn').classList.contains('active') })`));
    check('mtf overlay: main 1H chart shows 4H + 1D zones, faded, labelled with the TF', ov.active && ov.ov.length === 2 && ov.ov.map((o) => o.tf).join() === '4H,1D' && ov.ov.every((o) => o.n > 300) && ov.zones > 0 && ov.labels.length > 0, ov);
    await shot('mtf-htf-overlay');
    await js(`PT.MTF.setOverlay(false); PT.MTF.setLink(null); (() => { for (const x of [...PT.DASH.layout()]) PT.DASH.remove(x.id); const sel = document.querySelector('#dashboard .dash-layout'); sel.value = '__p:ทองคำ'; sel.dispatchEvent(new Event('change')); PT.DASH.close(); })(); true`);
    await sleep(300);
    check('mtf link: unlinking + overlay off leave the main chart clean', await js(`document.querySelectorAll('.htf-zone').length === 0 && !document.getElementById('link-btn').dataset.g`));
  }

  // ---------------- 2. data trust: chip, spread warning, stale → notes, gaps in the candles
  {
    const q = (bid, sp) => ({ symbol: 'XAUUSD', time: new Date().toISOString(), bid, ask: +(bid + sp).toFixed(2), digits: 2, spread: sp, change: 1, changePct: 0.03 });
    const px = await js(`(PT.S.candles.at(-1) || { close: 3500 }).close`);
    for (let i = 0; i < 25; i++) send('quotes', [q(px + (i % 3) * 0.1, 0.2)]);
    await sleep(1200);
    const c1 = JSON.parse(await js(`(() => { const c = document.getElementById('trust-chip'); return JSON.stringify({ live: c.dataset.live, state: c.dataset.state, text: c.textContent, title: c.title, wide: c.classList.contains('wide') }); })()`));
    check('data trust: chip shows live, spread, tick age and the source', c1.live === 'true' && c1.state === 'open' && /สด/.test(c1.text) && /สเปรด 0\.20/.test(c1.text) && /วิ/.test(c1.text) && /แหล่งข้อมูล: /.test(c1.title) && !c1.wide, c1);
    send('quotes', [q(px, 2.4)]); await sleep(1100);
    const c2 = JSON.parse(await js(`(() => { const c = document.getElementById('trust-chip'); return JSON.stringify({ wide: c.classList.contains('wide'), level: c.className, title: c.title }); })()`));
    check('data trust: spread 12× the recent median → warning on the chip', c2.wide && /warn/.test(c2.level) && /สเปรดกว้างผิดปกติ/.test(c2.title), c2);
    // stale: no tick for longer than the limit → chip says so, analysis + bounce panels say prices are not live.
    // The last tick carries the EA's session info (market open), so the result does not depend on the day the suite
    // runs: without it a Saturday / holiday run would infer "weekend" / "holiday" instead of "stale while open".
    send('quotes', [{ ...q(px, 0.2), session: { open: true } }]); await sleep(200);
    await js(`PT.TRUST.opts.staleSec = 0.5; true`); await sleep(2300);
    const st = JSON.parse(await js(`JSON.stringify({ live: document.getElementById('trust-chip').dataset.live, text: document.getElementById('trust-chip').textContent, notes: [...document.querySelectorAll('[data-trust-note]')].map((n) => n.closest('.panel') && n.closest('.panel').id + ':' + n.textContent.slice(0, 30)), note: PT.TRUST.note() })`));
    check('data trust: stale ticks → "ไม่สด" chip + a note in the analysis panels', st.live === 'false' && /ไม่สด/.test(st.text) && /ข้อมูลไม่สด/.test(st.note) && st.notes.some((n) => /^an-trend:/.test(n)), st);
    await shot('trust-stale');
    await js(`PT.TRUST.opts.staleSec = 30; true`); send('quotes', [q(px, 0.2)]); await sleep(1300);
    check('data trust: a fresh tick → live again, notes gone', await js(`document.getElementById('trust-chip').dataset.live === 'true' && !document.querySelector('#an-trend [data-trust-note]')`));
    // gaps: 1H history with 3 bars missing on a weekday (not a market closure) → marked on the chart. The hole is a
    // Tue–Thu 06:00–08:59 UTC window that is not a market holiday, so the check holds whatever day the suite runs
    // (the fixture has bars on weekends too, so no other gap can appear)
    const cs = candles(800, 3600, 11), hols = JSON.parse(await js(`JSON.stringify(PT.TRUST.opts.holidays)`));
    const isHol = (d) => { const md = String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); return hols.includes(md) || hols.includes(d.getUTCFullYear() + '-' + md); };
    const hole = cs.findIndex((c, i) => { const d = new Date(+c.timeSeconds * 1000); return i > 500 && i < 760 && d.getUTCDay() >= 2 && d.getUTCDay() <= 4 && d.getUTCHours() === 6 && !isHol(d); });
    const holed = cs.filter((_, i) => i < hole || i > hole + 2);
    await js(`PT.loadChart(); true`); await sleep(100);
    send('chart', { type: 'chart', slot: 'main', data: { history: { candles: holed } } }); await sleep(800);
    await js(`(() => { const t = PT.S.candles[${hole} - 20].time; PT.chart.timeScale().setVisibleRange({ from: t, to: t + 80 * 3600 }); })(); true`); await sleep(800);
    const gp = JSON.parse(await js(`JSON.stringify({ gaps: PT.TRUST.gaps(), marks: document.querySelectorAll('.gap-mark').length, label: [...document.querySelectorAll('text')].some((t) => /ข้อมูลขาด 3 แท่ง/.test(t.textContent)) })`));
    check('data trust: 3 missing weekday bars → one gap marked on the chart (weekends are not gaps)', hole > 0 && gp.gaps.length === 1 && gp.gaps[0].missing === 3 && gp.marks === 1 && gp.label, { hole, ...gp });
    await shot('trust-gap');
    await js(`PT.loadChart(); true`); await sleep(100);
    send('chart', { type: 'chart', slot: 'main', data: { history: { candles: cs } } }); await sleep(1000);
  }

  // ---------------- 3. honest back-test numbers
  {
    await js(`document.querySelector('#tabs [data-tab="analysis"]') && document.querySelector('#tabs [data-tab="analysis"]').click(); true`); await sleep(400);
    const read = () => js(`(() => { const b = document.querySelector('#an-stats [data-bt]'); if (!b) return JSON.stringify(null);
      const row = (k) => { const r = b.querySelector('tr[data-row="' + k + '"]'); return r ? [...r.children].map((td) => td.textContent.trim()) : null; };
      return JSON.stringify({ gross: row('all-gross'), net: row('all-net'), is: row('is'), oos: row('oos'), text: b.textContent,
        table: document.querySelector('#an-stats table.stat').textContent, bounce: !!document.querySelector('#an-bounce [data-bt]'),
        zoneStat: (document.querySelector('#an-bounce .bn-stat') || {}).textContent || '' }); })()`);
    const b1 = JSON.parse(await read());
    const nOf = (r) => +r[1], expOf = (r) => parseFloat(r[3]);
    check('backtest: signals table + honest block show n, 95% CI, before/after costs, in/out-of-sample, disclaimer',
      !!b1 && nOf(b1.gross) > 0 && nOf(b1.gross) === nOf(b1.net) && nOf(b1.is) + nOf(b1.oos) === nOf(b1.net) && /\d+%–\d+%/.test(b1.gross[2]) && /ไม่ได้รับประกันผลในอนาคต/.test(b1.text) && /ไม่มีการมองอนาคต/.test(b1.text) && /\d+%–\d+%/.test(b1.table) && b1.bounce,
      b1 && { gross: b1.gross, net: b1.net, is: b1.is, oos: b1.oos });
    check('backtest: n < 30 is marked "ตัวอย่างน้อย เชื่อถือได้ต่ำ"', b1 && (nOf(b1.oos) >= 30 || /ตัวอย่างน้อย เชื่อถือได้ต่ำ/.test(b1.oos[0])) && /n<30|ตัวอย่างน้อย/.test(b1.table + b1.text), b1 && b1.oos);
    check('backtest: bounce zone cards show n + CI with the win rate', !b1.zoneStat || /n=\d+, 95% CI/.test(b1.zoneStat), b1.zoneStat.slice(0, 160));
    // a big commission → the after-costs expectancy drops below the before-costs one
    await js(`(() => { const d = document.querySelector('#an-stats .bt-costs'); d.open = true; const i = d.querySelector('[data-cost="commission"]'); i.value = '5'; i.dispatchEvent(new Event('change')); })(); true`);
    await sleep(300);
    const b2 = JSON.parse(await read());
    check('backtest: costs are configurable and lower the after-costs result', expOf(b2.net) < expOf(b2.gross) && expOf(b2.gross) === expOf(b1.gross) && /คอมมิชชั่น/.test(b2.text), { gross: b2.gross[3], net: b2.net[3], before: b1.net[3] });
    await shot('backtest-honest');
    await js(`(() => { const i = document.querySelector('#an-stats [data-cost="commission"]'); i.value = '0'; i.dispatchEvent(new Event('change')); })(); true`);
  }
};
