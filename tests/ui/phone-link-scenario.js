// UI scenario: "เชื่อมมือถือ" — pair a phone with the desktop in one click and use the same MT5 account.
//  • desktop window (A): Settings → มือถือ → "เชื่อมมือถือ" shows a QR + link; the paired phone is listed; phone orders need an
//    explicit second confirmation; "ยกเลิกการเชื่อมต่อมือถือทั้งหมด" revokes.
//  • phone window: the web build served by the REAL host module (gen/main/remote.js, fake key store, fake MT5 data) opened at the
//    QR link → pairs by itself, uses the desktop's quotes / candles / positions, and an order always shows the confirmation window
//    (even with ⚡ one-click on) before the desktop's trade hook is called.
// NO real order: the host's trade hook here only records the request.
const path = require('path'), fs = require('fs'), os = require('os');
module.exports = async function phoneLinkScenario({ ROOT, A, BrowserWindow, ipcMain, check, sleep }) {
  const { createRemote } = require(path.join(ROOT, 'gen', 'main', 'remote.js'));
  const { createRemoteStore } = require(path.join(ROOT, 'gen', 'main', 'remote-store.js'));
  const { TERMS_VERSION } = require(path.join(ROOT, 'gen', 'mt5-trade.js'));
  const fakeCrypto = { available: () => true, encrypt: (s) => Buffer.from('ENC1:' + [...s].reverse().join('')), decrypt: (b) => [...b.toString().slice(5)].reverse().join('') };
  const port = 22400 + Math.floor(Math.random() * 200), cfg = { enabled: false, port, allowTrade: false }, trades = [];
  const q = (bid) => ({ symbol: 'XAUUSD', time: new Date().toISOString(), bid, ask: bid + 0.3, digits: 2, spread: 30, change: 1, changePct: 0.05 });
  let px = 4321.5;
  const now = Math.floor(Date.now() / 1000 / 3600) * 3600;
  const bars = Array.from({ length: 120 }, (_, i) => { const o = 4300 + Math.sin(i / 9) * 15; return { timeSeconds: now - (119 - i) * 3600, open: o, high: o + 4, low: o - 4, close: o + 1 }; });
  const snap = { at: Date.now(), acct: { currency: 'USD', balance: 1000, equity: 1003, margin: 5, free: 998, demo: true, login: 5550001 },
    positions: [{ ticket: 71, s: 'XAUUSD', side: 'buy', vol: 0.02, open: 4300, sl: 0, tp: 0, price: 4321, profit: 3, swap: 0, time: 1.7e9, dg: 2 }], orders: [] };
  const hooks = {
    quotes: () => ({ XAUUSD: q(px) }), symbols: () => ['XAUUSD'],
    status: () => ({ version: 'test', connected: true, symbols: ['XAUUSD'], mt5: { connected: true, login: 5550001, broker: 'Fake Demo Broker', server: 'Fake-Demo', currency: 'USD' },
      accounts: [{ id: 't1', nickname: 'ทดลอง', state: 'connected', primary: true, connected: true, login: 5550001, currency: 'USD', mt5Folder: '/secret' }], api: { token: 'SECRET' } }),
    positions: async () => snap, deals: async () => [],
    history: async (o) => ({ symbol: o.symbol, history: { candles: bars } }),
    tradeSettings: () => ({ enabled: cfg.allowTrade, live: false, terms: TERMS_VERSION, maxExposure: 0 }),
    trade: async (req, dev) => { if (!cfg.allowTrade) throw new Error('คอมยังไม่อนุญาตให้มือถือส่งออเดอร์'); trades.push({ req, dev }); return { accounts: [{ id: 't1', nickname: 'ทดลอง', ok: true, demo: true, results: req.items.map((_, i) => ({ key: '#' + i, ok: true, ticket: 8800 + i })) }] }; },
  };
  const R = createRemote({ hooks, store: createRemoteStore({ file: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pt-ui-remote-')), 'remote.json'), crypto: fakeCrypto }),
    log: { info() {}, warn() {}, error() {} }, wwwRoot: path.join(ROOT, 'www'), addresses: () => ['127.0.0.1'], pollMs: 500 });
  const tick = setInterval(() => { px += 0.1; R.push(q(px)); }, 300);
  // the desktop's IPC (same shapes as src/main/main.ts)
  const status = () => ({ ...R.status(cfg), allowTrade: cfg.allowTrade, webApp: true });
  const setCalls = [];
  for (const ch of ['remote-status', 'remote-set', 'remote-pair-start', 'remote-pair-cancel', 'remote-revoke', 'remote-revoke-all']) ipcMain.removeHandler(ch);
  ipcMain.handle('remote-status', () => status());
  ipcMain.handle('remote-set', async (_e, p) => { setCalls.push(p); if (typeof p.enabled === 'boolean') { cfg.enabled = p.enabled; await R.start(cfg); } if (typeof p.allowTrade === 'boolean') cfg.allowTrade = p.allowTrade; if (!cfg.enabled) cfg.allowTrade = false; return status(); });
  ipcMain.handle('remote-pair-start', async () => { if (!cfg.enabled || !R.listening()) { cfg.enabled = true; await R.start(cfg); } return R.pairStart(); });
  ipcMain.handle('remote-pair-cancel', () => { R.cancelPair(); return status(); });
  ipcMain.handle('remote-revoke', (_e, id) => { R.revoke(id); return status(); });
  ipcMain.handle('remote-revoke-all', () => { R.revokeAll(); return status(); });

  const { js } = A;
  const J = async (code) => JSON.parse(await js(`(async () => JSON.stringify(await (${code})))()`));
  let P = null;
  try {
    // ---- desktop: one click → QR + link
    await js(`(async () => { document.getElementById('open-settings').click(); await new Promise((r) => setTimeout(r, 300)); document.querySelector('.st-nav [data-st=phone]').click(); await new Promise((r) => setTimeout(r, 300)); return 1; })()`);
    const d0 = await J(`({ nav: !!document.querySelector('.st-nav [data-st=phone]'), btn: !!document.getElementById('st-phone-pair'), qr: !!document.getElementById('st-phone-qr'), trade: (document.getElementById('st-phone-trade') || {}).checked })`);
    check('phone link: Settings has a มือถือ section with the เชื่อมมือถือ button; nothing is shown or allowed before the click', d0.nav && d0.btn && !d0.qr && !d0.trade, d0);
    await js(`document.getElementById('st-phone-pair').click(); 1`); await sleep(700);
    const d1 = await J(`(() => { const p = document.querySelector('#st-phone-qr svg path'); return { qr: !!p, d: p ? p.getAttribute('d').length : 0, link: (document.getElementById('st-phone-link') || {}).value || '', left: (document.getElementById('st-phone-left') || {}).textContent || '' }; })()`);
    check('phone link: the click turns the link on and shows a QR + a one-time link with the code in the #fragment', d1.qr && d1.d > 500 && new RegExp(`^http://127\\.0\\.0\\.1:${port}/app/#pair=[A-Za-z0-9_-]{40,}$`).test(d1.link) && /หมดอายุใน \d+ วินาที/.test(d1.left) && R.listening(), { ...d1, link: d1.link.slice(0, 40) });
    await A.shot('phone-link-qr');

    // ---- phone: open the QR link (the web app served by the desktop) → pairs by itself
    P = new BrowserWindow({ width: 390, height: 844, show: true, webPreferences: { partition: 'phone-link-' + Date.now() } });
    const perrs = []; P.webContents.on('console-message', (e) => { if (e.level === 'error') perrs.push(e.message); });
    await P.loadURL(d1.link);
    const pj = async (code) => JSON.parse(await P.webContents.executeJavaScript(`(async () => JSON.stringify(await (${code})))()`));
    let p1 = null;
    for (let i = 0; i < 40; i++) { await sleep(250); p1 = await pj(`({ src: PT.S.source, st: vcg.remoteStatus().state, hash: location.hash, bid: (PT.S.quotes.XAUUSD || {}).bid || 0, candles: PT.S.candles.length, mobile: document.body.classList.contains('mobile') })`); if (p1.st === 'connected' && p1.bid > 4321 && p1.candles > 50) break; }
    check('phone link: the QR link pairs the phone, switches it to the คอม source and drops the code from the address bar', p1.src === 'host' && p1.st === 'connected' && p1.hash === '' && p1.mobile, p1);
    check('phone link: the phone gets the desktop\'s live quotes and its MT5 candles', p1.bid > 4321 && p1.candles > 50, { bid: p1.bid, candles: p1.candles });
    const d2 = await J(`(async () => { await new Promise((r) => setTimeout(r, 1600)); return { devs: document.querySelectorAll('#st-phone-devs [data-dev]').length, qr: !!document.getElementById('st-phone-qr') }; })()`);
    check('phone link: the desktop lists the paired phone and hides the used QR', d2.devs === 1 && !d2.qr, d2);
    const reuse = await pj(`vcg.remotePair(${JSON.stringify(d1.link)})`);
    check('phone link: the link works once only', reuse.ok === false, reuse);
    // the reused pairing attempt forgot nothing: still paired + connected
    let pp = null;
    for (let i = 0; i < 20; i++) { await sleep(300); pp = await pj(`({ st: vcg.remoteStatus().state, pos: (PT.POSITIONS.data() || { positions: [] }).positions.length, login: (vcg.remoteStatus() || {}).login, acc: (PT.TRADING.ctx() || {}).acc || null })`); if (pp.pos && pp.acc) break; }
    check('phone link: the phone sees the same account (login, open positions) as the desktop', pp.st === 'connected' && pp.pos === 1 && pp.login === 5550001 && pp.acc === 't1', pp);

    // ---- orders: off by default → after the desktop allows it, an order still needs the confirmation window
    await P.webContents.executeJavaScript(`PT.TRADING.refresh()`);
    const t0 = await pj(`({ on: PT.TRADING.enabled() })`);
    check('phone link: phone orders are off by default (the desktop says so)', t0.on === false && trades.length === 0, t0);
    await js(`document.getElementById('st-phone-trade').click(); 1`); await sleep(200);
    const ask = await J(`({ ask: !!document.getElementById('st-phone-trade-ask'), checked: document.getElementById('st-phone-trade').checked })`);
    check('phone link: allowing phone orders asks for a second, explicit confirmation first', ask.ask && !ask.checked && cfg.allowTrade === false, ask);
    await js(`document.getElementById('st-phone-trade-yes').click(); 1`); await sleep(300);
    check('phone link: confirmed → the desktop allows phone orders', cfg.allowTrade === true && setCalls.some((c) => c.allowTrade === true), setCalls);
    await P.webContents.executeJavaScript(`(async () => { await PT.TRADING.refresh(); return 1; })()`); await sleep(1200);
    const item = { op: 'open', symbol: 'XAUUSD', side: 'buy', type: 'market', vol: 0.01, price: 0, sl: 0, tp: 0, comment: 'PT' };
    const m1 = await pj(`(() => { localStorage.setItem('oneClickInstant', 'true'); const ok = PT.TRADING.open([${JSON.stringify(item)}], ['Buy XAUUSD 0.01'], true); const m = document.querySelector('[data-trade-modal]'); return { ok, on: PT.TRADING.enabled(), state: m ? m.dataset.tradeModal : null, confirm: !!(m && m.querySelector('[data-act=confirm]')) }; })()`);
    await sleep(300);
    check('phone link: an order from the phone opens the confirmation window, even with ⚡ one-click; nothing is sent yet', m1.ok && m1.on && m1.state === 'confirm' && m1.confirm && trades.length === 0, { ...m1, sent: trades.length });
    await P.webContents.executeJavaScript(`document.querySelector('[data-trade-modal] [data-act=confirm]').click(); 1`);
    let m2 = null;
    for (let i = 0; i < 20; i++) { await sleep(250); m2 = await pj(`(() => { const m = document.querySelector('[data-trade-modal]'); return { state: m ? m.dataset.tradeModal : null, res: m ? [...m.querySelectorAll('.tc-res')].map((c) => c.dataset.res) : [] }; })()`); if (m2.state === 'done') break; }
    const sent = trades[0] && trades[0].req;
    check('phone link: confirmed → the desktop\'s trade hook gets exactly that order for the shown account, from the paired device', trades.length === 1 && sent.accounts[0] === 't1' && sent.items.length === 1 && sent.items[0].vol === 0.01 && m2.state === 'done', { m2, n: trades.length });
    await P.webContents.executeJavaScript(`document.querySelector('[data-trade-modal] [data-act=close], [data-trade-modal] .x') && document.querySelector('[data-trade-modal] [data-act=close], [data-trade-modal] .x').click(); 1`).catch(() => 0);
    await P.webContents.executeJavaScript(`PT.TRADING.cancel(); 1`);
    await P.webContents.capturePage().then((img) => fs.writeFileSync(path.join(__dirname, 'out', 'phone-link-phone.png'), img.toPNG()));

    // ---- revoke from the desktop: the phone loses access
    await js(`document.getElementById('st-phone-revoke-all').click(); 1`); await sleep(150);
    const r0 = await J(`({ txt: document.getElementById('st-phone-revoke-all').textContent })`);
    check('phone link: "ยกเลิกการเชื่อมต่อมือถือทั้งหมด" asks once more before revoking', /ยืนยัน/.test(r0.txt) && R.status(cfg).devices.length === 1, r0);
    await js(`document.getElementById('st-phone-revoke-all').click(); 1`); await sleep(400);
    let p3 = null;
    for (let i = 0; i < 30; i++) { await sleep(250); p3 = await pj(`({ st: vcg.remoteStatus().state, connect: !document.getElementById('connect').classList.contains('hidden'), text: document.getElementById('connect').textContent })`); if (p3.st === 'revoked') break; }
    const d3 = await J(`({ devs: document.querySelectorAll('#st-phone-devs [data-dev]').length })`);
    check('phone link: revoked on the desktop → the device list is empty and the phone shows it lost access', d3.devs === 0 && R.status(cfg).devices.length === 0 && p3.st === 'revoked' && p3.connect && /ยกเลิก/.test(p3.text), { d3, st: p3.st, connect: p3.connect });
    const after = await pj(`vcg.mt5Trade({ items: [], accounts: ['t1'] }).then(() => 'sent', (e) => e.message)`);
    check('phone link: a revoked phone cannot send an order', typeof after === 'string' && after !== 'sent' && trades.length === 1, after);
    const real = perrs.filter((e) => !/net::|Failed to fetch|WebSocket|offline|ServiceWorker|service worker|sw\.js|blocked by CORS policy/i.test(e));
    check('phone link: no console errors on the phone', real.length === 0, real.slice(0, 3));
  } finally {
    clearInterval(tick);
    if (P && !P.isDestroyed()) P.destroy();
    await js(`document.getElementById('modal-settings').classList.add('hidden'); 1`).catch(() => 0);
    R.stop();
  }
};
