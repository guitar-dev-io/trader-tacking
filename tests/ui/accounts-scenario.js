// UI scenario: two MT5 accounts at once. Two REAL bridges (gen/main/mt5.js) listen on two ports, two mocked EAs
// connect to them (one USD account, one USC cent account), and the account view the main process pushes
// ('accounts') is built from those bridges. Checks the status-bar chips, the per-account / "all accounts" positions
// view (USC → USD, other currencies apart), the main chart's account choice (chart-request carries the account),
// the dashboard widget account picker and the journal account filter.
const net = require('node:net'), path = require('node:path');

module.exports = async function accountsScenario({ ROOT, A, ipcMain, check, sleep, reqs }) {
  const { js, send, shot } = A;
  const mt5 = require(path.join(ROOT, 'gen', 'main', 'mt5.js'));
  const ACC = require(path.join(ROOT, 'gen', 'main', 'mt5-accounts.js'));
  const p1 = 21000 + Math.floor(Math.random() * 2000), p2 = p1 + 1;
  const accounts = [{ id: 'a1', nickname: 'บัญชีหลัก', port: p1, mt5Folder: '', autoLaunch: true, enabled: true }, { id: 'a2', nickname: 'เซ็นต์', port: p2, mt5Folder: '/x/MT5-Accounts/a2', autoLaunch: true, enabled: true }];
  const bridges = { a1: mt5.createBridge('a1'), a2: mt5.createBridge('a2') }, pos = { a1: null, a2: null };
  const view = () => {
    const prim = ACC.pickAccount(accounts, (id) => bridges[id].status().connected);
    return { list: accounts.map((a) => { const s = bridges[a.id].status(), l = bridges[a.id].link();
      return { ...s, port: a.port, id: a.id, nickname: a.nickname, enabled: a.enabled, autoLaunch: a.autoLaunch, mt5Folder: a.mt5Folder, primary: prim && prim.id === a.id,
        state: ACC.connState({ enabled: true, connected: s.connected, eaBuild: s.eaBuild, bundled: 105, backoffUntil: l.backoffUntil, lostAt: l.lostAt, running: false, now: Date.now() }) }; }),
      positions: { ...pos } };
  };
  const push = () => send('accounts', view());
  const hooks = (id) => ({ symbols: () => ['XAUUSD'], quote() {}, chart() {}, status: push, positions: (p) => { pos[id] = p; push(); } });
  bridges.a1.start(p1, hooks('a1')); bridges.a2.start(p2, hooks('a2'));
  ipcMain.removeHandler('mt5-accounts'); ipcMain.handle('mt5-accounts', () => view());
  const ops = []; ipcMain.removeHandler('mt5-accounts-set'); ipcMain.handle('mt5-accounts-set', (_e, op) => { ops.push(op); return accounts; });
  await sleep(150);
  const ea = (port, hello) => new Promise((res) => { const s = net.connect(port, '127.0.0.1'); s.setEncoding('utf8'); s.on('connect', () => { s.write(JSON.stringify(hello) + '\n'); res(s); }); });
  const e1 = await ea(p1, { t: 'hello', v: 3, build: 105, caps: ['pos', 'deals'], broker: 'Broker A', company: 'Broker A', server: 'A-Live', login: 1111, currency: 'USD', port: p1, offset: 0, symbols: ['XAUUSD'] });
  const e2 = await ea(p2, { t: 'hello', v: 3, build: 104, caps: ['pos', 'deals'], broker: 'Broker B', server: 'B-Cent', login: 2222, currency: 'USC', port: p2, offset: 0, symbols: ['XAUUSDc'] });
  await sleep(150);
  const P = (ticket, s, profit) => ({ ticket, s, side: 'buy', vol: 0.1, open: 4000, sl: 3990, tp: 4020, price: 4005, profit, swap: 0, time: 1.7e9 });
  e1.write(JSON.stringify({ t: 'pos', acct: { currency: 'USD', balance: 1000, equity: 1050, margin: 40, free: 1010 }, positions: [P(11, 'XAUUSD', 50)], orders: [] }) + '\n');
  e2.write(JSON.stringify({ t: 'pos', acct: { currency: 'USC', balance: 100000, equity: 95000, margin: 500, free: 94500 }, positions: [P(21, 'XAUUSDc', -5000), P(22, 'XAUUSDc', 0)], orders: [] }) + '\n');
  await sleep(300);
  const v = view();
  await js(`PT.S.source = 'mt5'; true`);   // before the status push: the chips' visibility is derived from it when conn changes (an earlier check leaves 'vcg')
  send('status', { connected: true, loggedIn: true, stage: 'connected', symbols: ['XAUUSD'], traySymbol: 'XAUUSD', source: 'mt5', mt5: v.list[0], accounts: v.list });
  send('positions', pos.a1);
  await sleep(1300);

  // status bar: one chip per account with its state
  const bar = JSON.parse(await js(`JSON.stringify([...document.querySelectorAll('#acc-bar .acc-chip')].map((b) => ({ id: b.dataset.acc, st: b.dataset.state, t: b.textContent })))`));
  check('accounts: status bar shows each account (connected / EA old)', bar.length === 2 && bar[0].st === 'connected' && bar[1].st === 'ea-old' && /บัญชีหลัก/.test(bar[0].t) && /EA รุ่นเก่า/.test(bar[1].t), bar);
  await shot('accounts-statusbar');

  // positions: per account + all accounts
  const pv = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), sel = document.querySelector('#positions-panel [data-o=acc]'); if (!sel) return JSON.stringify({ sel: false });
    const r = { sel: true, opts: sel.options.length };
    sel.value = 'a2'; sel.dispatchEvent(new Event('change', { bubbles: true })); await w(1200);
    r.a2rows = document.querySelectorAll('#positions-panel tr[data-ticket]').length; r.a2usc = /USC/.test(document.getElementById('positions-panel').textContent);
    const s2 = document.querySelector('#positions-panel [data-o=acc]'); s2.value = 'all'; s2.dispatchEvent(new Event('change', { bubbles: true })); await w(1200);
    const all = document.querySelector('#positions-panel [data-view=all]');
    r.all = !!all; r.accRows = all ? all.querySelectorAll('tr[data-acc]').length : 0;
    r.tot = all ? [...all.querySelectorAll('.pos-tot [data-cur]')].map((d) => d.dataset.cur + ' ' + d.textContent.replace(/\\s+/g, ' ')) : [];
    return JSON.stringify(r); })()`));
  check('accounts: positions per account (cent account in USC)', pv.sel && pv.opts === 4 && pv.a2rows === 2 && pv.a2usc, pv);
  check('accounts: "all accounts" totals — USC converted to USD (1000 + 100000 USC = $2,000.00)', pv.all && pv.accRows >= 4 && pv.tot.length === 1 && /^USD .*Balance \$2,000\.00 .*Equity \$2,000\.00/.test(pv.tot[0]) && /USC 1 บัญชี/.test(pv.tot[0]), pv);
  await shot('accounts-positions-all');
  await js(`(() => { const s = document.querySelector('#positions-panel [data-o=acc]'); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);

  // the main chart reads account a2 → its chart request carries the account
  const n0 = reqs.length;
  await js(`PT.ACCOUNTS.setChartAccount('a2'); true`); await sleep(300);
  const r2 = reqs.slice(n0).filter((r) => (r.slot || 'main') === 'main');
  check('accounts: main chart switched to account a2 → chart-request has account a2', r2.length > 0 && r2.every((r) => r.account === 'a2'), r2.map((r) => r.account));
  await js(`PT.ACCOUNTS.setChartAccount(''); true`); await sleep(200);
  const r3 = reqs.slice(-1)[0];
  check('accounts: automatic again → no account in the request (main picks the first connected)', r3 && r3.account === undefined, r3 && r3.account);

  // dashboard widget: account picker in its settings
  const wd = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); PT.PAGES.open('dashboard'); await w(400);
    const b = document.querySelector('.wd-chart .wd-set') || document.querySelector('.wd .wd-set'); if (!b) return JSON.stringify({ widget: false }); b.click(); await w(200);
    const s = document.querySelector('.wd-pop .p-acc'); const r = { widget: true, picker: !!s, opts: s ? s.options.length : 0 };
    document.querySelector('.wd-pop .p-ok')?.click(); PT.PAGES.close('dashboard'); await w(150); return JSON.stringify(r); })()`));
  check('accounts: dashboard widget can choose which account feeds it', wd.widget && wd.picker && wd.opts === 3, wd);

  // settings: accounts section lists both
  const st = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); PT.openSettings('accounts'); await w(400);
    const rows = document.querySelectorAll('#st-accounts section[data-acc]').length, add = !!document.getElementById('st-acc-add');
    const port = document.querySelector('#st-accounts [data-acc=a2] .acc-port input'); port.value = '7799'; port.dispatchEvent(new Event('change', { bubbles: true })); await w(150);
    document.getElementById('modal-settings').classList.add('hidden'); return JSON.stringify({ rows, add }); })()`));
  check('accounts: settings list both accounts, port change goes to the main process', st.rows === 2 && st.add && ops.some((o) => o.op === 'update' && o.id === 'a2' && o.patch.port === 7799), { st, ops });

  // setup: "add account" helper with Thai steps (Mac note on a Mac)
  const su = JSON.parse(await js(`(() => { PT.SETUP.open(); const card = !!document.querySelector('#setup [data-path=accounts]'); PT.SETUP.open('accounts', 0); const t = document.querySelector('#setup .su-body').textContent;
    PT.SETUP.open('accounts', 1); const btn = !!document.querySelector('#setup [data-act=acc-add]'); PT.SETUP.close(true); return JSON.stringify({ card, btn, port: /พอร์ต/.test(t), login: /login/.test(t), mac: /ยังไม่ได้ทดสอบบนเครื่องจริง/.test(t) }); })()`));
  check('accounts: setup "เพิ่มบัญชี MT5" helper (copy MT5, EA, next port, user logs in)', su.card && su.btn && su.port && su.login && (process.platform === 'win32' || su.mac), su);

  // journal: account filter
  ipcMain.removeHandler('journal-get');
  ipcMain.handle('journal-get', () => ({ account: { currency: 'USD', server: 'A-Live' }, snapshots: [], status: { state: 'ok' }, accounts: [{ id: 'a1', nickname: 'บัญชีหลัก', currency: 'USD' }, { id: 'a2', nickname: 'เซ็นต์', currency: 'USC' }],
    deals: [
      { ticket: 1, pos: 1, s: 'XAUUSD', side: 'buy', entry: 'in', vol: 0.1, price: 4000, profit: 0, commission: 0, swap: 0, time: Math.floor(Date.now() / 1000) - 7200, acc: 'a1' },
      { ticket: 2, pos: 1, s: 'XAUUSD', side: 'sell', entry: 'out', vol: 0.1, price: 4010, profit: 10, commission: 0, swap: 0, time: Math.floor(Date.now() / 1000) - 3600, acc: 'a1' },
      { ticket: 3, pos: 2, s: 'XAUUSDc', side: 'buy', entry: 'in', vol: 0.1, price: 4000, profit: 0, commission: 0, swap: 0, time: Math.floor(Date.now() / 1000) - 7000, acc: 'a2' },
      { ticket: 4, pos: 2, s: 'XAUUSDc', side: 'sell', entry: 'out', vol: 0.1, price: 3990, profit: -1000, commission: 0, swap: 0, time: Math.floor(Date.now() / 1000) - 3000, acc: 'a2' }] }));
  const jr = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); localStorage.setItem('jr.sample', 'false'); PT.PAGES.open('journal'); await w(900);
    const sel = document.querySelector('.jr-acc'); if (!sel) { PT.PAGES.close('journal'); return JSON.stringify({ sel: false }); }
    const rows = () => document.querySelectorAll('#jr-trades tbody tr').length;
    const r = { sel: true, opts: sel.options.length, all: rows() };
    sel.value = 'a2'; sel.dispatchEvent(new Event('change', { bubbles: true })); await w(300); r.a2 = rows(); r.usc = /USC/.test(document.getElementById('jr-trades').textContent);
    const s2 = document.querySelector('.jr-acc'); s2.value = ''; s2.dispatchEvent(new Event('change', { bubbles: true })); await w(200); PT.PAGES.close('journal'); return JSON.stringify(r); })()`));
  check('accounts: journal account filter (all / each)', jr.sel && jr.opts === 3 && jr.all === 2 && jr.a2 === 1 && jr.usc, jr);
  ipcMain.removeHandler('journal-get'); ipcMain.handle('journal-get', () => ({ account: null, deals: [], snapshots: [], status: { state: 'ready' } }));

  // one EA drops → its chip leaves "connected", the other stays
  e2.destroy(); await sleep(300);
  const bar2 = JSON.parse(await js(`JSON.stringify([...document.querySelectorAll('#acc-bar .acc-chip')].map((b) => b.dataset.state))`));
  check('accounts: EA of one account drops → reconnecting, the other stays connected', bar2[0] === 'connected' && bar2[1] === 'reconnecting', bar2);
  e1.destroy(); bridges.a1.stop(); bridges.a2.stop();
  send('accounts', { list: [], positions: {} });
  await js(`localStorage.removeItem('posAcc'); localStorage.removeItem('jr.acc'); true`);
};
