// UI scenario: several symbols to watch and compare (oil, silver, the dollar index next to gold).
// Part A (window A, MT5): the symbol picker under the watchlist's add box lists the broker's symbols (mt5-symbols, EA ≥ 1.09)
// with Thai quick chips; picking goes through the normal add path (upper-case names, duplicate check); the watchlist shows
// every symbol's price; "เปิดกราฟแยก" opens a symbol as its own chart widget on the dashboard (no duplicate, 6-chart limit).
// Part B: a window with the localStorage an existing install left (symbol, dash.layout, alerts, drawings) still loads it
// unchanged, and a chart added from the watchlist is appended in the same {cur, layouts} shape (no migration needed).
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
module.exports = async function multiSymbolScenario({ ROOT, A, BrowserWindow, ipcMain, check, sleep, reqs, walk }) {
  const { js, send } = A;
  const added = [], removed = [];
  const onAdd = (_e, s) => added.push(s), onRm = (_e, s) => removed.push(s);
  ipcMain.on('add-symbol', onAdd); ipcMain.on('remove-symbol', onRm);
  // a Brex-Capital-like broker: suffixed names, MT5 paths (same entries as tests/unit/symbol-catalog.test.js)
  const BREX = [
    { s: 'XAUUSDbrex.', d: 'Gold vs US Dollar', p: 'Metals\\XAUUSDbrex.' }, { s: 'XAGUSDbrex.', d: 'Silver vs US Dollar', p: 'Metals\\XAGUSDbrex.' },
    { s: 'USOILbrex.', d: 'Crude Oil WTI', p: 'Energies\\USOILbrex.' }, { s: 'UKOILbrex.', d: 'Brent Crude Oil', p: 'Energies\\UKOILbrex.' },
    { s: 'USDXbrex.', d: 'US Dollar Index', p: 'Indices\\USDXbrex.' }, { s: 'EURUSDbrex.', d: 'Euro vs US Dollar', p: 'Forex\\EURUSDbrex.' },
    { s: 'USDTHBbrex.', d: 'US Dollar vs Thai Baht', p: 'Forex\\USDTHBbrex.' },
  ];
  const st = (symbols, mw) => ({ connected: true, loggedIn: true, stage: 'connected', symbols, traySymbol: 'XAUUSD', source: 'mt5', invalid: [],
    mt5: { connected: true, listening: true, port: 7788, broker: 'Brex Capital', symbols: mw, catalog: BREX.length } });
  const q = (symbol, bid, digits = 2) => ({ symbol, time: new Date().toISOString(), bid, ask: bid + 0.03, digits, spread: 0.03, change: 0.1, changePct: 0.12 });
  const FIVE = ['XAUUSD', 'EURUSD', 'USOILBREX.', 'XAGUSDBREX.', 'USDXBREX.'];
  // page helpers: open the picker from the add box (focus, as a click / Tab does), read it
  const HELP = `window.__ms = { w: (ms) => new Promise((r) => setTimeout(r, ms)), i: () => document.getElementById('add-input'),
    async open(v = '') { const i = this.i(); i.blur(); await this.w(30); i.value = v; i.focus(); if (!document.querySelector('.sp-pop')) i.dispatchEvent(new FocusEvent('focus')); await this.w(150); },
    close() { const i = this.i(); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); i.value = ''; i.blur(); },
    key(k) { this.i().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); },
    rows: () => [...document.querySelectorAll('.sp-pop .sp-row')].map((r) => r.dataset.s),
    toasts() { const t = document.getElementById('toasts').textContent; document.getElementById('toasts').replaceChildren(); return t; } }; 1`;
  try {
    A.w.focus(); A.w.webContents.focus();
    globalThis.__catalog = { from: 'broker', list: BREX };
    await js(`PT.S.source = 'mt5'; document.querySelector('#tabs [data-tab="market"]').click(); document.getElementById('toasts').replaceChildren(); ${HELP}`);
    send('status', st(['XAUUSD', 'EURUSD'], ['XAUUSDbrex.', 'EURUSDbrex.'])); await sleep(300);
    // (a) focus → the broker list with the source line and the 4 quick chips
    const a = JSON.parse(await js(`(async () => { await __ms.open(); const p = document.querySelector('.sp-pop');
      return JSON.stringify({ open: !!p, src: p ? p.querySelector('.sp-src').textContent : '', chips: [...document.querySelectorAll('.sp-pop .sp-chip')].map((c) => c.textContent), rows: __ms.rows().length }); })()`));
    check('multi-symbol: focusing the add box opens the broker symbol list (source line, 4 quick chips น้ำมัน / ดอลลาร์ / เงิน / ทองคำ)',
      a.open && /รายชื่อจากโบรกเกอร์ \(MT5\) · 7 symbol/.test(a.src) && a.chips.length === 4 && a.chips[0] === 'น้ำมัน' && a.rows === 7, a);
    // (b) chip น้ำมัน → oil first; picking adds through the normal path (upper-case)
    added.length = 0;
    const b = JSON.parse(await js(`(async () => { document.querySelector('.sp-pop .sp-chip[data-q="น้ำมัน"]').click(); await __ms.w(60);
      const rows = __ms.rows(), input = __ms.i().value, on = !!document.querySelector('.sp-pop .sp-chip.on');
      document.querySelector('.sp-pop .sp-row[data-s="USOILbrex."]').click(); await __ms.w(150);
      return JSON.stringify({ rows, input, on, closed: !document.querySelector('.sp-pop'), after: __ms.i().value }); })()`));
    check('multi-symbol: chip น้ำมัน lists only USOILbrex. and UKOILbrex. (no USDX, input untouched); picking USOILbrex. adds USOILBREX.',
      JSON.stringify(b.rows) === '["USOILbrex.","UKOILbrex."]' && b.input === '' && b.on && b.closed && b.after === '' && JSON.stringify(added) === '["USOILBREX."]', { ...b, added });
    // (c) keyboard: type "silver", ArrowDown, Enter; chip ดอลลาร์ → the dollar index
    added.length = 0;
    const c = JSON.parse(await js(`(async () => { await __ms.open(); const i = __ms.i(); i.value = 'silver'; i.dispatchEvent(new Event('input', { bubbles: true })); await __ms.w(60);
      const silver = __ms.rows(); __ms.key('ArrowDown'); await __ms.w(30); const hi = (document.querySelector('.sp-pop .sp-row.hi') || {}).dataset?.s, ad = i.getAttribute('aria-activedescendant');
      __ms.key('Enter'); await __ms.w(150);
      await __ms.open(); document.querySelector('.sp-pop .sp-chip[data-q="ดอลลาร์"]').click(); await __ms.w(60); const usd = __ms.rows();
      document.querySelector('.sp-pop .sp-row').click(); await __ms.w(150);
      return JSON.stringify({ silver, hi, ad: !!ad, usd: usd.slice(0, 2) }); })()`));
    check('multi-symbol: typing "silver" + ArrowDown + Enter adds XAGUSDBREX.; chip ดอลลาร์ lists USDXbrex. first and picking it adds USDXBREX.',
      c.silver[0] === 'XAGUSDbrex.' && c.hi === 'XAGUSDbrex.' && c.ad && c.usd[0] === 'USDXbrex.' && JSON.stringify(added) === '["XAGUSDBREX.","USDXBREX."]', { ...c, added });
    // (d) a symbol already in the watchlist (XAUUSDbrex. = XAUUSD) is badged; picking it adds nothing (existing duplicate toast)
    added.length = 0;
    const d = JSON.parse(await js(`(async () => { __ms.toasts(); await __ms.open(); const i = __ms.i(); i.value = 'gold'; i.dispatchEvent(new Event('input', { bubbles: true })); await __ms.w(60);
      const r = document.querySelector('.sp-pop .sp-row[data-s="XAUUSDbrex."]'), badge = r ? (r.querySelector('.sp-in') || {}).textContent : '';
      const other = !!document.querySelector('.sp-pop .sp-row[data-s="XAGUSDbrex."] .sp-in');
      r.click(); await __ms.w(200); return JSON.stringify({ badge, other, toast: __ms.toasts() }); })()`));
    check('multi-symbol: a broker symbol already in the watchlist shows "อยู่ใน Watchlist"; picking it adds nothing (duplicate toast)',
      d.badge === 'อยู่ใน Watchlist' && added.length === 0 && /ไม่เพิ่มซ้ำ/.test(d.toast), { ...d, added });
    // (e) the main process adds them: 5 rows, each with its own price
    send('status', st(FIVE, ['XAUUSDbrex.', 'EURUSDbrex.', 'USOILbrex.', 'XAGUSDbrex.', 'USDXbrex.'])); await sleep(300);
    send('quotes', [q('XAUUSD', 3680.5), q('EURUSD', 1.0861, 5), q('USOILBREX.', 62.41), q('XAGUSDBREX.', 36.82, 3), q('USDXBREX.', 98.12, 3)]); await sleep(300);
    const e = JSON.parse(await js(`(() => { __ms.close(); document.getElementById('add-form').scrollIntoView({ block: 'end' });
      return JSON.stringify([...document.querySelectorAll('#wl tbody tr[data-s]')].map((r) => ({ s: r.dataset.s, bid: (r.querySelector('td.b') || {}).textContent || '', ch: !!r.querySelector('[data-act=chart]') }))); })()`));
    check('multi-symbol: the watchlist shows the 5 symbols (gold, EUR, oil, silver, dollar index), each with its own bid and a "เปิดกราฟแยก" button',
      JSON.stringify(e.map((r) => r.s)) === JSON.stringify(FIVE) && e.every((r) => /\d/.test(r.bid) && r.ch), e);
    await sleep(200); await A.shot('multi-symbol-watchlist');
    await js(`(async () => { await __ms.open(); document.querySelector('.sp-pop .sp-chip[data-q="น้ำมัน"]').click(); await __ms.w(80); document.querySelector('.sp-pop').scrollIntoView({ block: 'nearest' }); return 1; })()`);
    await sleep(200); await A.shot('multi-symbol-picker');
    await js(`__ms.close(); 1`);
    // (f) remove still works per row
    removed.length = 0;
    await js(`document.querySelector('#wl tr[data-s="XAGUSDBREX."] [data-act=rm]').click(); 1`); await sleep(100);
    check('multi-symbol: × on a row removes that symbol only', JSON.stringify(removed) === '["XAGUSDBREX."]', removed);
    // (g) the main chart is still one symbol at a time: clicking a row switches it
    reqs.length = 0;
    const g = JSON.parse(await js(`(async () => { document.querySelector('#wl tr[data-s="USOILBREX."]').click(); await __ms.w(150); return JSON.stringify({ sym: PT.S.symbol, page: PT.PAGES.active() }); })()`));
    const gReq = reqs.find((r) => r.symbol === 'USOILBREX.' && (!r.slot || r.slot === 'main'));
    check('multi-symbol: clicking a row still switches the main chart to that symbol', g.sym === 'USOILBREX.' && !!gReq, { ...g, req: gReq && gReq.symbol });
    // (h) an old EA: Market Watch names only, with a hint to update; Demo: no picker (plain add box)
    globalThis.__catalog = { from: 'marketwatch', list: [{ s: 'XAUUSDbrex.' }] };
    const h = JSON.parse(await js(`(async () => { await __ms.open(); const src = (document.querySelector('.sp-pop .sp-src') || {}).textContent || '', n = __ms.rows().length; __ms.close();
      PT.S.source = 'demo'; await __ms.open(); const demo = !!document.querySelector('.sp-pop'); __ms.i().dispatchEvent(new Event('input', { bubbles: true })); await __ms.w(60);
      const demo2 = !!document.querySelector('.sp-pop'); __ms.close(); PT.S.source = 'mt5'; return JSON.stringify({ src, n, demo, demo2 }); })()`));
    check('multi-symbol: old EA → Market Watch names with "อัปเดต EA" hint; Demo source → no picker (free-text add box as before)',
      /Market Watch/.test(h.src) && /อัปเดต EA/.test(h.src) && h.n === 1 && !h.demo && !h.demo2, h);
    globalThis.__catalog = { from: 'broker', list: BREX };
    // (i) separate charts: each symbol as its own chart widget on the dashboard
    await js(`(() => { PT.DASH.open(); const sel = document.querySelector('#dashboard .dash-layout'); sel.value = '__p:ทองคำ'; sel.dispatchEvent(new Event('change')); return true; })()`); await sleep(700);
    await js(`PT.DASH.close(); true`); await sleep(200);
    reqs.length = 0;
    const n0 = await js(`PT.DASH.layout().length`);
    await js(`document.querySelector('#wl tr[data-s="USOILBREX."] [data-act=chart]').click(); 1`); await sleep(400);
    await js(`PT.DASH.close(); true`); await sleep(200);
    await js(`document.querySelector('#wl tr[data-s="USDXBREX."] [data-act=chart]').click(); 1`); await sleep(1200);
    const i1 = JSON.parse(await js(`JSON.stringify({ page: PT.PAGES.active(), n: PT.DASH.layout().length, charts: PT.DASH.layout().filter((w) => w.type === 'chart').map((w) => w.opts.symbol) })`));
    const NEW = ['USOILBREX.', 'USDXBREX.'], px = { 'USOILBREX.': 62.41, 'USDXBREX.': 98.12 };
    const slots = reqs.filter((r) => /^w\d/.test(r.slot || '') && NEW.includes(r.symbol));
    const last = NEW.map((s) => slots.filter((r) => r.symbol === s).at(-1)).filter(Boolean);   // the slot each widget reads now
    check('multi-symbol: "เปิดกราฟแยก" on oil and the dollar index opens the dashboard with one chart widget per symbol, each on its own slot',
      i1.page === 'dashboard' && i1.n === n0 + 2 && NEW.every((s) => i1.charts.filter((x) => x === s).length === 1) && last.length === 2 && last[0].slot !== last[1].slot,
      { ...i1, n0, slots: slots.map((r) => r.slot + ':' + r.symbol) });
    for (const r of last) {
      const arr = walk(400, 3600, px[r.symbol], 0.002, r.symbol.length + 11), k = px[r.symbol] / arr.at(-1).close;
      send('chart', { type: 'chart', slot: r.slot, data: { symbol: r.symbol, history: { candles: arr.map((x) => ({ ...x, open: x.open * k, high: x.high * k, low: x.low * k, close: x.close * k })) } } });
    }
    await sleep(1500);
    const i2 = JSON.parse(await js(`JSON.stringify({ feeds: PT.DASH.feeds().filter((f) => ${JSON.stringify(NEW)}.includes(f.sym)), dom: [...document.querySelectorAll('#dashboard .wd-chart .wd-sym')].map((e) => e.textContent) })`));
    check('multi-symbol: both charts get their own candles (separate slots, > 300 bars) and show their symbol',
      NEW.every((s) => i2.feeds.some((f) => f.sym === s && f.n > 300)) && new Set(i2.feeds.map((f) => f.slot)).size === i2.feeds.length && NEW.every((s) => i2.dom.includes(s)), i2);
    await js(`PT.DASH.close(); true`); await sleep(200);
    await js(`document.querySelector('#wl tr[data-s="USOILBREX."] [data-act=chart]').click(); 1`); await sleep(400);
    const i3 = JSON.parse(await js(`JSON.stringify({ page: PT.PAGES.active(), n: PT.DASH.layout().length, oil: PT.DASH.layout().filter((w) => w.opts.symbol === 'USOILBREX.').length })`));
    check('multi-symbol: "เปิดกราฟแยก" again on a symbol that already has a chart opens it, no second widget', i3.page === 'dashboard' && i3.n === n0 + 2 && i3.oil === 1, i3);
    await js(`(() => { const el = [...document.querySelectorAll('#dashboard .wd-chart')].find((e) => (e.querySelector('.wd-sym') || {}).textContent === 'USDXBREX.'); if (el) el.scrollIntoView({ block: 'end' }); return 1; })()`);
    await sleep(600); await A.shot('multi-symbol-charts');
    // (j) the 6 live-chart limit: 4 preset charts + oil + dollar index; silver (a 7th chart) is refused with a toast
    // (EURUSD already has a chart in the ทองคำ preset, so its button opens that one instead)
    await js(`PT.DASH.close(); __ms.toasts(); true`); await sleep(200);
    const j = JSON.parse(await js(`(async () => { document.querySelector('#wl tr[data-s="XAGUSDBREX."] [data-act=chart]').click(); await __ms.w(200);
      return JSON.stringify({ toast: __ms.toasts(), n: PT.DASH.layout().length }); })()`));
    check('multi-symbol: a 7th live chart is refused with a "สูงสุด 6" toast; the layout is unchanged', /สูงสุด 6/.test(j.toast) && j.n === n0 + 2, j);
    // clean up: the preset again, back to the chart
    await js(`(() => { PT.DASH.open(); const sel = document.querySelector('#dashboard .dash-layout'); sel.value = '__p:ทองคำ'; sel.dispatchEvent(new Event('change')); return true; })()`); await sleep(500);
    await js(`PT.DASH.close(); document.querySelector('#wl tr[data-s="XAUUSD"]').click(); __ms.toasts(); true`); await sleep(200);
  } finally {
    ipcMain.removeListener('add-symbol', onAdd); ipcMain.removeListener('remove-symbol', onRm);
    globalThis.__catalog = null;
    await js(`PT.S.source = 'mt5'; delete window.__ms; 1`).catch(() => 0);
    send('status', { connected: true, loggedIn: true, stage: 'connected', symbols: ['XAUUSD'], traySymbol: 'XAUUSD', source: 'mt5', mt5: { connected: true, listening: true, port: 7788, broker: 'Test', symbols: ['XAUUSD'] } });
    await sleep(200);
  }

  // ------------------------------------------------------------ Part B: data saved by an existing install
  const LS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'v2.16.3', 'localStorage.json'), 'utf8'));
  const OLD = { cur: 'ของฉัน', layouts: { 'ของฉัน': [{ id: 'wold1', type: 'chart', w: 6, h: 2, opts: { symbol: 'XAUUSD', tf: 3 } }, { id: 'wold2', type: 'quotes', w: 4, h: 2, opts: { symbols: 'XAUUSD, EURUSD' } }] } };
  const seed = { symbol: '"XAUUSD"', setupDone: '1', 'dash.layout': JSON.stringify(OLD), alerts: LS.alerts, 'drawings:XAUUSD': LS['drawings:XAUUSD'] };
  const w = new BrowserWindow({ width: 1400, height: 900, show: true, webPreferences: { partition: 'multisym-' + Date.now() + Math.random(), preload: path.join(ROOT, 'gen', 'main', 'preload.js'), contextIsolation: true } });
  const errs = []; w.webContents.on('console-message', (e) => { if (e.level === 'error') errs.push(e.message); });
  w.webContents.on('preload-error', (_e, p, err) => errs.push('preload ' + err));
  try {
    const blank = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pt-ms-')), 'blank.html'); fs.writeFileSync(blank, '<!doctype html><title>seed</title>');
    await w.loadFile(blank);
    await w.webContents.executeJavaScript(`(() => { localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(seed)})) localStorage.setItem(k, v); return localStorage.length; })()`);
    await w.loadFile(path.join(ROOT, 'dist-renderer', 'index.html'));
    const bjs = (code) => w.webContents.executeJavaScript(code), bsend = (ch, d) => w.webContents.send(ch, d);
    bsend('status', { connected: true, loggedIn: true, stage: 'connected', symbols: ['XAUUSD', 'EURUSD'], traySymbol: 'XAUUSD', source: 'mt5', mt5: { connected: true, listening: true, port: 7788, broker: 'Test', symbols: ['XAUUSD', 'EURUSD'] } });
    await sleep(1000);
    const nAlerts = JSON.parse(LS.alerts).length, nDraw = JSON.parse(LS['drawings:XAUUSD']).length;
    const b1 = JSON.parse(await bjs(`JSON.stringify({ cur: PT.DASH.cfg().cur, ids: PT.DASH.layout().map((x) => x.id), w1: PT.DASH.layout()[0], symbol: PT.S.symbol, alerts: PT.S.alerts.length, drawings: PT.drawings.length,
      rows: [...document.querySelectorAll('#wl tbody tr[data-s]')].map((r) => r.dataset.s) })`));
    check('multi-symbol upgrade: the saved dashboard layout, symbol, alerts and drawings load unchanged',
      b1.cur === 'ของฉัน' && b1.ids.join() === 'wold1,wold2' && JSON.stringify(b1.w1) === JSON.stringify(OLD.layouts['ของฉัน'][0]) && b1.symbol === 'XAUUSD' && b1.alerts === nAlerts && b1.drawings === nDraw && b1.rows.join() === 'XAUUSD,EURUSD',
      { ...b1, nAlerts, nDraw });
    await bjs(`document.querySelector('#wl tr[data-s="EURUSD"] [data-act=chart]').click(); 1`); await sleep(600);
    const b2 = JSON.parse(await bjs(`JSON.stringify({ page: PT.PAGES.active(), saved: JSON.parse(localStorage.getItem('dash.layout')) })`));
    const L = b2.saved && b2.saved.layouts && b2.saved.layouts['ของฉัน'];
    check('multi-symbol upgrade: "เปิดกราฟแยก" appends one EURUSD chart; dash.layout keeps its {cur, layouts} shape with the old widgets untouched',
      b2.page === 'dashboard' && b2.saved.cur === 'ของฉัน' && Object.keys(b2.saved).sort().join() === 'cur,layouts' && Array.isArray(L) && L.length === 3
        && JSON.stringify(L.slice(0, 2)) === JSON.stringify(OLD.layouts['ของฉัน']) && L[2].type === 'chart' && L[2].opts.symbol === 'EURUSD', b2);
    check('multi-symbol upgrade: no console error in that window', errs.length === 0, errs.slice(0, 3));
  } finally { w.destroy(); }
};
