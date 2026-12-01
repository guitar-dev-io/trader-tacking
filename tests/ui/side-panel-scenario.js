// ราคา tab polish (src/ui/tabs/Watchlist.svelte, Alerts.svelte, Positions.svelte, wl-symbols.ts, side-panel.css):
// one row per broker symbol + no duplicate add, "not at broker" / "waiting" states instead of dashes, the bid flash
// fades out (and is off with reduced motion), alert input validation + list, a calm empty history state. The orders
// card keeps the look of the mt5-panel-ui-polish work (positions.css); side-panel.css does not restyle it.
// AUDNZD = a watchlist name the broker does not have (never quoted earlier in the suite, so no leftover quote)
module.exports = async function sidePanelScenario({ A, ipcMain, check, sleep }) {
  const { js, send } = A;
  const added = [], removed = [];
  const onAdd = (_e, s) => added.push(s), onRm = (_e, s) => removed.push(s);
  ipcMain.on('add-symbol', onAdd); ipcMain.on('remove-symbol', onRm);
  const mt5 = { connected: true, listening: true, port: 7788, broker: 'Test', symbols: ['XAUUSDbrex.', 'EURUSDbrex.', 'GBPUSDbrex.'], unknown: ['AUDNZD'] };
  const st = (symbols) => ({ connected: true, loggedIn: true, stage: 'connected', symbols, traySymbol: 'XAUUSD', source: 'mt5', invalid: [], mt5 });
  const q = (symbol, bid) => ({ symbol, time: new Date().toISOString(), bid, ask: bid + 0.3, digits: 2, spread: 0.3, change: 1, changePct: 0.05 });
  try {
    await js(`PT.S.source = 'mt5'; document.querySelector('#tabs [data-tab="market"]').click(); document.getElementById('tab-market').scrollTop = 0; true`);
    send('status', st(['XAUUSD', 'EURUSD', 'AUDNZD', 'XAUUSDBREX.', 'GBPUSD'])); await sleep(250);
    send('quotes', [q('XAUUSD', 3680), q('XAUUSDBREX.', 3680), q('EURUSD', 1.09)]); await sleep(150);
    await js(`(() => { const r = document.querySelector('#wl tr[data-s="XAUUSD"]'); r && r.click(); return 1; })()`); await sleep(300);

    // one row per broker symbol, broker name underneath, one-time merge offer
    const rows = JSON.parse(await js(`JSON.stringify((() => { const t = document.getElementById('wl');
      return { names: [...t.querySelectorAll('tbody tr[data-s]')].map((r) => r.dataset.s), sub: (t.querySelector('tr[data-s="XAUUSD"] .wl-nm small') || {}).textContent || '',
        dup: !!t.querySelector('tr.wl-dup [data-act=merge]'), sticky: getComputedStyle(t.querySelector('thead th')).position }; })())`));
    check('watchlist: XAUUSD + XAUUSDBREX. (same MT5 symbol) show as one row with the broker name under it; merge offered; sticky header',
      JSON.stringify(rows.names) === JSON.stringify(['XAUUSD', 'EURUSD', 'AUDNZD', 'GBPUSD']) && rows.sub === 'XAUUSDbrex.' && rows.dup && rows.sticky === 'sticky', rows);

    // no data: not at the broker vs still waiting — never bare dashes
    const nd = JSON.parse(await js(`JSON.stringify((() => { const c = (s) => document.querySelector('#wl tr[data-s="' + s + '"]');
      return { btc: (c('AUDNZD').querySelector('[data-nd]') || {}).dataset?.nd, btcTxt: c('AUDNZD').textContent, gbp: (c('GBPUSD').querySelector('[data-nd]') || {}).dataset?.nd, gbpTxt: c('GBPUSD').textContent,
        dashes: [...document.querySelectorAll('#wl td')].some((td) => td.textContent.trim() === '—') }; })())`));
    check('watchlist: symbol missing at the broker shows "ไม่มีในโบรกเกอร์", one without a quote yet shows "รอข้อมูล", no dashes',
      nd.btc === 'missing' && /ไม่มีในโบรกเกอร์/.test(nd.btcTxt) && nd.gbp === 'wait' && /รอข้อมูล/.test(nd.gbpTxt) && !nd.dashes, nd);

    // duplicate prevention: the broker name of a symbol already in the list is not added again (toast instead)
    added.length = 0;
    const dupAdd = JSON.parse(await js(`(async () => { document.getElementById('toasts').replaceChildren(); const i = document.getElementById('add-input'); i.value = 'xauusdbrex';
      document.getElementById('add-form').requestSubmit(); await new Promise((r) => setTimeout(r, 200));
      return JSON.stringify({ toast: document.getElementById('toasts').textContent, sym: PT.S.symbol }); })()`));
    await sleep(100);
    check('watchlist: adding a symbol that resolves to one already listed adds nothing and shows a toast', added.length === 0 && /ไม่เพิ่มซ้ำ/.test(dupAdd.toast) && dupAdd.sym === 'XAUUSD', { added, ...dupAdd });
    await js(`(() => { const i = document.getElementById('add-input'); i.value = 'USDJPY'; document.getElementById('add-form').requestSubmit(); return 1; })()`); await sleep(150);
    check('watchlist: a new symbol is still added', added.includes('USDJPY'), added);
    send('status', st(['XAUUSD', 'EURUSD', 'AUDNZD', 'XAUUSDBREX.', 'GBPUSD'])); await js(`(() => { document.querySelector('#wl tr[data-s="XAUUSD"]').click(); return 1; })()`); await sleep(250);

    // bid flash: one short flash that fades out completely (no stuck highlight); none with reduced motion
    await sleep(1100);
    send('quotes', [q('XAUUSD', 3681)]); await sleep(60);
    const f1 = JSON.parse(await js(`JSON.stringify((() => { const td = document.querySelector('#wl tr[data-s="XAUUSD"] td.b'); return { anims: td.getAnimations().length, dir: td.dataset.flash || '' }; })())`));
    await sleep(800);
    const f2 = JSON.parse(await js(`JSON.stringify((() => { const td = document.querySelector('#wl tr[data-s="XAUUSD"] td.b'); return { anims: td.getAnimations().length, dir: td.dataset.flash || '', bg: getComputedStyle(td).backgroundColor }; })())`));
    check('watchlist: bid flash runs once and fades out after ~600ms (nothing left behind)', f1.anims === 1 && f1.dir === 'up' && f2.anims === 0 && !f2.dir && !/38, 166, 154|239, 83, 80/.test(f2.bg), { f1, f2 });
    await sleep(500);
    const f3 = await js(`(async () => { const mm = window.matchMedia; window.matchMedia = (x) => ({ matches: /reduce/.test(x), media: x, addEventListener() {}, removeEventListener() {} });
      window.__mm = mm; return 1; })()`);
    send('quotes', [q('XAUUSD', 3679)]); await sleep(60);
    const rm = await js(`(() => { const n = document.querySelector('#wl tr[data-s="XAUUSD"] td.b').getAnimations().length; window.matchMedia = window.__mm; return n; })()`);
    check('watchlist: no bid flash with prefers-reduced-motion', f3 === 1 && rm === 0, rm);

    // alerts: symbol chip, number validation, same display for any name of the symbol, icon + distance + delete
    const al = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), i = document.getElementById('alert-input'), f = document.getElementById('alert-form');
      PT.S.alerts.length = 0; PT.S.alerts.push({ id: 7001, symbol: 'XAUUSDbrex.', price: 3660, dir: 'down', fired: false });
      document.querySelector('#wl tr[data-s="EURUSD"]').click(); await w(150); document.querySelector('#wl tr[data-s="XAUUSD"]').click(); await w(200);
      const out = { chip: document.getElementById('alert-sym').textContent };
      i.value = 'abc'; i.dispatchEvent(new Event('input')); f.requestSubmit(); await w(100);
      out.invalid = i.getAttribute('aria-invalid') === 'true' && /ตัวเลข/.test(document.getElementById('alert-err').textContent); out.nAfterBad = PT.S.alerts.length;
      i.value = '3,700.5'; i.dispatchEvent(new Event('input')); f.requestSubmit(); await w(150);
      out.added = PT.S.alerts.map((a) => a.price); out.errGone = !document.getElementById('alert-err').textContent;
      const rows = [...document.querySelectorAll('#alerts li.al-row')];
      out.rows = rows.map((r) => ({ dir: r.dataset.dir, txt: r.querySelector('.al-main').textContent, dist: (r.querySelector('.al-dist') || {}).textContent || '', del: !!r.querySelector('button.al-del[aria-label]'), ic: !!r.querySelector('.al-ic svg') }));
      return JSON.stringify(out); })()`));
    check('alerts: symbol chip, bad number refused with a message, "3,700.5" accepted',
      al.chip === 'XAUUSD' && al.invalid && al.nAfterBad === 1 && JSON.stringify(al.added) === JSON.stringify([3660, 3700.5]) && al.errGone, al);
    check('alerts: rows (incl. one saved under the broker name) show XAUUSD, ≤/≥ icon, distance from the price, delete button',
      al.rows.length === 2 && al.rows.every((r) => /XAUUSD(?!b)/.test(r.txt) && !/brex/.test(r.txt) && r.del && r.ic && /%\)/.test(r.dist)) && al.rows.some((r) => r.dir === 'down' && /≤/.test(r.txt)) && al.rows.some((r) => r.dir === 'up' && /≥/.test(r.txt)), al.rows);
    await js(`document.querySelector('#alerts button.al-del').click(); PT.S.alerts.length = 0; true`);

    // orders: zero closed trades → a calm empty state (no "0%" / "+0.00" stats line)
    ipcMain.removeHandler('mt5-deals'); ipcMain.handle('mt5-deals', () => []);
    send('positions', { acct: { currency: 'USD', balance: 951.71, equity: 951.71, margin: 0, free: 951.71, demo: false, leverage: 2000 }, positions: [], orders: [] }); await sleep(1300);
    await js(`(() => { const c = document.querySelector('#positions-panel input[data-o=hist]'); if (c && !c.checked) c.click(); return 1; })()`); await sleep(700);
    const ho = JSON.parse(await js(`JSON.stringify((() => { const el = document.getElementById('positions-panel'), e = el.querySelector('[data-empty=hist]');
      return { empty: !!e, txt: e ? e.textContent : '', sum: !!el.querySelector('.pos-sum'), zero: /ชนะ\\s*0%/.test(el.textContent), badges: /อ่านอย่างเดียว/.test(el.textContent) && !!el.querySelector('.pos-acc.real'),
        grid: getComputedStyle(el.querySelector('.pos-acct')).display }; })())`));
    check('orders: no closed trades → calm empty state instead of "0 ครั้ง · ชนะ 0%"; badges kept; account row keeps the mt5-panel-ui-polish layout (flex, not the WIP grid)', ho.empty && /ยังไม่มีออเดอร์ที่ปิด/.test(ho.txt) && !ho.sum && !ho.zero && ho.badges && ho.grid === 'flex', ho);
    await js(`PT.SETUP && PT.SETUP.close(); 1`); await sleep(150);
    await A.shot('side-panel');

    // merge the duplicate rows (one click): the extra watchlist entry is removed
    removed.length = 0;
    await js(`document.querySelector('#wl tr.wl-dup [data-act=merge]').click(); true`); await sleep(150);
    check('watchlist: "รวมแถว" removes the duplicate entry only', JSON.stringify(removed) === JSON.stringify(['XAUUSDBREX.']), removed);
    await js(`(() => { const c = document.querySelector('#positions-panel input[data-o=hist]'); if (c && c.checked) c.click(); document.getElementById('toasts').replaceChildren(); return 1; })()`);
  } finally {
    ipcMain.removeListener('add-symbol', onAdd); ipcMain.removeListener('remove-symbol', onRm);
    send('status', { connected: true, loggedIn: true, stage: 'connected', symbols: ['XAUUSD'], traySymbol: 'XAUUSD', source: 'mt5', mt5: { connected: true, listening: true, port: 7788, broker: 'Test', symbols: ['XAUUSD'] } });
    await sleep(200);
  }
};
