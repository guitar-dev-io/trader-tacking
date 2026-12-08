// UI scenario: trading actions (src/app/trading.ts, Positions.svelte bulk bar, OrderTicket.svelte, TradeConfirm.svelte, Settings).
// NO real order is ever sent: the main process handlers `mt5-trade` and `trade-settings` are MOCKED here (they record every call
// and can fail one order), so the whole suite only checks what the window shows and what it asks the main process to send.
module.exports = async function tradingScenario({ A, ipcMain, check, sleep }) {
  const { js, send } = A;
  const calls = [], patches = [], cfg = { enabled: false, live: false, terms: 0, maxExposure: 0 };
  ipcMain.removeHandler('trade-settings');
  ipcMain.handle('trade-settings', (_e, p) => {
    if (p) {
      patches.push(p);
      if (p.acceptTerms) cfg.terms = 1;
      if (typeof p.enabled === 'boolean') { cfg.enabled = p.enabled && cfg.terms >= 1; if (!cfg.enabled) cfg.live = false; }
      if (typeof p.live === 'boolean') cfg.live = p.live && cfg.enabled;
      if (typeof p.maxExposure === 'number') cfg.maxExposure = p.maxExposure;
    }
    return { ...cfg };
  });
  ipcMain.removeHandler('mt5-trade');
  ipcMain.handle('mt5-trade', (_e, req) => {
    calls.push(JSON.parse(JSON.stringify(req)));
    // ticket 12 is rejected by the (fake) broker, everything else succeeds
    const results = req.items.map((it, i) => { const key = 'ticket' in it ? String(it.ticket) : '#' + i; return it.ticket === 12 ? { key, ok: false, error: 'rejected: market closed (fake)' } : { key, ok: true, ticket: 9000 + i }; });
    return { accounts: [{ id: req.accounts[0], nickname: 'ทดลอง', ok: true, demo: true, results }] };
  });
  const P = (ticket, s, side, vol, dg) => ({ ticket, s, side, vol, open: side === 'buy' ? 4000 : 4010, sl: 0, tp: 0, price: 4005, profit: 5, swap: 0, time: 1.7e9, dg });
  const snap = (demo) => ({ acct: { currency: 'USD', balance: 1000, equity: 1005, margin: 10, free: 995, demo },
    positions: [P(11, 'XAUUSD', 'buy', 0.1, 2), P(12, 'XAUUSD', 'sell', 0.2, 2), P(13, 'EURUSD', 'buy', 0.05, 5)], orders: [] });
  const push = async (demo) => {
    const s = snap(demo);
    send('accounts', { list: [{ id: 't1', nickname: 'ทดลอง', enabled: true, connected: true, state: 'connected', primary: true, eaBuild: 110, currency: 'USD', port: 7788, autoLaunch: true, mt5Folder: '' }], positions: { t1: s } });
    send('positions', s); await sleep(1300);
  };
  const click = (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
  const setv = (sel, v) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.value = ${JSON.stringify(String(v))}; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return true; })()`);
  const J = async (code) => JSON.parse(await js(`JSON.stringify(${code})`));
  const modal = () => J(`(() => { const m = document.querySelector('[data-trade-modal]'); if (!m) return null; return { state: m.dataset.tradeModal, rows: m.querySelectorAll('tr[data-row]').length, text: m.textContent.replace(/\\s+/g, ' '), acct: (m.querySelector('[data-acct]') || {}).dataset?.acct,
    blocked: !!m.querySelector('[data-blocked]'), confirm: !!m.querySelector('[data-act=confirm]'), confirmOff: !!(m.querySelector('[data-act=confirm]') || {}).disabled,
    res: [...m.querySelectorAll('.tc-res')].map((c) => c.dataset.res) }; })()`);
  const sel = (...t) => js(`(() => { document.querySelectorAll('#positions-panel [data-sel]').forEach((c) => { if (c.checked) c.click(); }); ${JSON.stringify(t)}.forEach((x) => document.querySelector('#positions-panel [data-sel="' + x + '"]').click()); return 1; })()`);
  // the orders panel keeps the last MT5 data for later scenarios (reference prices check it): put it back at the end
  const before = JSON.parse(await js(`JSON.stringify(PT.POSITIONS.data())`));
  try {
    await js(`PT.S.source = 'mt5'; document.querySelector('#tabs [data-tab="market"]').click(); true`);
    await push(true); await js(`PT.TRADING.refresh()`); await sleep(300);
    // 1. trading is OFF by default: read-only badge, no checkboxes, no bulk bar, no order ticket
    const off = await J(`({ bulk: !!document.querySelector('#positions-panel [data-bulk]'), boxes: document.querySelectorAll('#positions-panel [data-sel]').length, ticket: !!document.querySelector('[data-order-ticket]'),
      badge: (document.querySelector('#positions-panel .pos-ro') || {}).textContent, rows: document.querySelectorAll('#positions-panel tr[data-ticket]').length })`);
    check('trading: off by default — read-only badge, no checkboxes, no bulk bar, no order ticket', !off.bulk && off.boxes === 0 && !off.ticket && /อ่านอย่างเดียว/.test(off.badge) && off.rows === 3, off);
    check('trading: off → asking to close is refused', (await J(`PT.TRADING.closeAll()`)) === false);
    check('trading: off → no confirmation window, no call', !(await modal()) && calls.length === 0, calls);
    // 2. Settings: enabling needs the rules screen first; declining keeps it off
    await js(`PT.openSettings('conn'); true`); await sleep(500);
    check('trading settings: switch + notice + max exposure + live phrase exist; off by default', await J(`!!document.getElementById('st-tradeon') && !document.getElementById('st-tradeon').checked && !!document.getElementById('st-trademax') && !!document.getElementById('st-tradelive-phrase') && !!document.querySelector('[data-trade-notice]')`));
    await click('#st-tradeon'); await sleep(300);
    check('trading settings: switching on shows the rules screen (nothing enabled yet)', await J(`!!document.querySelector('[data-trade-rules]') && /ผู้รับผิดชอบเพียงผู้เดียว/.test(document.querySelector('[data-trade-rules]').textContent)`) && !cfg.enabled);
    await click('[data-trade-rules] [data-act=decline]'); await sleep(300);
    check('trading settings: declining the rules keeps trading off', !cfg.enabled && patches.length === 0 && await J(`!document.querySelector('[data-trade-rules]') && !document.getElementById('st-tradeon').checked`), patches);
    await click('#st-tradeon'); await sleep(300); await click('[data-trade-rules] [data-act=accept]'); await sleep(500);
    check('trading settings: accepting records the terms and turns trading on', cfg.enabled && cfg.terms === 1 && patches.some((p) => p.acceptTerms === true && p.enabled === true) && await J(`document.getElementById('st-tradeon').checked`), { cfg, patches });
    await js(`document.getElementById('modal-settings').classList.add('hidden'); true`);
    await sleep(1300);
    // 3. trading on: checkboxes, bulk bar, DEMO badge, order ticket with the notice
    const on = await J(`({ bulk: !!document.querySelector('#positions-panel [data-bulk]'), boxes: document.querySelectorAll('#positions-panel [data-sel]').length, ticket: !!document.querySelector('[data-order-ticket]'),
      notice: !!document.querySelector('[data-order-ticket] [data-notice]'), mode: (document.querySelector('#positions-panel .pos-ro') || {}).dataset?.mode })`);
    check('trading: on (demo account) → checkboxes, bulk bar, DEMO badge, order ticket with the notice', on.bulk && on.boxes === 3 && on.ticket && on.notice && on.mode === 'demo', on);
    // 4. bulk close: confirmation lists every order; cancel sends nothing; confirm sends ONE call with 3 items and shows per-order results
    await sel(11, 12, 13);
    check('trading: ticking 3 rows counts 3 (row click does not toggle the box)', await J(`/เลือก 3/.test(document.querySelector('[data-sel-count]').textContent)`));
    await click('[data-act=close-sel]'); await sleep(250);
    let m = await modal();
    check('trading: "ปิดที่เลือก" opens the confirmation with 3 orders and the DEMO badge', m && m.state === 'confirm' && m.rows === 3 && m.acct === 'demo' && /XAUUSD/.test(m.text) && /EURUSD/.test(m.text) && /รวม 0\.35 lot/.test(m.text) && m.confirm && !m.confirmOff, m);
    await click('[data-trade-modal] [data-act=cancel]'); await sleep(200);
    check('trading: cancel closes the window and sends nothing', !(await modal()) && calls.length === 0, calls);
    await sel(11, 12, 13); await click('[data-act=close-sel]'); await sleep(250); await click('[data-trade-modal] [data-act=confirm]'); await sleep(500);
    m = await modal();
    check('trading: confirm sends one call with the 3 close orders for the shown account', calls.length === 1 && calls[0].accounts.join() === 't1' && calls[0].items.length === 3 && calls[0].items.every((i) => i.op === 'close'), calls);
    check('trading: result table shows each order — 2 ok, 1 failed with its reason', m && m.state === 'done' && m.res.join() === 'ok,fail,ok' && /rejected: market closed/.test(m.text) && /สำเร็จ 2 · ไม่สำเร็จ 1/.test(m.text), m);
    await click('[data-trade-modal] [data-act=close]'); await sleep(200);
    // 5. bulk TP/SL: a wrong-direction value blocks the whole batch (nothing sent); a valid one is sent as modify items
    calls.length = 0;
    await sel(11, 12); await setv('[data-o=bsl]', 4010); await click('[data-act=sltp-sel]'); await sleep(250);
    m = await modal();
    check('trading: SL above the price of a BUY is blocked — no confirm button, reason shown', m && m.state === 'blocked' && m.blocked && !m.confirm && /SL ต้องต่ำกว่าราคา/.test(m.text), m);
    await click('[data-trade-modal] [data-act=close]'); await sleep(150);
    check('trading: blocked batch sends nothing', calls.length === 0, calls);
    await sel(11, 13); await setv('[data-o=bsl]', 3995); await setv('[data-o=btp]', 4015); await click('[data-act=sltp-sel]'); await sleep(250);
    m = await modal();
    check('trading: blank TP box keeps the TP, SL/TP valid for 2 rows → confirmation with 2 orders', m && m.state === 'confirm' && m.rows === 2, m);
    await click('[data-trade-modal] [data-act=cancel], [data-trade-modal] [data-act=close]'); await sleep(150);
    await sel(11); await setv('[data-o=bsl]', 3995); await setv('[data-o=btp]', 4015); await click('[data-act=sltp-sel]'); await sleep(250);
    m = await modal();
    check('trading: valid SL/TP → confirmation shows old → new values', m && m.state === 'confirm' && m.rows === 1 && /3995/.test(m.text) && /4015/.test(m.text), m);
    await click('[data-trade-modal] [data-act=confirm]'); await sleep(400);
    check('trading: valid SL/TP is sent as one modify item', calls.length === 1 && calls[0].items[0].op === 'modify' && calls[0].items[0].sl === 3995 && calls[0].items[0].tp === 4015, calls);
    await click('[data-trade-modal] [data-act=close]'); await sleep(150);
    // 6. limits: 21 orders, 11 lots
    calls.length = 0;
    const many = (n, vol) => JSON.stringify(Array.from({ length: n }, () => ({ op: 'open', symbol: 'XAUUSD', side: 'buy', type: 'market', vol, price: 0, sl: 0, tp: 0 })));
    await js(`PT.TRADING.open(${many(21, 0.01)}, []); true`); await sleep(250);
    m = await modal();
    check('trading: 21 orders are blocked in one batch', m && m.state === 'blocked' && /ไม่เกิน 20/.test(m.text) && !m.confirm, m);
    await click('[data-trade-modal] [data-act=close]'); await sleep(150);
    await js(`PT.TRADING.open(${many(1, 11)}, []); true`); await sleep(250);
    m = await modal();
    check('trading: 11 lots in one order is blocked', m && m.state === 'blocked' && /เกิน 10 lot/.test(m.text) && !m.confirm, m);
    await click('[data-trade-modal] [data-act=close]'); await sleep(150);
    check('trading: blocked limits send nothing', calls.length === 0, calls);
    // 7b. one-click Buy | Sell on the chart (OneClick.svelte): confirm first by default; ⚡ sends at once through the same checks
    const oc = await J(`(() => { const b = document.querySelector('[data-one-click]'); return { shown: !!b && !b.closest('.hidden'), buy: !!document.querySelector('[data-act=oc-buy]'), sell: !!document.querySelector('[data-act=oc-sell]') }; })()`);
    check('trading: one-click Buy | Sell panel on the chart while trading is on', oc.shown && oc.buy && oc.sell, oc);
    await setv('[data-one-click] input', '0.03'); await sleep(100);
    await click('[data-act=oc-buy]'); await sleep(250);
    m = await modal();
    check('trading: one-click BUY (⚡ off) opens the confirmation with one market order', m && m.state === 'confirm' && m.rows === 1 && /Buy Market/.test(m.text) && /0\.03 lot/.test(m.text) && calls.length === 0, m);
    await click('[data-trade-modal] [data-act=cancel]'); await sleep(150);
    await click('[data-act=oc-instant]'); await sleep(250);
    const wn = await J(`(() => { const d = document.querySelector('[data-oc-warn]'), on = document.querySelector('[data-act=oc-on]'); return { open: !!d, live: !!d && /LIVE|DEMO/.test(d.textContent), locked: !!on && on.disabled, still: document.querySelector('[data-one-click]').dataset.instant }; })()`);
    check('trading: turning ⚡ on opens a warning to read; its on button waits for "read"', wn.open && wn.live && wn.locked && wn.still === 'false', wn);
    await click('[data-act=oc-read]'); await sleep(100); await click('[data-act=oc-on]'); await sleep(250);
    check('trading: ⚡ on after reading the warning', await J(`document.querySelector('[data-one-click]').dataset.instant === 'true' && !document.querySelector('[data-oc-warn]')`));
    await click('[data-act=oc-sell]'); await sleep(500);
    check('trading: one-click SELL with ⚡ sends one open order at once, no window', calls.length === 1 && calls[0].items.length === 1 && calls[0].items[0].op === 'open' && calls[0].items[0].side === 'sell' && calls[0].items[0].vol === 0.03 && calls[0].items[0].type === 'market' && !(await modal()), calls);
    calls.length = 0;
    const dx = await J(`(() => { const b = document.querySelector('#pos-dock button[aria-label^="ปิด "]'); if (!b) return null; b.click(); return b.getAttribute('aria-label'); })()`); await sleep(500);
    check('trading: with ⚡ on, × in the orders dock closes at once, no window', !!dx && calls.length === 1 && calls[0].items.length === 1 && calls[0].items[0].op === 'close' && !(await modal()), { dx, calls });
    await setv('[data-one-click] input', '11'); await sleep(100);
    check('trading: one-click lot over the limit disables Buy/Sell', await J(`document.querySelector('[data-act=oc-buy]').disabled && document.querySelector('[data-act=oc-sell]').disabled`));
    await setv('[data-one-click] input', '0.0x5a,b'); await sleep(100);
    const lv = await J(`document.querySelector('[data-one-click] input').value`);
    check('trading: one-click lot box takes only a number (letters dropped, comma → point, 2 decimals)', lv === '0.05', lv);
    await click('[data-act=oc-fold]'); await sleep(150);
    const fd = await J(`({ panel: !!document.querySelector('[data-one-click]'), tab: !!document.querySelector('[data-act=oc-open]') })`);
    await click('[data-act=oc-open]'); await sleep(150);
    check('trading: one-click panel folds to a small tab and opens again', !fd.panel && fd.tab && await J(`!!document.querySelector('[data-one-click]')`), fd);
    await setv('[data-one-click] input', '0.01'); await click('[data-act=oc-instant]'); await sleep(150);
    check('trading: ⚡ off at once, no question', await J(`document.querySelector('[data-one-click]').dataset.instant === 'false' && !document.querySelector('[data-oc-warn]')`));
    // 7c. pending order from the chart: right-click low on the chart → Buy Limit / Sell Stop at that price (lot from the panel)
    await setv('[data-one-click] input', '0.02'); await sleep(100);
    const cm = await J(`(() => { const w = document.getElementById('chart-wrap'), r = document.getElementById('chart').getBoundingClientRect();
      w.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + r.width * 0.6, clientY: r.top + r.height * 0.85 }));
      const m = document.querySelector('.ctx-menu:not(.hidden)'); if (!m) return null;
      return { head: (m.querySelector('[data-pend-h]') || {}).textContent || '', opts: [...m.querySelectorAll('[data-pend]')].map((b) => b.dataset.pend) }; })()`);
    check('trading: right-click low on the chart offers Buy Limit / Sell Stop at that price', !!cm && /ออเดอร์รอ @/.test(cm.head) && /0\.02 lot/.test(cm.head) && cm.opts.join() === 'buy-limit,sell-stop', cm);
    await click('.ctx-menu [data-pend=buy-limit]'); await sleep(250);
    m = await modal();
    check('trading: chart Buy Limit opens the confirmation with one limit order', m && m.state === 'confirm' && m.rows === 1 && /Buy Limit XAUUSD 0\.02 lot @/.test(m.text) && !m.blocked, m);
    await click('[data-trade-modal] [data-act=cancel]'); await sleep(150);
    await setv('[data-one-click] input', '0.01'); await sleep(100);
    calls.length = 0;
    // 7. order ticket: the same limits inline, and N=3 ladder → 3 orders in one confirmation
    await setv('[data-f=symbol]', 'XAUUSD'); await setv('[data-f=n]', 21); await sleep(150);
    check('trading ticket: 21 orders → inline error, send button off', await J(`/ไม่เกิน 20/.test((document.querySelector('[data-ticket-err]') || {}).textContent || '') && document.querySelector('[data-act=ticket-send]').disabled`));
    await setv('[data-f=n]', 1); await setv('[data-f=vol]', 11); await sleep(150);
    check('trading ticket: 11 lots → inline error, send button off', await J(`/10 lot/.test((document.querySelector('[data-ticket-err]') || {}).textContent || '') && document.querySelector('[data-act=ticket-send]').disabled`));
    await setv('[data-f=vol]', 0.1); await setv('[data-f=type]', 'limit'); await setv('[data-f=price]', '1000.00'); await setv('[data-f=step]', 50); await setv('[data-f=n]', 3); await setv('[data-f=sl]', 990); await sleep(200);
    check('trading ticket: preview lists the 3 ladder orders', await J(`[...document.querySelectorAll('[data-preview] li')].map((l) => l.textContent).join('|')`).then((t) => /1000/.test(t) && /999\.5/.test(t) && /999/.test(t) && t.split('|').length === 3), await J(`[...document.querySelectorAll('[data-preview] li')].map((l) => l.textContent)`));
    await click('[data-act=ticket-send]'); await sleep(250);
    m = await modal();
    check('trading ticket: N=3 ladder → one confirmation with 3 orders', m && m.state === 'confirm' && m.rows === 3 && m.acct === 'demo', m);
    await click('[data-trade-modal] [data-act=confirm]'); await sleep(400);
    check('trading ticket: confirm sends 3 limit orders at stepped prices in one call', calls.length === 1 && calls[0].items.length === 3 && calls[0].items.every((i) => i.op === 'open' && i.type === 'limit' && i.vol === 0.1 && i.sl === 990) && calls[0].items.map((i) => i.price).join() === '1000,999.5,999', calls);
    await click('[data-trade-modal] [data-act=close]'); await sleep(150);
    // 8. real account: locked until allowed; then it needs the typed word
    calls.length = 0;
    await push(false);
    check('trading: real account without permission → "บัญชีจริง: ล็อก" badge', await J(`(document.querySelector('#positions-panel .pos-ro') || {}).dataset?.mode`) === 'locked');
    await sel(11); await click('[data-act=close-sel]'); await sleep(250);
    m = await modal();
    check('trading: real account not allowed → blocked, no confirm', m && m.state === 'blocked' && m.acct === 'live' && !m.confirm && /บัญชีจริง/.test(m.text), m);
    await click('[data-trade-modal] [data-act=close]'); await sleep(150);
    const bad = await js(`PT.TRADING.setLive(true, 'yes')`);
    check('trading: allowing real accounts needs the typed word LIVE', /LIVE/.test(bad) && !cfg.live && !patches.some((p) => p.live === true));
    await js(`PT.TRADING.setLive(true, 'LIVE')`); await sleep(300); await push(false);
    await sel(11); await click('[data-act=close-sel]'); await sleep(250);
    m = await modal();
    check('trading: real account allowed → one-click confirm (no word to type in the window)', m && m.state === 'confirm' && m.acct === 'live' && !m.confirmOff && !(await J(`!!document.getElementById('tc-phrase')`)), m);
    await click('[data-trade-modal] [data-act=cancel]'); await sleep(150);
    check('trading: cancel on the real account sends nothing', calls.length === 0 && !(await modal()), calls);
    // 9. turning trading off hides everything again
    await js(`PT.TRADING.setLive(false, '')`); await js(`PT.TRADING.setEnabled(false)`); await push(true);
    const end = await J(`({ bulk: !!document.querySelector('#positions-panel [data-bulk]'), boxes: document.querySelectorAll('#positions-panel [data-sel]').length, ticket: !!document.querySelector('[data-order-ticket]') })`);
    check('trading: switching it off hides checkboxes, bulk bar and order ticket', !end.bulk && end.boxes === 0 && !end.ticket && !cfg.enabled && !cfg.live, end);
  } finally {
    send('accounts', { list: [], positions: {} }); send('positions', before); await sleep(300);
  }
};
