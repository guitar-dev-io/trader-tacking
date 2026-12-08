// UI regression suite: loads the real app (index.html) in Electron with fake IPC, fake quotes and fake candles,
// runs scenarios and exits non-zero on any failure or console error.  Run: xvfb-run -a npx electron tests/ui/run.js
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');
const ROOT = path.join(__dirname, '..', '..'), OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'pt-ui-')));
app.on('window-all-closed', () => {});   // keep running between scenarios (default would quit)
// keep painting when the test window is covered by other windows (another suite running in parallel, the IDE): a fully
// occluded window stops animation frames / IntersectionObserver, so lazy widgets never mount and timing checks stall
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

const results = []; let failed = 0;
const check = (name, ok, info) => { results.push({ name, ok: !!ok, info }); if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info !== undefined ? '  ' + JSON.stringify(info) : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// "s seconds ago, but still today" (local day, as the app's "today" figures): just after midnight the offsets are
// squeezed into the minutes since 00:00, keeping their order, so a fixture of today's deals never lands on yesterday
function todayAgo(s, span = 1000) {
  const now = Math.floor(Date.now() / 1000), d0 = new Date(now * 1000); d0.setHours(0, 0, 0, 0);
  const since = now - Math.floor(d0.getTime() / 1000);
  return now - (since >= span ? s : Math.floor((s * since) / span));
}
// the sample journal account runs on a pinned clock (JOURNALPAGE.sample(on, at)): a Wednesday in mid-month, so the
// calendar month, the ranges and the trades do not depend on the day the suite runs (1st of a month, weekend, …)
const JOURNAL_AT = Date.UTC(2026, 5, 17, 12) / 1000;

// candles in VCG wire format
// random-walk candles in {timeSeconds, open, high, low, close} with a relative step (for any price level)
function walk(n, sec, start, vol = 0.0015, seed = 7) {
  const now = Math.floor(Date.now() / 1000 / sec) * sec; let p = start, x = seed; const out = [];
  for (let i = n; i >= 0; i--) { x = (x * 16807) % 2147483647; const o = p; p = p * (1 + (x / 2147483647 - 0.5) * vol * 2 + Math.sin(i / 25) * vol * 0.3);
    const hi = Math.max(o, p) * (1 + vol * 0.4 * (x % 7) / 7), lo = Math.min(o, p) * (1 - vol * 0.4 * (x % 5) / 5); out.push({ timeSeconds: now - i * sec, open: o, high: hi, low: lo, close: p }); }
  return out;
}
function candles(n, sec, seed, start = 3500, end = Date.now() / 1000) {   // `end`: time of the last bar (default: now)
  const now = Math.floor(end / sec) * sec; let p = start, s = seed; const c = [];
  for (let i = n; i >= 0; i--) {
    const o = p; s = (s * 16807) % 2147483647; p += Math.sin(i / 60) * 0.9 * Math.sqrt(sec / 3600) + ((s / 2147483647) - 0.5) * 4 * Math.sqrt(sec / 3600);
    const e = (v) => ({ scale: 2, value: Math.round(v * 100) });
    c.push({ timeSeconds: String(now - i * sec), open: e(o), high: e(Math.max(o, p) + 0.8), low: e(Math.min(o, p) - 0.8), close: e(p) });
  }
  return c;
}

async function open(file, { width = 1400, height = 900, preload = true, mock = false } = {}) {
  const w = new BrowserWindow({ width, height, show: true, webPreferences: preload ? { preload: path.join(ROOT, 'gen', 'main', 'preload.js'), contextIsolation: true }
    : { partition: 'mobile-' + Date.now() + Math.random(), ...(mock ? { preload: path.join(__dirname, 'capacitor-mock.js'), contextIsolation: false } : {}) } });   // fresh storage, like a new phone
  const errs = []; globalThis.__lastErrs = errs;
  w.webContents.on('console-message', (e) => { if (e.level === 'error') errs.push(e.message); });
  w.webContents.on('preload-error', (_e, p, err) => errs.push('preload ' + err));
  await w.loadFile(file);
  const js = (code) => w.webContents.executeJavaScript(code);
  const send = (ch, d) => w.webContents.send(ch, d);
  const shot = async (name) => fs.writeFileSync(path.join(OUT, name + '.png'), (await w.webContents.capturePage()).toPNG());
  return { w, js, send, shot, errs };
}

app.whenReady().then(async () => {
  const reqs = [];
  ipcMain.handle('save-file', (_e, o) => { globalThis.__savedFile = o; return '/tmp/' + o.defaultName; }); ipcMain.handle('open-file', () => globalThis.__openFile || null);
  ipcMain.handle('mt5-positions', () => null); ipcMain.handle('trade-settings', () => ({ enabled: false, live: false, terms: 0, maxExposure: 0 })); ipcMain.handle('mt5-trade', () => ({ accounts: [] }));   // trading is off in the suite: the trading scenario mocks both (never a real order)
   ipcMain.handle('open-site', (_e, u) => { globalThis.__siteOpened = u; return true; }); ipcMain.handle('mt5-deals', () => []); ipcMain.handle('journal-get', () => ({ account: null, deals: [], snapshots: [], status: { state: 'ready' } })); ipcMain.handle('journal-sync', () => ({ added: 0, state: 'ok' })); ipcMain.handle('mt5-ea-info', () => ({ bundled: 103, running: null, auto: true }));
  const JN = require(path.join(ROOT, 'gen', 'main', 'journal-notes.js')), jnDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'pt-jn-')); let jn = JN.createJournalNotes({ dir: jnDir });
  ipcMain.handle('journal-notes-get', () => jn.view('test')); ipcMain.handle('journal-annotate', (_e, pos, a) => jn.annotate('test', pos, a)); ipcMain.handle('journal-tags', (_e, t) => jn.setTags(t)); ipcMain.handle('journal-shots-on', (_e, on) => jn.setShotsOn(on)); ipcMain.handle('journal-shot', (_e, pos, k) => jn.shot('test', pos, k));
  // my own pictures: a data URL, or null = "capture the chart now" (records which page was in front at that moment)
  ipcMain.handle('journal-shot-add', async (_e, pos, img) => { const w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed() && x.isVisible()) || BrowserWindow.getAllWindows()[0];
    if (img == null) { globalThis.__capPage = await w.webContents.executeJavaScript('PT.PAGES.active()'); return jn.addShot('test', pos, (await w.webContents.capturePage()).toPNG()); }
    const b = JN.fromDataUrl(img); if (!b) throw new Error('not an image'); return jn.addShot('test', pos, b); });
  ipcMain.handle('journal-shot-del', (_e, pos, id) => jn.delShot('test', pos, id));
  ipcMain.handle('get-settings', () => ({ api: {}, webhook: {}, telegram: {}, net: { slowMs: 800, delayMs: 3000, staleSec: 45, stuckSec: 60, notify: false }, version: 'test', source: 'mt5', accounts: [], notices: [] }));
  // multi-account (desktop): one account until the accounts scenario mocks two EAs (tests/ui/accounts-scenario.js)
  ipcMain.handle('mt5-symbols', () => globalThis.__catalog || { from: 'none', list: [] });   // the broker's symbol list (multi-symbol-scenario sets __catalog)
  ipcMain.handle('mt5-accounts', () => ({ list: [], positions: {} })); ipcMain.handle('mt5-accounts-set', () => []); ipcMain.handle('mt5-account-add', () => ({ ok: false, steps: [] })); ipcMain.handle('notice-ack', () => true);
  ipcMain.handle('set-settings', (_e, v) => { globalThis.__savedSettings = v; return true; });
  ipcMain.handle('mt5-update-ea', () => { globalThis.__eaCalls = (globalThis.__eaCalls || []).concat('update'); return { ok: true, steps: [] }; }); ipcMain.handle('mt5-open-editor', () => { globalThis.__eaCalls = (globalThis.__eaCalls || []).concat('editor'); return true; }); ipcMain.handle('notify', () => 0); ipcMain.handle('sign-out', () => true);
  globalThis.__calFetches = 0;   // Forex Factory calendar requests (opt-in: none until the user turns it on)
  ipcMain.handle('fetch-json', (_e, url) => { if (/binance\.vision\/api\/v3\/klines/.test(url || '') && globalThis.__klines) { globalThis.__refUrl = url; return globalThis.__klines; } if (/faireconomy/.test(url || '')) { globalThis.__calFetches++; if (globalThis.__cal) return globalThis.__cal; } throw new Error('offline (test)'); });   // __cal: economic-calendar fixture (smart alerts); __klines: Binance reference candles (ref-scenario)
  // RSS fixtures are built when they are fetched, so "5 / 30 min ago" holds however long the suite has been running
  const iso = (m) => new Date(Date.now() - m * 60000);
  const RSS = () => ({
    'www.fxstreet.com': `<?xml version="1.0"?><rss version="2.0"><channel><title>FXStreet</title>
      <item><title>Gold Price Forecast: XAU/USD rebounds as Fed bets shift</title><link>https://www.fxstreet.com/news/gold-1</link><pubDate>${iso(5).toUTCString()}</pubDate></item>
      <item><title>GBP/JPY: Yen weakens after BoJ comments</title><link>https://www.fxstreet.com/news/gbpjpy-2</link><pubDate>${iso(15).toUTCString()}</pubDate></item></channel></rss>`,
    'www.investing.com': `<?xml version="1.0"?><rss version="2.0"><channel><title>Investing</title>
      <item><title>Gold steadies near record as dollar slips</title><link>https://www.investing.com/news/commodities-news/gold-3</link><pubDate>${iso(30).toISOString().slice(0, 19).replace('T', ' ')}</pubDate></item></channel></rss>`,
    'www.federalreserve.gov': `<?xml version="1.0"?><rss version="2.0"><channel><title>Fed</title>
      <item><title>Federal Reserve issues FOMC statement</title><link>https://www.federalreserve.gov/newsevents/pressreleases/monetary1.htm</link><pubDate>${iso(60).toUTCString()}</pubDate></item></channel></rss>`,
  });
  ipcMain.handle('fetch-text', (_e, url) => { const h = new URL(url).hostname, feeds = RSS(); if (!feeds[h]) throw new Error('offline (test)'); return feeds[h]; });
  ipcMain.on('chart-request', (_e, o) => reqs.push(o));
  ['log', 'chart-data', 'analysis', 'set-source', 'add-symbol', 'remove-symbol', 'set-tray', 'toggle-csv', 'open-csv', 'show-trader', 'reload-trader', 'open-log-file', 'open-log-folder'].forEach((c) => ipcMain.on(c, () => {}));

  try {
    // ------------------------------------------------------------------ desktop app
    const A = await open(path.join(ROOT, 'dist-renderer', 'index.html'));   // the Vite build (npm run build:renderer)
    const { js, send, shot } = A;
    send('status', { connected: true, loggedIn: true, symbols: ['XAUUSD'], traySymbol: 'XAUUSD', source: 'vcg' });
    send('net', { level: 'ok', rtt: 80, feedDelay: 50, lastTickAgo: 1, reconnects: 0, connected: true });
    await sleep(300);
    check('boot: chart requested', reqs.length > 0, reqs[0] && reqs[0].symbol);
    // JOURNAL_ONLY=1: only the "ผลการเทรด" layout scenario (desktop widths + phone), for quick before / after screenshots
    if (process.env.JOURNAL_ONLY) {
      await require('./journal-layout-scenario').desktop({ A, ipcMain, check, sleep });
      await require('./journal-layout-scenario').phone({ open, ROOT, check, sleep });
      fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2)); console.log(`\n${results.length - failed}/${results.length} passed`); app.exit(failed ? 1 : 0); return;
    }
    if (process.env.DASHDEL_ONLY) {
      await require('./dashboard-delete-scenario').desktop({ A, check, sleep });
      const M0 = await open(path.join(ROOT, 'www', 'index.html'), { width: 390, height: 844, preload: false }); await sleep(1500);
      await require('./dashboard-delete-scenario').phone({ M: M0, check, sleep });
      fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2)); console.log(`\n${results.length - failed}/${results.length} passed`); app.exit(failed ? 1 : 0); return;
    }
    // Phase 2: the app adds no globals of its own — everything is reached through window.PT
    const extra = JSON.parse(await js(`(() => { const f = document.createElement('iframe'); f.style.display = 'none'; document.body.appendChild(f);
      const base = new Set(Object.keys(f.contentWindow)); f.remove();
      return JSON.stringify(Object.keys(window).filter((k) => !base.has(k))); })()`));
    const allowed = new Set(['PT', 'vcg', 'Capacitor']);
    check('globals: only PT, vcg, Capacitor are added to window', extra.every((k) => allowed.has(k) || /^bits[A-Z]/.test(k)) && extra.includes('PT'), extra);   // bits*: bits-ui's own layer registry (shadcn Dialog), not the app's
    check('boot: clean default (no analysis overlays on)', await js(`Object.entries(PT.S.an).filter(([k, v]) => v === true && PT.AN_VIEW_KEYS.includes(k)).length === 0`));
    await js(`PT.store.set('setupDone', 1)`);
    const su = JSON.parse(await js(`(() => { PT.SETUP.open(); const cards = document.querySelectorAll('#setup .su-card').length;
      document.querySelector('#setup [data-path=mt5]').click(); const steps = document.querySelectorAll('#setup .su-dots button').length;
      document.querySelector('#setup [data-nav=next]').click(); const h = document.querySelector('#setup h3').textContent;
      document.querySelector('#setup [data-nav=back]').click(); document.querySelector('#setup [data-nav=back]').click();
      const vcgBtn = !document.querySelector('#setup [data-path=vcg]');   // desktop: no VCG WebTrader source (Android / web only)
      PT.SETUP.close(true); return JSON.stringify({ cards, steps, h, vcgBtn, closed: !PT.SETUP.isOpen() }); })()`));
    // connect screen (MT5: EA not connected yet — the desktop app has no VCG source) + settings → source tab
    send('status', { connected: false, loggedIn: false, stage: 'login', symbols: ['XAUUSD'], traySymbol: 'XAUUSD', source: 'mt5', mt5: { connected: false, listening: true, port: 7788, symbols: [] } });
    await new Promise((r) => setTimeout(r, 2800)); await js(`PT.renderConnect(); 1`); await new Promise((r) => setTimeout(r, 200)); await shot('connect-desktop');
    const cn = JSON.parse(await js(`JSON.stringify({ shown: !document.getElementById('connect').classList.contains('hidden'), choices: document.querySelectorAll('#connect [data-src]').length, safe: /รหัสผ่าน/.test(document.getElementById('connect').textContent), guide: !!document.querySelector('#connect [data-cn=guide]') })`));
    check('connect screen: source choices, safety note, guide link', cn.shown && cn.choices >= 2 && cn.safe && cn.guide, cn);
    check('desktop: no VCG anywhere in the source choices (connect screen, source menu)', await js(`(() => { const c = !document.querySelector('#connect [data-src=vcg]'); PT.$('src-pill').click(); const m = !document.querySelector('#src-menu [data-src=vcg]'); document.getElementById('src-menu')?.remove(); const sel = PT.$('src-sel'); return c && m && !(sel && sel.querySelector('[value=vcg]')); })()`));
    // one icon pack: no emoji left in the UI chrome (connect screen, setup start page, source menu, settings nav)
    const emo = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), re = /\\p{Extended_Pictographic}/u, out = {};
      out.connect = re.test(document.getElementById('connect').textContent); out.connectSvg = document.querySelectorAll('#connect svg.ico').length;
      PT.SETUP.open(); await w(100); out.setup = re.test(document.getElementById('setup').textContent); out.setupSvg = document.querySelectorAll('#setup svg.ico').length;
      PT.THEME.set('light'); await w(150); await window.__shot?.('icons-setup-light'); PT.THEME.set('dark'); PT.SETUP.close();
      document.getElementById('src-pill').click(); await w(100); const m = document.getElementById('src-menu'); out.menu = !!m && re.test(m.textContent); out.menuSvg = m ? m.querySelectorAll('svg.ico').length : 0; document.body.click(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); if (m) m.classList.add('hidden');
      out.settingsNav = re.test((document.querySelector('#modal-settings .st-nav') || {}).textContent || '');
      out.unknown = [...document.querySelectorAll('[data-icon]')].filter((i) => !i.querySelector('svg')).map((i) => i.dataset.icon);
      return JSON.stringify(out); })()`));
    check('icons: no emoji in connect / setup / source menu / settings nav (Lucide only)', !emo.connect && !emo.setup && !emo.menu && !emo.settingsNav && emo.connectSvg >= 3 && emo.setupSvg >= 4 && emo.menuSvg >= 3 && !emo.unknown.length, emo);
    await js(`PT.THEME.set('light'); PT.renderConnect(); 1`); await new Promise((r) => setTimeout(r, 250)); await shot('icons-connect-light'); await js(`PT.THEME.set('dark'); 1`);
    await js(`PT.SETUP.open(); 1`); await new Promise((r) => setTimeout(r, 250)); await shot('icons-setup-dark'); await js(`PT.THEME.set('light'); 1`); await new Promise((r) => setTimeout(r, 250)); await shot('icons-setup-light'); await js(`PT.THEME.set('dark'); PT.SETUP.close(); 1`);
    send('status', { connected: true, loggedIn: true, stage: 'connected', symbols: ['XAUUSD'], traySymbol: 'XAUUSD', source: 'mt5', mt5: { connected: true, listening: true, port: 7788, broker: 'Test', symbols: ['XAUUSD'] } });
    await new Promise((r) => setTimeout(r, 200));
    check('connect screen hides once prices flow', await js(`document.getElementById('connect').classList.contains('hidden')`));
    await js(`PT.openSettings(); 1`); await new Promise((r) => setTimeout(r, 300));
    await js(`document.querySelector('.st-nav [data-st=source]') && document.querySelector('.st-nav [data-st=source]').click(); 1`); await new Promise((r) => setTimeout(r, 200)); await shot('settings-source');
    check('settings: source tab with MT5 status, no VCG card on desktop', await js(`!!document.querySelector('[data-sec=source]:not(.hidden) #st-mt5-info') && !!document.querySelector('[data-sec=source] .src-pill') && !document.getElementById('st-src-vcg')`));
    check('settings / setup: no broker brand names in examples', await js(`(() => { PT.SETUP.open('mt5', 1); const t = document.getElementById('setup').textContent + document.querySelector('[data-sec=source]').textContent; PT.SETUP.close(); return !/Exness|\\bXM\\b|Brex/.test(t) && /เซิร์ฟเวอร์ของโบรกเกอร์คุณ/.test(t); })()`));
    await js(`document.querySelector('.st-nav [data-st=conn]').click(); 1`); await new Promise((r) => setTimeout(r, 200));
    check('offline sync: titlebar pill exists, settings has the interval selector (15 min default) and the sync-now button', await js(`!!document.getElementById('sync-pill') && !!document.querySelector('[data-sec=conn] #st-syncnow') && !!document.getElementById('st-syncevery') && document.getElementById('st-syncevery').value === '15'`));
    await js(`document.getElementById('modal-settings').classList.add('hidden'); 1`);
    const winTxt = await js(`(() => { document.documentElement.classList.add('os-win32'); PT.SETUP.open('mt5', 2); const t = document.querySelector('#setup .su-body').textContent; PT.SETUP.open('install', 0); document.querySelector('#setup [data-nav=back]').click(); document.querySelector('#setup [data-path=install]').click(); const w = document.querySelector('#setup h3').textContent; PT.SETUP.close(); document.documentElement.classList.remove('os-win32'); return JSON.stringify({ ctrl: /Ctrl/.test(t) && !/⌘/.test(t), w }); })()`);
    check('windows: Ctrl shortcuts in MT5 guide, install opens on Windows step', JSON.parse(winTxt).ctrl && /Windows/.test(JSON.parse(winTxt).w), winTxt);
    check('watchlist: source pill shown', await js(`!!document.querySelector('#src-pill') && /MT5/.test(document.querySelector('#src-pill').textContent)`));
    // reorganized ราคา tab: pill in the watchlist header, no source <select> on desktop, collapsible sections
    const pnl = JSON.parse(await js(`(() => { const tab = PT.$('tab-market'), sel = PT.$('src-sel');
      const selVisible = !!sel && sel.offsetParent !== null;
      const tools = tab.querySelector('details[data-fold=tools]'), alerts = tab.querySelector('details[data-fold=alerts]');
      PT.$('src-pill').click(); const menu = document.querySelectorAll('#src-menu [data-src]').length; document.body.click(); document.getElementById('src-menu')?.remove();
      return JSON.stringify({ inHeader: !!tab.querySelector('.wl-h #src-pill'), selVisible, tools: !!tools && !tools.open, alerts: !!alerts, positions: !!PT.$('positions-panel'), menu,
        legendTip: /ดาว/.test(tab.querySelector('.wl-tip').title), ro: /ส่งคำสั่งซื้อขายได้เมื่อคุณเปิดเองเท่านั้น/.test(tab.textContent) }); })()`));
    check('panel: pill in watchlist header + source menu, no duplicate select, tools folded, read-only note', pnl.inHeader && !pnl.selVisible && pnl.tools && pnl.alerts && pnl.positions && pnl.menu >= 3 && pnl.legendTip && pnl.ro, pnl);
    await js(`PT.THEME.set('dark')`); await new Promise((r) => setTimeout(r, 200)); await shot('panel-dark');
    // themes: light switches CSS variables and the chart background; dark restores
    const th = JSON.parse(await js(`(() => { PT.THEME.set('light'); const bg = getComputedStyle(document.body).backgroundColor, chartBg = PT.chart.options().layout.background.color, attr = document.documentElement.dataset.theme;
      return JSON.stringify({ bg, chartBg, attr }); })()`));
    check('theme: light → page + chart background white', th.attr === 'light' && th.bg === 'rgb(255, 255, 255)' && th.chartBg === '#ffffff', th);
    await new Promise((r) => setTimeout(r, 300)); await shot('theme-light-desktop');
    await js(`PT.SETUP.open()`); await new Promise((r) => setTimeout(r, 300)); await shot('theme-light-setup'); await js(`PT.SETUP.close(true)`);
    const th2 = JSON.parse(await js(`(() => { PT.THEME.set('contrast'); const c = PT.chart.options().layout.background.color; PT.THEME.set('dark'); return JSON.stringify({ contrast: c, dark: PT.chart.options().layout.background.color, btn: PT.$('theme-btn').innerHTML }); })()`));
    check('theme: high-contrast + back to dark, titlebar toggle', th2.contrast === '#000000' && th2.dark === '#0f1115' && /svg/.test(th2.btn), th2);
    const ab = await js(`(() => { PT.$('modal-settings').classList.remove('hidden'); document.querySelector('.st-nav [data-st=about]').click(); const t = document.querySelector('[data-sec=about]').textContent; return /ส่งคำสั่งซื้อขายได้เมื่อคุณเปิดเองเท่านั้น/.test(t) && /ไม่ใช่คำแนะนำการลงทุน/.test(t) && !!document.querySelector('#st-theme [data-theme-v=light]'); })()`);
    await new Promise((r) => setTimeout(r, 400)); await shot('settings-about');
    await js(`document.querySelector('.st-nav [data-st=general]').click(); PT.$('modal-settings').classList.add('hidden')`);
    check('disclaimer: settings เกี่ยวกับ + theme picker', ab);
    await js(`PT.SETUP.open()`); await new Promise((r) => setTimeout(r, 300)); await shot('setup-start');
    await js(`PT.SETUP.open('mt5', 3)`); await new Promise((r) => setTimeout(r, 300)); await shot('setup-mt5'); await js(`PT.SETUP.open('install', 0)`); await new Promise((r) => setTimeout(r, 300)); await shot('setup-install'); await js(`PT.SETUP.close(true)`);
    check('setup guide: start cards, MT5 5 steps, navigation, close', su.cards === 4 && su.steps === 5 && /Login/.test(su.h) && su.vcgBtn && su.closed, su);

    send('chart', { type: 'chart', slot: 'main', data: { history: { candles: candles(1500, 3600, 11) } } });
    await sleep(1200);
    check('chart: candles loaded', await js(`PT.S.candles.length`) > 1400);
    check('analysis: computed', await js(`!!PT.S.A && PT.S.A.swings.length > 10`));

    let k = 0; const last = await js(`PT.S.candles.at(-1).close`);
    const iv = setInterval(() => { k++; send('quotes', [{ symbol: 'XAUUSD', time: new Date().toISOString(), bid: last + Math.sin(k / 5), ask: last + 0.2 + Math.sin(k / 5), digits: 2, change: 0, changePct: 0 }]); }, 80);

    // bounce finder panel: both sides, stable DOM while prices stream
    await js(`PT.S.an.bounce = true; PT.S.an.liquidity = true; PT.S.an.autofib = true; PT.S.an.bounceSide = 'both'; PT.store.set('an', PT.S.an); document.querySelector('#tabs [data-tab="analysis"]').click(); PT.runBounce(); PT.dirty = true; 'ok'`);
    await sleep(400);
    const bn = JSON.parse(await js(`new Promise((res) => { const box = document.getElementById('an-bounce'); const btn = box.querySelector('[data-bz]'); let rebuilds = 0;
      const mo = new MutationObserver((ms) => { for (const m of ms) if ([...m.removedNodes].some((n) => n.contains && btn && n.contains(btn))) rebuilds++; }); mo.observe(box, { childList: true, subtree: true });
      setTimeout(() => { mo.disconnect(); res(JSON.stringify({ rebuilds, buy: PT.S.B.buy.length, sell: PT.S.B.sell.length, cards: box.querySelectorAll('.bn-card').length, stats: !!box.querySelector('.bn-st'), liq: !!box.querySelector('.lq') })); }, 3200); })`));
    check('bounce: zones found on both sides', bn.buy + bn.sell > 0 && bn.cards > 0, bn);
    check('bounce: panel not rebuilt while prices stream', bn.rebuilds === 0, bn.rebuilds);
    check('bounce: stats + liquidity sections', bn.stats && bn.liq);
    const bz = JSON.parse(await js(`(async () => { const W = (ms) => new Promise((r) => setTimeout(r, ms)); const b = document.querySelector('[data-bz=calc]'); const sd = b.dataset.sd, z = PT.S.B[sd][+b.dataset.k]; b.click(); await W(100);
      const plan = { side: PT.S.plan.side, entry: PT.S.plan.entry, sl: PT.S.plan.sl };
      document.querySelector('#tabs [data-tab="analysis"]').click(); await W(50); document.querySelector('[data-bz=layer]').click(); await W(100);
      const rows = PT.computePlan().rows.length; document.querySelector('[data-slpts="1000"]').click(); await W(50);
      return JSON.stringify({ ok: plan.entry === PT.fmt(z.entry) && plan.side === sd, rows, slDist: Math.round(Math.abs(+PT.S.plan.entry - +PT.S.plan.sl) * 100) }); })()`));
    check('bounce → calculator prefill', bz.ok, bz);
    check('calculator: split 3 entries in zone', bz.rows === 3, bz.rows);
    check('calculator: SL 1000 points = 10.00 on gold', bz.slDist === 1000, bz.slDist);
    await A.shot('analysis');
    // candle countdown: a label under the last-price label (price-scale primitive), counts down every second without
    // re-sending the series, follows timeframe changes, "ตลาดปิด" without ticks, theme colors, chart-settings switch
    {
      const secs = (t) => t.split(':').reduce((a, x) => a * 60 + +x, 0);
      const cd = () => js(`JSON.stringify({ text: PT.countdown.text, shown: PT.countdown.shown, closed: PT.countdown.closed, y: PT.countdown.y, ly: PT.main.priceToCoordinate(PT.main.lastValueData(true).price) })`).then(JSON.parse);
      const c1 = await cd();
      const sets = await js(`(() => { let n = 0; const m = PT.main, f = m.setData; m.setData = function (...a) { n++; return f.apply(this, a); }; window.__cdSet = () => n; return 1; })()`);
      await sleep(2300);
      const c2 = await cd(), noSet = await js(`window.__cdSet()`);
      check('countdown: label under the last price, mm:ss on 1H, counts down', sets && c1.shown && /^\d\d:\d\d$/.test(c1.text) && secs(c1.text) <= 3600 && secs(c1.text) - secs(c2.text) >= 1 && secs(c1.text) - secs(c2.text) <= 4 && c1.y > c1.ly && c1.y - c1.ly < 25, { c1, c2 });
      check('countdown: updates without re-sending the series', noSet === 0, noSet);
      await shot('countdown');
      const cl = JSON.parse(await js(`(() => { const q = PT.S.quotes.XAUUSD, t = q.time; q.time = new Date(Date.now() - 3600e3).toISOString(); PT.countdown.tick();
        const v = PT.countdown.priceAxisViews()[0], dark = { text: PT.countdown.text, closed: PT.countdown.closed, bg: v.backColor(), fg: v.textColor() };
        PT.THEME.set('light'); const light = { bg: v.backColor(), fg: v.textColor() }; PT.THEME.set('dark'); q.time = t; PT.countdown.tick();
        return JSON.stringify({ dark, light, back: PT.countdown.text }); })()`));
      check('countdown: no ticks → "ตลาดปิด" in theme colors, back to counting', cl.dark.text === 'ตลาดปิด' && cl.dark.closed && cl.dark.bg === '#232734' && cl.light.bg === '#d9dce3' && cl.dark.fg !== cl.light.fg && /^\d\d:\d\d$/.test(cl.back), cl);
      await js(`(() => { document.getElementById('cs-btn').click(); const b = document.getElementById('cs-countdown'); b.checked = false; b.dispatchEvent(new Event('change')); return 1; })()`); await sleep(100);
      const off = await cd(), saved = await js(`PT.store.get('chartCfg').countdown`);
      await js(`(() => { const b = document.getElementById('cs-countdown'); b.checked = true; b.dispatchEvent(new Event('change')); document.getElementById('cs-menu').classList.add('hidden'); return 1; })()`); await sleep(100);
      check('countdown: chart settings switch (default on, saved)', !off.shown && saved === false && (await cd()).shown, { off, saved });
      // 15m: the journal checks later switch between 5m and 1H and expect an empty (uncached) chart while loading
      await js(`document.querySelector('#tfs button[data-t="2"]').click(); 1`); await sleep(100);
      const mid = await cd();
      send('chart', { type: 'chart', slot: 'main', data: { history: { candles: candles(600, 900, 11) } } }); await sleep(1300);
      const m15 = await cd();
      check('countdown: follows a timeframe change (hidden while loading, 15m ≤ 15:00)', !mid.shown && m15.shown && /^(0\d|1[0-4]):\d\d$|^15:00$/.test(m15.text), { mid, m15 });
      await js(`document.querySelector('#tfs button[data-t="3"]').click(); 1`); await sleep(100);
      send('chart', { type: 'chart', slot: 'main', data: { history: { candles: candles(1500, 3600, 11) } } }); await sleep(1200);
    }

    // practice: no rebuild per tick, one order per triple click, bulk actions
    await js(`localStorage.removeItem('sim.ticket'); PT.SIM.prefill({ type: 'market', price: '', sl: '', tp: '' }); 'ok'`); await sleep(300);
    const sim = JSON.parse(await js(`new Promise((res) => { const btn = document.getElementById('sim-place'); let rebuilds = 0;
      const mo = new MutationObserver((ms) => { for (const m of ms) if ([...m.removedNodes].some((n) => n.contains && n.contains(btn))) rebuilds++; }); mo.observe(document.getElementById('sim'), { childList: true, subtree: true });
      setTimeout(() => { mo.disconnect(); const A0 = PT.SIM.acc().live; A0.positions = []; const b = document.getElementById('sim-place'); b.disabled = false; b.click(); b.click(); b.click();
        setTimeout(() => res(JSON.stringify({ rebuilds, n: PT.SIM.acc().live.positions.length })), 200); }, 1500); })`));
    check('practice: panel not rebuilt per tick', sim.rebuilds === 0, sim.rebuilds);
    check('practice: triple click → one order', sim.n === 1, sim.n);
    clearInterval(iv);
    const bulk = JSON.parse(await js(`(() => { const t = (bid) => PT.onQuotesMsg([{ symbol: 'XAUUSD', time: new Date().toISOString(), bid, ask: bid + 0.2, digits: 2, change: 0, changePct: 0 }]);
      const A0 = PT.SIM.acc().live; A0.positions = []; A0.history = [];
      for (const px of [3500, 3505, 3515, 3520]) { t(px); const b = document.getElementById('sim-place'); b.disabled = false; b.click(); }
      t(3510); PT.SIM.render(); const before = A0.positions.length;
      document.querySelector('[data-bulk=loss]').click(); const afterLoss = PT.SIM.acc().live.positions.length;
      document.querySelector('[data-bulk=be]').click(); const be = PT.SIM.acc().live.positions.every((p) => p.sl === p.entry);
      document.querySelector('[data-bulk=all]').click();
      return JSON.stringify({ before, afterLoss, be, afterAll: PT.SIM.acc().live.positions.length }); })()`));
    check('practice: bulk close losers / BE / close all', bulk.before === 4 && bulk.afterLoss === 2 && bulk.be && bulk.afterAll === 0, bulk);
    await js(`(() => { const t = (bid) => PT.onQuotesMsg([{ symbol: 'XAUUSD', time: new Date().toISOString(), bid, ask: bid + 0.2, digits: 2, change: 0, changePct: 0 }]);
      const A0 = PT.SIM.acc().live; A0.positions = []; A0.orders = []; t(3500); for (let i = 0; i < 2; i++) { const b = document.getElementById('sim-place'); b.disabled = false; b.click(); } t(3504); PT.SIM.render(); return 1; })()`);
    await sleep(300); await A.shot('practice');
    await js(`document.querySelector('[data-bulk=all]') && document.querySelector('[data-bulk=all]').click(); 1`);

    // drawing tools: Fibonacci extension
    const fib = JSON.parse(await js(`(() => { const c = PT.S.candles, n = c.length, t = (i) => c[i].time; const before = PT.svg.querySelectorAll('text').length;
      PT.drawings.push({ type: 'fibext', pts: [{ time: t(n - 80), price: c[n - 80].low }, { time: t(n - 40), price: c[n - 40].high }, { time: t(n - 20), price: c[n - 20].low }] });
      PT.dirty = true; PT.redraw(); const labels = [...PT.svg.querySelectorAll('text')].map((e) => e.textContent).filter((s) => /161\\.8%|261\\.8%/.test(s)).length; PT.drawings.pop(); PT.dirty = true; return JSON.stringify({ labels }); })()`));
    check('drawing: Fibo extension shows 161.8 / 261.8', fib.labels >= 2, fib);
    // reversed Fibo with the 1.127–2.618 target preset (numbers from a real XAUUSD example: high 3605.15 → low 3590.61)
    const fr = JSON.parse(await js(`(() => { const c = PT.S.candles, n = c.length; const save = PT.FIB.slice(); PT.FIB = PT.FIB_PRESETS['เป้าต่อขา 1.127–2.618'].slice();
      PT.main.priceScale('right').applyOptions({ autoScale: false }); PT.main.applyOptions({}); 
      PT.drawings.push({ type: 'fib', reverse: true, pts: [{ time: c[n - 40].time, price: 3605.15 }, { time: c[n - 20].time, price: 3590.61 }] });
      PT.dirty = true; PT.redraw(); const t = [...PT.svg.querySelectorAll('text')].map((e) => e.textContent).filter((s) => ['1.272 (', '1.618 (', '2 (', '2.618 ('].some((p) => s.startsWith(p)));
      PT.drawings.pop(); PT.FIB = save; PT.main.priceScale('right').applyOptions({ autoScale: true }); PT.dirty = true; return JSON.stringify(t); })()`));
    check('drawing: reversed Fibo targets 1.272 / 1.618 / 2 / 2.618 beyond the low', ['1.272 (3586.66)', '1.618 (3581.62)', '2 (3576.07)', '2.618 (3567.08)'].every((x) => fr.includes(x)), fr);

    // text tools: styled multi-line text, double-click edit, callout, labels, context menu, notes, old format
    const tt = JSON.parse(await js(`(async () => {
      const w = (ms) => new Promise((r) => setTimeout(r, ms)), c = PT.S.candles, n = c.length, r = {};
      const save = PT.drawings.slice(); PT.setTool('cursor'); PT.drawings.length = 0; PT.S.selected = null;
      const rect = document.getElementById('chart').getBoundingClientRect();
      const fire = (type, x, y, target, extra = {}) => (target || document.getElementById('chart')).dispatchEvent(new (type.startsWith('pointer') ? PointerEvent : MouseEvent)(type, { bubbles: true, cancelable: true, clientX: rect.left + x, clientY: rect.top + y, button: 0, pointerId: 1, pointerType: 'mouse', ...extra }));
      const texts = () => [...PT.svg.querySelectorAll('text')].map((t) => t.textContent);
      // old format still renders
      PT.drawings.push({ id: 11, type: 'text', pts: [{ time: c[n - 70].time, price: c[n - 70].high }], text: 'ข้อความเก่า', color: '#ffffff' }); PT.dirty = true; PT.redraw();
      r.old = texts().includes('ข้อความเก่า');
      // new multi-line styled text through the editor
      const p1 = { time: c[n - 40].time, price: c[n - 40].close };
      PT.TXT.edit({ kind: 'text', pt: p1, x: PT.xOfT(p1.time), y: PT.yOf(p1.price) });
      let box = document.querySelector('.txe'); box.querySelector('[data-sz="18"]').click(); box.querySelector('[data-tg="bold"]').click(); box.querySelector('[data-col="#f5a623"]').click();
      let ta = box.querySelector('textarea'); ta.value = 'แนวรับสำคัญ\\nรอดูแท่งกลับตัว'; ta.dispatchEvent(new Event('input'));
      ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
      const t = PT.drawings.find((d) => d.type === 'text' && d.size === 18);
      r.multi = !!t && t.bold === true && t.color === '#f5a623' && t.text.split('\\n').length === 2 && !document.querySelector('.txe');
      PT.dirty = true; PT.redraw(); r.lines = texts().filter((s) => s === 'แนวรับสำคัญ' || s === 'รอดูแท่งกลับตัว').length;
      const P = { x: PT.xOfT(t.pts[0].time), y: PT.yOf(t.pts[0].price) }, b = PT.TXT.boxOf(t, P);
      r.hitWide = PT.hitTest(b.x + b.w - 4, b.y + b.h - 4) === PT.drawings.indexOf(t) && PT.hitTest(b.x + b.w + 30, b.y + 4) !== PT.drawings.indexOf(t);
      // double-click → edit
      fire('dblclick', b.x + 10, b.y + 8, document.getElementById('chart'));
      box = document.querySelector('.txe'); r.dblOpens = !!box && box.querySelector('textarea').value.startsWith('แนวรับสำคัญ');
      if (box) { ta = box.querySelector('textarea'); ta.value = 'แนวรับ (แก้แล้ว)'; box.querySelector('.txe-ok').click(); }
      r.edited = t.text === 'แนวรับ (แก้แล้ว)';
      // callout: drag the text box, the anchor stays
      const p2 = { time: c[n - 25].time, price: c[n - 25].low };
      PT.TXT.edit({ kind: 'callout', pt: p2, x: PT.xOfT(p2.time), y: PT.yOf(p2.price) });
      box = document.querySelector('.txe'); box.querySelector('textarea').value = 'Entry ตรงนี้'; box.querySelector('.txe-ok').click();
      const co = PT.drawings.find((d) => d.type === 'callout'); PT.dirty = true; PT.redraw();
      const A = { x: PT.xOfT(co.pts[0].time), y: PT.yOf(co.pts[0].price) }, cb = PT.TXT.boxOf(co, A), before = JSON.stringify(co.pts), off0 = { ...co.off };
      fire('pointerdown', cb.x + cb.w / 2, cb.y + cb.h / 2, document.getElementById('chart')); fire('pointermove', cb.x + cb.w / 2 + 60, cb.y + cb.h / 2 - 30, window); fire('pointerup', cb.x + cb.w / 2 + 60, cb.y + cb.h / 2 - 30, window);
      r.calloutDrag = JSON.stringify(co.pts) === before && co.off.dx === off0.dx + 60 && co.off.dy === off0.dy - 30;
      PT.dirty = true; PT.redraw(); r.calloutDrawn = texts().includes('Entry ตรงนี้');
      // label on a trend line
      PT.drawings.push({ id: 12, type: 'trend', pts: [{ time: c[n - 90].time, price: c[n - 90].low }, { time: c[n - 10].time, price: c[n - 10].high }], color: '#2962ff', label: 'เทรนด์ขาขึ้น' }); PT.dirty = true; PT.redraw();
      r.label = texts().includes('เทรนด์ขาขึ้น');
      // selecting a text shows the style toolbar; changing size through it updates the drawing
      PT.S.selected = PT.drawings.indexOf(t); PT.dirty = true; PT.redraw(); const bar = document.querySelector('.txt-bar:not(.hidden)');
      r.bar = !!bar; if (bar) { bar.querySelector('[data-sz="24"]').click(); r.barSize = t.size === 24; }
      PT.S.selected = null; PT.dirty = true; PT.redraw();
      // right-click menu → add text here
      const before2 = PT.drawings.length;
      fire('contextmenu', 200, 120, document.getElementById('chart'));
      const menu = document.querySelector('.ctx-menu:not(.hidden)'); r.menu = !!menu && menu.querySelectorAll('[data-c]').length >= 4;
      if (menu) { menu.querySelector('[data-c=text]').click(); box = document.querySelector('.txe'); if (box) { box.querySelector('textarea').value = 'จากเมนู'; box.querySelector('.txe-ok').click(); } }
      r.menuText = PT.drawings.length === before2 + 1 && PT.drawings.at(-1).text === 'จากเมนู';
      // undo removes the last text
      PT.undo(); r.undo = !PT.drawings.some((d) => d.text === 'จากเมนู'); PT.redo();
      // notes per symbol
      PT.TXT.NOTES.open(); const nt = document.querySelector('#notes-pop textarea'); nt.value = 'แผน: รอ pullback'; nt.dispatchEvent(new Event('input')); await w(500); PT.TXT.NOTES.close();
      r.notes = (PT.store.get('note.' + PT.S.symbol.toUpperCase()) || {}).text === 'แผน: รอ pullback' && !PT.store.get('note.ZZZTEST') && document.getElementById('notes-btn').classList.contains('has');
      r._shot = true; window.__ttSave = save;
      return JSON.stringify(r); })()`));
    check('text: old {type:text} drawings still render', tt.old, tt);
    check('text: multi-line styled text from the editor (size/bold/color), Thai width hit-test', tt.multi && tt.lines === 2 && tt.hitWide, tt);
    check('text: double-click edits the text', tt.dblOpens && tt.edited, tt);
    check('text: callout — dragging the box keeps the anchor', tt.calloutDrag && tt.calloutDrawn, tt);
    check('text: label on a trend line renders', tt.label, tt);
    check('text: style toolbar on the selected text', tt.bar && tt.barSize, tt);
    check('text: right-click menu adds text here + undo', tt.menu && tt.menuText && tt.undo, tt);
    check('text: notes saved per symbol', tt.notes, tt);
    // screenshot: several texts + callout + label + the style toolbar on a selected text
    await js(`(() => { const t = PT.drawings.find((d) => d.type === 'text' && d.size); PT.S.selected = PT.drawings.indexOf(t); PT.dirty = true; PT.redraw(); return 1; })()`); await sleep(250); await shot('text-tools');
    await js(`PT.THEME.set('light'); PT.dirty = true; true`); await sleep(300); await shot('text-light'); await js(`PT.THEME.set('dark'); PT.dirty = true; true`);
    await js(`PT.TXT.NOTES.open(); true`); await sleep(200); await shot('notes-panel'); await js(`PT.TXT.NOTES.close(); PT.S.selected = null; PT.drawings = window.__ttSave; PT.saveDrawings(); PT.dirty = true; true`);
    // hide one drawing (object tree / txt-bar ซ่อน), shared hide-all, drawing change bus
    await require('./drawings-scenario').main({ A, check, sleep });
    // dashboard: new layout name without window.prompt()
    const dn = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); PT.DASH.open(); await w(300);
      const sel = document.querySelector('.dash-layout'); if (!sel) return JSON.stringify({ err: 'no select' });
      sel.value = '__new'; sel.dispatchEvent(new Event('change')); await w(50);
      const f = document.querySelector('.dash-newname'); const r = { form: !!f };
      if (f) { f.querySelector('input').value = 'ทดสอบชุดใหม่'; f.querySelector('button.primary').click(); await w(100); }
      r.saved = Object.keys((PT.store.get('dash.layout') || {}).layouts || {}).includes('ทดสอบชุดใหม่') && !document.querySelector('.dash-newname');
      PT.DASH.close(); return JSON.stringify(r); })()`));
    check('dashboard: new layout name asked inline (no prompt())', dn.form && dn.saved, dn);

    // MTF pane + replay must not leak the future
    await js(`document.getElementById('mtf-btn').click(); 'ok'`); await sleep(300);
    send('chart', { type: 'chart', slot: 'mtf', data: { history: { candles: candles(500, 14400, 9) } } });
    await sleep(600);
    check('mtf: second chart shown', await js(`!document.getElementById('mtf-pane').classList.contains('hidden') && !!PT.MTF.A`));
    await js(`PT.REPLAY.start(600); 'ok'`); await sleep(400);
    const rp = JSON.parse(await js(`JSON.stringify({ n: PT.S.candles.length, bounceOk: !PT.S.B || [...PT.S.B.buy, ...PT.S.B.sell].every((z) => z.born < PT.S.candles.length) })`));
    check('replay: analysis only uses visible bars', rp.bounceOk, rp);
    const rb = JSON.parse(await js(`(() => { const b = document.getElementById('replaybar'); const r = { shown: !!b && !b.classList.contains('hidden'), info: (b.querySelector('.rp-info') || {}).textContent || '', n0: PT.S.candles.length };
      b.querySelector('[data-r=step]').click(); r.n1 = PT.S.candles.length; b.querySelector('[data-r=back]').click(); r.n2 = PT.S.candles.length;
      const sp = b.querySelector('[data-r=speed]'); sp.value = '5'; sp.dispatchEvent(new Event('change')); b.querySelector('[data-r=play]').click(); r.playing = !!b.querySelector('[data-r=play] svg') && b.querySelector('[data-r=play]').innerHTML !== ''; b.querySelector('[data-r=play]').click();
      return JSON.stringify(r); })()`));
    check('replay bar: shown, info, step forward/back, speed + play', rb.shown && /ซ่อนอยู่/.test(rb.info) && rb.n1 === rb.n0 + 1 && rb.n2 === rb.n0 && rb.playing, rb);
    await js(`PT.REPLAY.exit(); document.getElementById('mtf-btn').click(); 'ok'`); await sleep(300);
    check('tools section: buttons, CSV toggle and API line render', await js(`(() => { const d = document.querySelector('details[data-fold=tools]'); return !d.querySelector('#show-trader') && !!d.querySelector('#reload-trader svg') && !!d.querySelector('#open-csv') && d.querySelector('#csv').type === 'checkbox' && /API/.test(d.querySelector('#api-info').textContent); })()`));
    check('replay bar: hidden after exit', await js(`document.getElementById('replaybar').classList.contains('hidden')`));

    // learning center: its own page (no side tab), categories, reader with prev/next, read progress, search, MM practice
    {
      const lc = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
        PT.store.set('lc.read', []); const noTab = !document.querySelector('#tabs [data-tab="learn"]');
        document.getElementById('learn-btn').click(); await w(150);
        const root = document.getElementById('learn-center');
        const r = { noTab, page: PT.PAGES.active() === 'learn' && !!root.offsetParent, cats: root.querySelectorAll('.lc-nav .lc-cat:not(.lc-prac)').length, catIds: PT.LEARN.cats().length,
          home: !!root.querySelector('.lc-hero') && root.querySelectorAll('.lc-path li').length >= 5 };
        const first = root.querySelector('.lc-nav .lc-les'); first.click(); await w(80);
        r.reader = !!root.querySelector('.lc-doc.lesson h1') && !!root.querySelector('.lc-next') && root.querySelectorAll('.lc-body .lg-fig svg, .lc-body svg').length >= 0;
        const t1 = root.querySelector('.lc-doc h1').textContent;
        root.querySelector('.lc-next').click(); await w(80);
        r.nextMoved = root.querySelector('.lc-doc h1').textContent !== t1 && !!root.querySelector('.lc-prev');
        r.prevMarkedRead = PT.LEARN.progress().n === 1;
        root.querySelector('.lc-markbtn').click(); await w(50);
        r.markRead = PT.LEARN.progress().n === 2 && !!root.querySelector('.lc-markbtn.on');
        const v0 = PT.LEARN.view(); document.activeElement.blur(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await w(50);
        r.keyNext = PT.LEARN.view() !== v0 && /^L/.test(PT.LEARN.view());
        const q = root.querySelector('.lc-search input'); q.value = 'hammer'; q.dispatchEvent(new Event('input')); await w(30);
        r.search = root.querySelectorAll('.lc-nav .lc-les').length; r.searchTotal = PT.LEARN.lessons().length;
        q.value = ''; q.dispatchEvent(new Event('input'));
        const h = PT.LEARN.lessons().find((l) => /^Hammer/.test(l.title)); PT.LEARN.open(h.id); await w(80);
        r.figs = root.querySelectorAll('.lc-body svg').length;
        return JSON.stringify(r); })()`));
      check('learn: no side tab, opens as its own page from the titlebar', lc.noTab && lc.page && lc.home, lc);
      check('learn: category list lists all categories', lc.cats === lc.catIds && lc.cats >= 8, { cats: lc.cats, ids: lc.catIds });
      check('learn: reader with prev/next (button + arrow key)', lc.reader && lc.nextMoved && lc.keyNext, lc);
      check('learn: read progress (next marks read, mark-as-read button)', lc.prevMarkedRead && lc.markRead, lc);
      check('learn: search filters lessons', lc.search >= 1 && lc.search < lc.searchTotal, { shown: lc.search, of: lc.searchTotal });
      check('learn: lesson figures in the reader', lc.figs >= 1, lc.figs);
      await sleep(200); await A.shot('learn-reader');
      await js(`PT.LEARN.open('home'); true`); await sleep(250); await A.shot('learn-home');
      await js(`PT.THEME.set('light'); PT.LEARN.open(PT.LEARN.lessons().find((l) => /^Hammer/.test(l.title)).id); true`); await sleep(300); await A.shot('learn-reader-light'); await js(`PT.THEME.set('dark'); true`);
      await js(`PT.LEARN.close(true); true`); await sleep(100);
    }

    // Claude (MCP) commands: main process → renderer 'api-cmd' → 'api-cmd-result'
    {
      let seq = 0; const waits = new Map();
      ipcMain.removeAllListeners('api-cmd-result');
      ipcMain.on('api-cmd-result', (_e, r) => { const w = waits.get(r.id); if (w) { waits.delete(r.id); w(r); } });
      const cmd = (name, args) => new Promise((res) => { const id = ++seq; waits.set(id, res); send('api-cmd', { id, name, args }); setTimeout(() => res({ error: 'timeout ' + name }), 20000); });
      const v = await cmd('view');
      check('claude: view', v.data && v.data.symbol === 'XAUUSD' && v.data.bars > 1000, v.data && { s: v.data.symbol, tf: v.data.timeframe });
      const cs = await cmd('candles', { limit: 50 });
      check('claude: candles in UTC', cs.data && cs.data.candles.length === 50 && Math.abs(cs.data.candles[49].time - Date.now() / 1000) < 7200, cs.error);
      const an = await cmd('analysis'); check('claude: analysis', an.data && ['up', 'down', 'sideways'].includes(an.data.trend), an.error);
      const bo = await cmd('bounce'); check('claude: bounce zones + liquidity', bo.data && Array.isArray(bo.data.buy) && bo.data.liquidity, bo.error);
      const last = cs.data.candles[49];
      const d1 = await cmd('draw', { type: 'rect', points: [{ time: cs.data.candles[10].time, price: last.close - 5 }, { time: last.time, price: last.close - 2 }], label: 'โซน Demand (Claude)', color: '#26a69a' });
      const d2 = await cmd('draw', { type: 'hline', points: [{ price: last.close + 4 }] });
      const bad = await cmd('draw', { type: 'rect', points: [{ price: 1 }] });
      const drawn = JSON.parse(await js(`JSON.stringify({ n: PT.drawings.filter((d) => d.by === 'claude').length, labels: [...PT.svg.querySelectorAll('text')].some((t) => /Claude/.test(t.textContent)) })`));
      check('claude: draw rect + label + hline', d1.data && d2.data && drawn.n === 2 && JSON.parse(await js(`JSON.stringify(PT.drawings.some((d) => d.by === 'claude' && d.type === 'rect' && /Demand/.test(d.label || '')))`)), drawn);
      check('claude: draw validates points', !!bad.error, bad.error);
      const pl = await cmd('plan', { side: 'buy', entry: 3586.31, sl: 3570, balance: 10000, riskPct: 1 });   // $100 risk / 16.31 → 0.06 lot
      check('claude: lot calculator', pl.data && Math.abs(pl.data.totalLot - 0.06) < 1e-9 && Math.abs(pl.data.maxLossAtSL) <= 100, pl.data && { lot: pl.data.totalLot, loss: pl.data.maxLossAtSL, warn: pl.data.warnings, inp: pl.data.input });
      const cl = await cmd('clear_drawings'); check('claude: clear only Claude drawings', cl.data && cl.data.removed === 2, cl.data);
      reqs.length = 0;
      const oc = cmd('open_chart', { timeframe: '4H' });
      for (let i = 0; i < 40 && !reqs.find((r) => r.candleType === 4); i++) await sleep(100);
      send('chart', { type: 'chart', slot: 'main', data: { history: { candles: candles(400, 14400, 21) } } });
      const ocr = await oc;
      check('claude: open_chart switches timeframe and waits for candles', ocr.data && ocr.data.timeframe === '4H' && ocr.data.bars > 300, ocr.error || (ocr.data && ocr.data.timeframe));
      const r = await cmd('chart_rect'); check('claude: chart rect for screenshots', r.data && r.data.width > 300, r.data);
      await cmd('open_chart', { timeframe: '1H' }); send('chart', { type: 'chart', slot: 'main', data: { history: { candles: candles(1500, 3600, 11) } } }); await sleep(1500);
      const pf = await cmd('perf');
      check('claude: perf measurement', pf.data && pf.data.analyzeMs >= 0 && pf.data.bounceMs >= 0 && pf.data.frameMs > 0 && pf.data.cacheReadMs >= 0, pf.data || pf.error);
      const nwc = await cmd('news', { relevant: true });
      check('claude: news headlines', nwc.data && nwc.data.headlines.length >= 2 && nwc.data.headlines.every((h) => h.link && h.source), nwc.data && nwc.data.headlines.length);
      const nope = await cmd('rm_rf'); check('claude: unknown command rejected', /ไม่รู้จักคำสั่ง/.test(nope.error || ''), nope.error);
    }

    // news tab: RSS from several publishers, Investing.com date format, relevance to XAUUSD, links open outside
    {
      await js(`PT.NEWSPAGE.open(); PT.HEADLINES.refresh(true); 1`); await sleep(1200);
      const np = JSON.parse(await js(`JSON.stringify({ page: PT.PAGES.active() === 'news' && !!document.getElementById('news-page').offsetParent, noTab: !document.querySelector('#tabs [data-tab="news"]'), cal: !!document.querySelector('#news-page .np-cal .np-cal-h'), btn: !!document.getElementById('news-btn') })`));
      check('news: its own page (headlines + calendar), titlebar button, no side tab', np.page && np.noTab && np.cal && np.btn, np);
      // Forex Factory calendar is opt-in (provider terms): by default nothing is fetched and the calendar box is an opt-in card
      const oc = JSON.parse(await js(`JSON.stringify({ on: !!PT.S.chartCfg.news, card: !!document.querySelector('#news-page [data-cal-optin]'), open: !!document.querySelector('#news-page [data-cal-optin] [data-ff=calendar-open]'),
        enable: !!document.querySelector('#news-page [data-cal-optin] input[data-cal-enable]:not(:checked)'), list: !!document.querySelector('#news-page .np-next, #news-page [data-ca]') })`));
      check('news calendar: off by default — no Forex Factory fetch, the news page shows the opt-in card (open-site button + enable checkbox)', !oc.on && oc.card && oc.open && oc.enable && !oc.list && globalThis.__calFetches === 0, { ...oc, fetches: globalThis.__calFetches });
      const nw = JSON.parse(await js(`(() => { const items = [...document.querySelectorAll('#newsfeed .nw-item')];
        const rel = items.map((a) => a.querySelector('.nw-t').textContent);
        document.querySelector('[data-nf=all]').click(); const all = document.querySelectorAll('#newsfeed .nw-item').length;
        return JSON.stringify({ rel, all, blank: items.every((a) => a.target === '_blank'), invTime: [...document.querySelectorAll('#newsfeed .nw-m')].map((m) => m.textContent).find((t) => /Investing/.test(t)) }); })()`));
      check('news: relevant headlines for XAUUSD (gold, Fed) and not GBP/JPY', nw.rel.some((t) => /Gold Price/.test(t)) && nw.rel.some((t) => /FOMC/.test(t)) && !nw.rel.some((t) => /GBP\/JPY/.test(t)), nw.rel);
      check('news: all sources merged, open in browser', nw.all === 4 && nw.blank, nw);
      await js(`document.querySelector('[data-nf=rel]').click(); 1`); await sleep(200); await A.shot('news-page');
      const nt = JSON.parse(await js(`(() => { PT.NEWSPAGE.close(); document.querySelector('#tabs [data-tab="market"]').click(); window.dispatchEvent(new Event('focus')); return JSON.stringify({ teaser: !!document.getElementById('news-teaser') }); })()`));
      check('news: latest-headlines teaser stays in the ราคา tab', nt.teaser, nt);
      check('news: Investing.com time parsed', /(29|30|31) นาที/.test(nw.invTime || ''), nw.invTime);   // fixture is 30 min old; allow a slow run
    }

    await require('./layout-scenario').desktop({ A, check, sleep });
    // layout: narrow window, wide side panel → toolbar buttons stay inside the chart column
    A.w.setSize(1100, 760); await sleep(300);
    await js(`document.documentElement.style.setProperty('--side-w', '530px'); document.querySelector('#tabs [data-tab="calc"]').click(); 'ok'`); await sleep(300);
    const lay = JSON.parse(await js(`JSON.stringify((() => { const r = (id) => document.getElementById(id).getBoundingClientRect(); return { shot: Math.round(r('shot').right), side: Math.round(r('side').left) }; })())`));
    check('layout: toolbar does not overlap side panel', lay.shot <= lay.side, lay);
    await A.shot('layout');
    // MT5 selected but no account data yet: a clear "no MT5 data" state, never $0.00 figures, no header pill
    // smart alerts (smart-alerts.ts + core/alert-rules.ts): preset → simulated candle close → toast + history (+ jump);
    // news markers + tooltip on the chart; pre-news alerts at 15/5 min with a mocked clock; header badge; Claude command
    {
      const H = 3600, t0 = Math.floor(Date.now() / 1000 / H) * H, M = (m) => new Date(Date.now() + m * 60000).toISOString();
      globalThis.__cal = [
        { title: 'CPI m/m', country: 'USD', date: M(12), impact: 'High', forecast: '0.3%', previous: '0.2%' },
        { title: 'Unemployment Claims', country: 'USD', date: new Date((t0 - 6 * H) * 1000).toISOString(), impact: 'Medium', forecast: '221K', previous: '218K' },
        { title: 'Fed Chair Powell Speaks', country: 'USD', date: new Date((t0 - 14 * H) * 1000).toISOString(), impact: 'High', forecast: '', previous: '' },
        { title: 'BOJ Policy Rate', country: 'JPY', date: new Date((t0 - 10 * H) * 1000).toISOString(), impact: 'High', forecast: '0.5%', previous: '0.5%' }];
      const hist = candles(600, H, 11);
      send('chart', { type: 'chart', slot: 'main', data: { history: { candles: hist } } }); await sleep(1300);
      // calendar features are opt-in (calendar-source.ts — provider terms): off by default → no markers, no pre-news rule
      await js(`document.querySelector('#tabs [data-tab="market"]').click(); PT.NEWS.refresh(true); PT.SMART_ALERTS.clearHistory(); PT.dirty = true; 1`); await sleep(600);
      const off = JSON.parse(await js(`JSON.stringify({ on: PT.SMART_ALERTS.list().cfg && !!PT.S.chartCfg.news, marks: PT.NEWS.marks().length, newsRules: PT.SMART_ALERTS.list().rules.filter((r) => r.kind === 'news').length, owns: PT.SMART_ALERTS.ownsNews() })`));
      check('news calendar: opt-in — off by default (no chart markers, no default pre-news rule)', !off.on && off.marks === 0 && off.newsRules === 0 && !off.owns, off);
      await js(`PT.SMART_ALERTS.open(); 1`); await sleep(250);
      const optin = JSON.parse(await js(`(() => { const c = document.getElementById('sa-news-on'); const lbl = c ? c.closest('label').textContent : ''; c && c.click(); return JSON.stringify({ has: !!c, lbl, on: !!PT.S.chartCfg.news }); })()`));
      check('news calendar: opt-in switch names the provider and turns the features on', optin.has && /Forex Factory/.test(optin.lbl) && /แหล่งภายนอก/.test(optin.lbl) && optin.on, optin);
      await js(`PT.SMART_ALERTS.close(); 1`); await sleep(150);
      // preset from the ราคา tab, then a candle that pokes into the nearest bounce zone and closes (= a new bar opens).
      // Demand when the fixture has a Buy zone, otherwise Supply; wait for the bounce finder first.
      // an earlier check (practice orders) leaves a stale XAUUSD quote (3504) far from this fixture's bars (~3472), which makes the finder drop every zone: re-quote at the last close
      { const cl0 = await js(`PT.S.candles.at(-1).close`); send('quotes', [{ symbol: 'XAUUSD', time: new Date().toISOString(), bid: cl0, ask: cl0 + 0.2, digits: 2, change: 0, changePct: 0 }]); await sleep(150); }
      for (let i = 0; i < 25 && !(await js(`!!(PT.S.B && (PT.S.B.buy.length || PT.S.B.sell.length))`)); i++) { await js(`PT.runBounce && PT.runBounce(); 1`); await sleep(200); }
      const pre = JSON.parse(await js(`(() => { const B = PT.S.B || { buy: [], sell: [] }, side = B.buy.length ? 'buy' : 'sell', z = B[side][0];
        const b = document.querySelector('#smart-alerts [data-preset=' + (side === 'buy' ? 'demand' : 'supply') + ']'); b && b.click();
        const r = PT.SMART_ALERTS.list().rules.find((x) => x.kind === 'zone' && x.side === side);
        if (r && z && !(z.stars >= (r.minScore || 0))) PT.SMART_ALERTS.updateRule(r.id, { minScore: 0 });
        return JSON.stringify({ side, btn: !!b, rule: !!r, zone: z ? [Math.min(z.lo, z.hi), Math.max(z.lo, z.hi)] : null, mini: /ใช้งาน [0-9]+ กฎ/.test(document.getElementById('smart-alerts').textContent), nb: B.buy.length, ns: B.sell.length }); })()`));
      check('smart alerts: preset button in the ราคา tab adds a Demand/Supply-zone rule', pre.btn && pre.rule && pre.mini && !!pre.zone, pre);
      if (pre.zone) {
        const lt = Number(hist.at(-1).timeSeconds), e = (v) => ({ scale: 2, value: Math.round(v * 100) });
        const cl = await js(`PT.S.candles.at(-1).close`), mid = (pre.zone[0] + pre.zone[1]) / 2, buy = pre.side === 'buy';
        const out = buy ? Math.max(cl, pre.zone[1]) + 0.5 : Math.min(cl, pre.zone[0]) - 0.5;   // stays outside, wick into the zone
        const bar = buy ? { open: e(out), high: e(out + 0.3), low: e(mid), close: e(out) } : { open: e(out), high: e(mid), low: e(out - 0.3), close: e(out) };
        send('chart', { type: 'chart', slot: 'main', data: { updates: { candles: [{ timeSeconds: String(lt), ...bar }] } } }); await sleep(150);
        send('chart', { type: 'chart', slot: 'main', data: { updates: { candles: [{ timeSeconds: String(lt + H), open: e(out), high: e(out + 0.2), low: e(out - 0.2), close: e(out) }] } } }); await sleep(700);
      }
      const fired = JSON.parse(await js(`(() => { const h = PT.SMART_ALERTS.list().history; const t = [...document.querySelectorAll('#toasts .toast')].map((x) => x.textContent);
        return JSON.stringify({ n: h.length, kind: h[0] && h[0].kind, title: h[0] && h[0].title, reason: h[0] && h[0].reason, bar: h[0] && h[0].barTime, toast: t.some((x) => !/เพิ่มการแจ้งเตือน/.test(x) && /เข้าโซน/.test(x)), mini: document.querySelectorAll('#smart-alerts .sa-last .sa-jump').length }); })()`));
      check('smart alerts: simulated candle into the zone → toast + history entry with a Thai reason', fired.n >= 1 && fired.kind === 'zone' && fired.toast && /ราคาเข้าโซน/.test(fired.reason || '') && fired.mini >= 1, fired);
      const jp = JSON.parse(await js(`(async () => { PT.chart.timeScale().scrollToRealTime(); PT.chart.timeScale().setVisibleLogicalRange({ from: 0, to: 80 }); await new Promise((r) => setTimeout(r, 100));
        document.querySelector('#smart-alerts .sa-jump').click(); await new Promise((r) => setTimeout(r, 200)); const v = PT.chart.timeScale().getVisibleRange(); const h = PT.SMART_ALERTS.list().history[0];
        const t = h.barTime + (PT.S.candles.at(-1).time - (h.barTime + 3600)); return JSON.stringify({ ok: !!v && v.from <= t && v.to >= t }); })()`));
      check('smart alerts: clicking a fired alert jumps the chart to that bar', jp.ok, jp);
      // manager modal (rules / history / delivery), then screenshot
      await js(`PT.SMART_ALERTS.open(); 1`); await sleep(250);
      const mg = JSON.parse(await js(`JSON.stringify({ open: !!document.querySelector('.salerts-modal'), presets: document.querySelectorAll('.salerts-modal .sa-preset').length, rules: document.querySelectorAll('.salerts-modal .sa-rules li').length, svg: document.querySelectorAll('.salerts-modal svg').length > 4, ro: true })`));
      check('smart alerts: manager lists presets and rules (on/off, once, cooldown, delete)', mg.open && mg.presets >= 10 && mg.rules >= 1 && mg.svg, mg);
      // edit a rule in place (score, cooldown, one-shot, label), toggle it off/on, then build a custom RSI rule
      const ed = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), S = PT.SMART_ALERTS;
        const id = S.list().rules.find((x) => x.kind === 'zone').id, li = document.querySelector('.salerts-modal li[data-rule="' + id + '"]');
        li.querySelector('.sa-ed').click(); await w(80);
        const f = document.querySelector('.salerts-modal form[data-edit="' + id + '"]'), set = (n, v) => { const e = f.querySelector('[name=' + n + ']'); e.value = v; e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); };
        set('minScore', '3'); set('cooldownMin', '45'); set('once', 'once'); set('label', 'โซนหลัก'); await w(30);
        f.querySelector('[data-a=save-rule]').click(); await w(80);
        const r1 = S.list().rules.find((x) => x.id === id);
        document.querySelector('.salerts-modal li[data-rule="' + id + '"] .sa-sw input').click(); await w(50); const off = S.list().rules.find((x) => x.id === id).enabled;
        document.querySelector('.salerts-modal li[data-rule="' + id + '"] .sa-sw input').click(); await w(50); const on = S.list().rules.find((x) => x.id === id).enabled;
        const k = document.getElementById('sa-kind'); k.value = 'rsi'; k.dispatchEvent(new Event('change', { bubbles: true })); await w(30);
        document.querySelector('.salerts-modal .sa-custom button').click(); await w(80);
        const g = document.querySelector('.salerts-modal .sa-edit-new form'), lv = g.querySelector('[name=level]'); lv.value = '150'; lv.dispatchEvent(new Event('input', { bubbles: true })); await w(20);
        g.querySelector('[data-a=save-rule]').click(); await w(60); const bad = (g.querySelector('.sa-err') || {}).textContent || '';
        lv.value = '65'; lv.dispatchEvent(new Event('input', { bubbles: true })); await w(20); g.querySelector('[data-a=save-rule]').click(); await w(80);
        const rsi = S.list().rules.filter((x) => x.kind === 'rsi');
        return JSON.stringify({ r1: { s: r1.minScore, cd: r1.cooldownMin, once: r1.once, label: r1.label, desc: r1.description }, off, on, bad, rsi: rsi.map((x) => [x.level, x.dir, x.period]) }); })()`));
      check('smart alerts: edit a rule (score, cooldown, one-shot, label) and toggle it off/on', ed.r1.s === 3 && ed.r1.cd === 45 && ed.r1.once === true && ed.r1.label === 'โซนหลัก' && /★3[+]/.test(ed.r1.desc) && ed.off === false && ed.on === true, ed);
      check('smart alerts: custom rule editor validates and adds an RSI rule', /RSI/.test(ed.bad) && ed.rsi.length === 1 && ed.rsi[0][0] === 65 && ed.rsi[0][2] === 14, ed);
      await js(`(() => { const S = PT.SMART_ALERTS; S.list().rules.filter((x) => x.kind === 'rsi').forEach((x) => S.removeRule(x.id)); const z = S.list().rules.find((x) => x.kind === 'zone'); S.updateRule(z.id, { once: false, cooldownMin: 30 }); return 1; })()`);
      await sleep(100); await shot('alerts-panel');
      await js(`document.querySelectorAll('.salerts-modal .sa-tabs button')[1].click(); 1`); await sleep(150); await shot('alerts-history');
      await js(`PT.SMART_ALERTS.close(); 1`); await sleep(150);
      // news markers on the chart: only USD events for XAUUSD (JPY skipped), tooltip on hover
      await js(`PT.chart.timeScale().setVisibleLogicalRange({ from: PT.S.candles.length - 40, to: PT.S.candles.length + 2 }); PT.dirty = true; 1`); await sleep(400);
      const nm = JSON.parse(await js(`(() => { const m = PT.NEWS.marks(); const lines = document.querySelectorAll('line.news-mark').length;
        const x = m.find((k) => /Unemployment/.test(k.title)); return JSON.stringify({ titles: m.map((k) => k.title), lines, x: x ? x.x : null }); })()`));
      check('news markers: USD events drawn as vertical lines, JPY skipped', nm.lines >= 2 && nm.titles.some((t) => /Unemployment/.test(t)) && nm.titles.some((t) => /Powell/.test(t)) && !nm.titles.some((t) => /BOJ/.test(t)), nm);
      if (nm.x != null) {
        const r = JSON.parse(await js(`JSON.stringify(document.getElementById('chart').getBoundingClientRect())`));
        A.w.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(r.x + nm.x), y: Math.round(r.y + 120) }); await sleep(300);
      }
      const tip = JSON.parse(await js(`(() => { const t = document.querySelector('.news-tip'); return JSON.stringify({ shown: !!t && !t.hidden, text: t ? t.textContent : '' }); })()`));
      check('news markers: tooltip shows time, title, forecast/previous', tip.shown && /Unemployment Claims/.test(tip.text) && /คาดการณ์ 221K/.test(tip.text) && /ครั้งก่อน 218K/.test(tip.text), tip);
      await shot('news-markers');
      await js(`PT.THEME.set('light'); PT.dirty = true; 1`); await sleep(300); await shot('news-markers-light'); await js(`PT.THEME.set('dark'); PT.dirty = true; 1`);
      // pre-news: CPI at +12 min → the 15-min warning now; mocked clock 4 min before → the 5-min warning; once each
      const pn = JSON.parse(await js(`(() => { const ev = PT.NEWS.events().find((e) => /CPI/.test(e.title)); const S = PT.SMART_ALERTS;
        S.list().rules.filter((r) => r.kind === 'news').forEach((r) => S.removeRule(r.id)); const r = S.addPreset('news', '*'); S.clearHistory();
        const mine = () => S.list().history.filter((h) => h.ruleId === r.id);
        S.onClock(ev.t * 1000 - 12 * 60000); const a = mine().length; S.onClock(ev.t * 1000 - 11 * 60000); const b = mine().length;
        S.onClock(ev.t * 1000 - 4 * 60000); const h = mine(); const badge = document.getElementById('news-soon');
        return JSON.stringify({ a, b, c: h.length, t5: h[0] && h[0].title, t15: h[1] && h[1].title, reason: h[0] && h[0].reason, badge: badge && !badge.classList.contains('hidden') ? badge.textContent : null, urgent: badge && badge.classList.contains('urgent'),
          toast: [...document.querySelectorAll('#toasts .toast')].some((x) => /CPI/.test(x.textContent)) }); })()`));
      check('pre-news alert: 15-min then 5-min warning with a mocked clock, each once', pn.a === 1 && pn.b === 1 && pn.c === 2 && /ข่าวแรงใน 4 นาที: USD CPI/.test(pn.t5 || '') && /ข่าวแรงใน 12 นาที/.test(pn.t15 || '') && /คาด 0\.3%/.test(pn.reason || '') && pn.toast, pn);
      check('header badge: "ข่าวแรงใน X นาที"', /^ข่าวแรงใน \d+ นาที$/.test(pn.badge || '') && pn.urgent, pn.badge);
      let seq = 0; const waits = new Map(); ipcMain.removeAllListeners('api-cmd-result'); ipcMain.on('api-cmd-result', (_e, r) => { const w = waits.get(r.id); if (w) { waits.delete(r.id); w(r); } });
      const cmd = (name, args) => new Promise((res) => { const id = 9000 + ++seq; waits.set(id, res); send('api-cmd', { id, name, args }); setTimeout(() => res({ error: 'timeout ' + name }), 20000); });
      const ca = await cmd('alerts', { limit: 5 });
      check('claude: alerts command (read-only) lists rules and fired alerts', ca.data && ca.data.rules.length >= 2 && ca.data.history.length >= 2 && /Read-only/.test(ca.data.note) && /T/.test(ca.data.history[0].time), ca.data ? { rules: ca.data.rules.length, hist: ca.data.history.length } : ca);
      globalThis.__cal = null;
    }

    await js(`PT.S.source = 'mt5'; true`); send('positions', null);
    send('status', { connected: true, loggedIn: true, stage: 'connected', symbols: ['XAUUSD'], traySymbol: 'XAUUSD', source: 'mt5', mt5: { connected: false, listening: true, symbols: [] } });
    await new Promise((r) => setTimeout(r, 1300));
    const nd = JSON.parse(await js(`(() => { const el = document.getElementById('positions-panel'), b = el.querySelector('.pos-nodata'), pill = document.getElementById('pnl-pill');
      return JSON.stringify({ shown: !el.classList.contains('hidden'), why: b && b.dataset.why, text: b ? b.textContent : '', money: /\\$|USC/.test(el.textContent), table: !!el.querySelector('.pos-t, .pos-acct'), pill: !!pill && !pill.classList.contains('hidden') }); })()`));
    await shot('money-nodata');
    check('money: "no MT5 data" state (EA not connected) — explains, no money figures, no pill', nd.shown && nd.why === 'off' && /ยังไม่มีข้อมูลบัญชีจาก MT5/.test(nd.text) && /EA/.test(nd.text) && !nd.money && !nd.table && !nd.pill, nd);
    // MT5 read-only account panel + chart lines (positions.ts)
    const pz = JSON.parse(await js(`(async () => { const prev = PT.S.source; PT.S.source = 'mt5'; const px = PT.S.candles.at(-1).close;
      window.__posTest = { acct: { currency: 'USD', balance: 1000, equity: 987.5, demo: true, leverage: 500 },
        positions: [{ ticket: 1, s: PT.S.symbol + 'brex.', side: 'buy', vol: 0.02, open: +(px + 5).toFixed(2), sl: +(px - 10).toFixed(2), tp: +(px + 20).toFixed(2), price: px, profit: -12.5, swap: 0, time: 1 }],
        orders: [{ ticket: 2, s: PT.S.symbol, type: 'buy_limit', vol: 0.01, price: +(px - 6).toFixed(2), sl: 0, tp: 0, time: 1 }] };
      return '{}'; })()`));
    send('positions', await js('window.__posTest'));
    await new Promise((r) => setTimeout(r, 1300));
    const pp = JSON.parse(await js(`(() => { const el = document.getElementById('positions-panel'); const r = { shown: !el.classList.contains('hidden'), rows: el.querySelectorAll('.pos-t tr').length,
      ro: /อ่านอย่างเดียว/.test(el.textContent), eq: /987\.50/.test(el.textContent), lines: (PT.main.priceLines ? PT.main.priceLines().length : -1) }; return JSON.stringify(r); })()`));
    await shot('positions-panel');
    check('mt5 positions: read-only panel with position + pending order', pp.shown && pp.rows === 2 && pp.ro && pp.eq, pp);
    check('mt5 positions: entry/SL/TP + order lines on the chart', pp.lines === -1 || pp.lines >= 4, pp.lines);
    // money on the lines and in the panel (src/core/money.ts): SL/TP amounts, break-even of several positions, no-SL badge, totals, header pill
    send('status', { connected: true, loggedIn: true, stage: 'connected', symbols: ['XAUUSD'], traySymbol: 'XAUUSD', source: 'mt5', mt5: { connected: true, listening: true, broker: 'Test', symbols: ['XAUUSD'] } });
    await js(`(() => { const px = PT.S.candles.at(-1).close, sym = PT.S.symbol;
      window.__posMoney = { acct: { currency: 'USD', balance: 1000, equity: 995.3, margin: 40, free: 955.3, demo: true, leverage: 500 },
        positions: [
          { ticket: 11, s: sym, side: 'sell', vol: 0.02, open: +px.toFixed(2), sl: +(px + 9.65).toFixed(2), tp: +(px - 15).toFixed(2), price: +px.toFixed(2), profit: 0, swap: 0, time: 1, dg: 2 },
          { ticket: 12, s: sym, side: 'sell', vol: 0.01, open: +(px + 6).toFixed(2), sl: 0, tp: 0, price: +px.toFixed(2), profit: 6, swap: -0.7, time: 2, dg: 2 }],
        orders: [] }; return true; })()`);
    // today's closed trades (mocked MT5 history): a deposit must not count as profit
    const nowS = todayAgo(5);
    ipcMain.removeHandler('mt5-deals'); ipcMain.handle('mt5-deals', () => [
      { ticket: 90, pos: 0, s: '', side: 'balance', entry: 'in', vol: 0, price: 0, profit: 500, commission: 0, swap: 0, time: nowS },
      { ticket: 91, pos: 7, s: 'XAUUSD', side: 'buy', entry: 'in', vol: 0.01, price: 2000, profit: 0, commission: -0.5, swap: 0, time: nowS },
      { ticket: 92, pos: 7, s: 'XAUUSD', side: 'sell', entry: 'out', vol: 0.01, price: 2012.5, profit: 12.5, commission: -0.5, swap: -0.2, time: nowS }]);
    send('positions', null); await new Promise((r) => setTimeout(r, 150));
    send('positions', await js('window.__posMoney'));
    await new Promise((r) => setTimeout(r, 1300));
    const mt = JSON.parse(await js(`(() => { const el = document.getElementById('positions-panel'), q = (s) => (el.querySelector(s) || {}).textContent || '';
      return JSON.stringify({ slRow: q('tr[data-ticket="11"] [data-k=sl]'), tpRow: q('tr[data-ticket="11"] [data-k=tp]'), noRow: q('tr[data-ticket="12"] .pos-sltp'), fl12: q('tr[data-ticket="12"] td:last-child'),
        bal: q('.pos-acct span:nth-child(1) b'), eq: q('.pos-acct span:nth-child(2) b'), open: q('.pos-acct span:nth-child(3) b'),
        margin: q('.pos-margin b'), level: q('.pos-margin small'), free: q('.pos-free b'), today: q('.pos-today b'), todayAll: q('.pos-today small') }); })()`));
    check('money: per position — P/L at SL with % of balance, P/L at TP, floating P/L', mt.slRow === 'SL −$19.30 (−1.93%)' && mt.tpRow === 'TP +$30.00' && mt.noRow === '' && /^\+\$5\.30/.test(mt.fl12), mt);
    check('money: totals — balance, equity, open P/L, margin, free margin, realized today (deposit excluded)', mt.bal === '$1,000.00' && mt.eq === '$995.30' && mt.open === '+$5.30' && mt.margin === '$40.00' && /2488%/.test(mt.level) && mt.free === '$955.30' && mt.today === '+$11.30' && mt.todayAll === 'รวมลอยตัว +$16.60', mt);
    ipcMain.removeHandler('mt5-deals'); ipcMain.handle('mt5-deals', () => []);
    const mo = JSON.parse(await js(`(() => { const el = document.getElementById('positions-panel'), titles = (PT.main.priceLines ? PT.main.priceLines() : []).map((l) => l.options().title);
      const pill = document.getElementById('pnl-pill');
      return JSON.stringify({ titles, sl: titles.find((t) => /^SL /.test(t)) || '', tp: titles.find((t) => /^TP /.test(t)) || '', agg: titles.find((t) => /^รวม /.test(t)) || '',
        entry: titles.find((t) => /^SELL 0.02/.test(t)) || '', nosl: el.querySelectorAll('.pos-nosl').length, sub: el.querySelectorAll('tr.pos-sub').length,
        risk: (el.querySelector('.pos-sl b') || {}).textContent || '', riskPct: (el.querySelector('.pos-sl small') || {}).textContent || '', bal: (el.querySelector('.pos-acct b') || {}).textContent || '',
        pill: pill && !pill.classList.contains('hidden') ? pill.textContent : null, pillCls: pill ? pill.className : '' }); })()`));
    await shot('money-panel');
    check('money: SL line shows the loss there (SELL 0.02, 9.65 above → −$19.30, % of balance)', /^SL [\d.]+ · −\$19\.30 \(−1\.9%\)$/.test(mo.sl), mo.sl);
    check('money: TP line shows the profit there (+$30.00)', /· \+\$30\.00/.test(mo.tp), mo.tp);
    check('money: entry label = lots · P/L with currency · points', /^SELL 0\.02 · \$0\.00 · 0 pts$/.test(mo.entry), mo.entry);
    check('money: several positions → one "รวม" break-even line with lots and P/L', /^รวม 2 ไม้ · 0\.03 lot SELL · จุดคุ้มทุน · \+\$5\.30$/.test(mo.agg), mo.agg);
    check('money: panel flags the position without SL, shows a per-symbol subtotal, totals and currency', mo.nosl === 1 && mo.sub === 1 && mo.risk === '−$19.30' && /ของ Balance/.test(mo.riskPct) && mo.bal === '$1,000.00', mo);
    check('money: header pill shows open positions and floating P/L', mo.pill === '2 ไม้ · +$5.30' && /pnl-up/.test(mo.pillCls), { pill: mo.pill, cls: mo.pillCls });
    // broker credit / bonus (EA 1.06): shown only when non-zero; equity includes it, balance and % of balance do not
    const noCr = await js(`document.querySelectorAll('#positions-panel .pos-credit').length`);
    await js(`(() => { const m = JSON.parse(JSON.stringify(window.__posMoney)); m.acct.credit = 300; m.acct.equity = 1295.3; m.acct.free = 1255.3; window.__posCredit = m; return true; })()`);
    send('positions', await js('window.__posCredit')); await new Promise((r) => setTimeout(r, 1000));
    const cr = JSON.parse(await js(`(() => { const el = document.getElementById('positions-panel'), q = (s) => (el.querySelector(s) || {}).textContent || '';
      return JSON.stringify({ credit: q('.pos-credit'), title: (el.querySelector('.pos-credit') || {}).title || '', bal: q('.pos-acct span:nth-child(1) b'), eq: q('.pos-acct span:nth-child(2) b'), open: q('.pos-acct span:nth-child(3) b'), slRow: q('tr[data-ticket="11"] [data-k=sl]') }); })()`));
    await shot('money-panel-credit');
    check('credit: hidden when 0; with 300 shows "เครดิต/โบนัส $300.00 ถอนไม่ได้", equity includes it, floating and % of balance unchanged', +noCr === 0 && /เครดิต\/โบนัส\$300\.00ถอนไม่ได้/.test(cr.credit) && /ถอนไม่ได้/.test(cr.title) && cr.bal === '$1,000.00' && cr.eq === '$1,295.30' && cr.open === '+$5.30' && cr.slRow === 'SL −$19.30 (−1.93%)', { noCr, cr });
    send('positions', null); await new Promise((r) => setTimeout(r, 150));
    send('positions', await js('window.__posMoney')); await new Promise((r) => setTimeout(r, 600));
    // cent account: amounts in USC with the USD equivalent
    // (EA 1.04 tick value in USC: XAUUSDc tick 0.01 = 1 USC per 1.0 lot → 2.00 lots × 9.65 = −1,930 USC = −1.93% of 100,000 USC)
    await js(`(() => { const m = JSON.parse(JSON.stringify(window.__posMoney)); m.acct.currency = 'USC'; m.acct.balance = 100000; m.acct.equity = 99530; m.acct.margin = 4000; m.acct.free = 95530;
      Object.assign(m.positions[0], { vol: 2, tv: 1, tsz: 0.01, cs: 100 }); window.__posCent = m; return true; })()`);
    send('positions', await js('window.__posCent'));
    await new Promise((r) => setTimeout(r, 1300));
    const mc = JSON.parse(await js(`(() => { const el = document.getElementById('positions-panel'), q = (s) => (el.querySelector(s) || {}).textContent || '', titles = (PT.main.priceLines ? PT.main.priceLines() : []).map((l) => l.options().title);
      return JSON.stringify({ bal: q('.pos-acct b'), eq: q('.pos-acct small'), pill: document.getElementById('pnl-pill').textContent, slRow: q('tr[data-ticket="11"] [data-k=sl]'), free: q('.pos-free b'), freeEq: q('.pos-free small'),
        slLine: titles.find((t) => /^SL /.test(t)) || '', entry: titles.find((t) => /^SELL 2 /.test(t)) || '' }); })()`));
    await shot('money-cent');
    check('money: cent account shows USC and the USD equivalent', mc.bal === '100,000.00 USC' && mc.eq === '≈ $1,000.00' && / USC$/.test(mc.pill) && mc.free === '95,530.00 USC' && mc.freeEq === '≈ $955.30', mc);
    check('money: cent account — SL in USC from the EA tick value, on the row and on the chart line', mc.slRow === 'SL −1,930.00 USC (−1.93%)' && /^SL [\d.]+ · −1,930\.00 USC \(−1\.9%\)$/.test(mc.slLine) && /USC/.test(mc.entry), mc);
    // planner: uses the EA tick value of the chart symbol (here a broker quirk 1.10 per tick → 110 per 1.0 move instead of the typical 100)
    await js(`(() => { const m = JSON.parse(JSON.stringify(window.__posMoney)); Object.assign(m.positions[0], { tv: 1.1, tsz: 0.01, cs: 100 }); window.__posTv = m; return true; })()`);
    send('positions', await js('window.__posTv')); await new Promise((r) => setTimeout(r, 1300));
    const pe = JSON.parse(await js(`(() => { const keep = { ...PT.S.plan }; document.querySelector('#tabs [data-tab="calc"]').click();
      Object.assign(PT.S.plan, { account: 'auto', balance: '10000', riskMode: 'pct', risk: '1', side: 'buy', entry: '3500.00', sl: '3490.00', tp1: '', tp2: '', adds: '0', vpp: '', lotStep: 0.01, minLot: 0.01 });
      PT.renderPlanner(); const r = PT.computePlan(), vi = PT.vppInfo(), src = document.querySelector('#planner [data-vpp-src]');
      const out = { src: vi.src, v: vi.v, rv: r.v, lot: r.totalLot, ui: src && src.dataset.vppSrc, text: src ? src.textContent : '' };
      PT.S.plan.vpp = '100'; PT.renderPlanner(); out.manual = PT.vppInfo().src; out.manualLot = PT.computePlan().totalLot; PT.S.plan.vpp = '';
      document.getElementById('planner').scrollIntoView({ block: 'start' }); window.__planKeep = keep; return JSON.stringify(out); })()`));
    await new Promise((r) => setTimeout(r, 200)); await shot('calc-ea-tickvalue');
    await js(`Object.assign(PT.S.plan, window.__planKeep); PT.savePlan(); PT.renderPlanner(); document.querySelector('#tabs [data-tab="market"]').click(); true`);
    check('planner: uses the EA tick value ($100 risk / (10.0 × 110) = 0.09 lot), typed value still wins', pe.src === 'ea' && Math.abs(pe.v - 110) < 1e-9 && Math.abs(pe.rv - 110) < 1e-9 && Math.abs(pe.lot - 0.09) < 1e-9 && pe.ui === 'ea' && /จาก MT5/.test(pe.text) && /\$110\.00/.test(pe.text) && pe.manual === 'manual' && Math.abs(pe.manualLot - 0.1) < 1e-9, pe);
    // planner with a USC account (auto): EA tick value in USC, money in USC
    send('positions', await js('window.__posCent')); await new Promise((r) => setTimeout(r, 1300));
    const pc = JSON.parse(await js(`(() => { const keep = { ...PT.S.plan }; Object.assign(PT.S.plan, { account: 'auto', balance: '100000', riskMode: 'pct', risk: '1', side: 'buy', entry: '3500.00', sl: '3490.00', tp1: '', tp2: '', adds: '0', vpp: '', lotStep: 0.01, minLot: 0.01 });
      PT.renderPlanner(); const r = PT.computePlan(), vi = PT.vppInfo(); Object.assign(PT.S.plan, keep); PT.savePlan(); PT.renderPlanner(); return JSON.stringify({ src: vi.src, v: vi.v, lot: r.totalLot}); })()`));
    check('planner: MT5 cent account → USC tick value used (1,000 USC risk / 10.0 / 100 = 1.00 cent lot)', pc.src === 'ea' && Math.abs(pc.v - 100) < 1e-9 && Math.abs(pc.lot - 1) < 1e-9, pc);
    // personal risk guardrails (src/core/risk-rules.ts · src/ui/risk · risk-guard.ts) with mocked EA data:
    // balance $1,000 · #11 SELL 0.02 with $19.30 at SL · #12 SELL 0.01 without SL (same symbol) · today: 2 losing trades (−$25)
    {
      ipcMain.removeHandler('mt5-deals'); ipcMain.handle('mt5-deals', () => [
        { ticket: 80, pos: 0, s: '', side: 'balance', entry: 'in', vol: 0, price: 0, profit: 300, commission: 0, swap: 0, time: todayAgo(900) },
        { ticket: 81, pos: 21, s: 'XAUUSD', side: 'buy', entry: 'in', vol: 0.01, price: 2000, profit: 0, commission: 0, swap: 0, time: todayAgo(900) },
        { ticket: 82, pos: 21, s: 'XAUUSD', side: 'sell', entry: 'out', vol: 0.01, price: 1988, profit: -12, commission: 0, swap: 0, time: todayAgo(600) },
        { ticket: 83, pos: 22, s: 'XAUUSD', side: 'buy', entry: 'in', vol: 0.01, price: 2000, profit: 0, commission: 0, swap: 0, time: todayAgo(500) },
        { ticket: 84, pos: 22, s: 'XAUUSD', side: 'sell', entry: 'out', vol: 0.01, price: 1987, profit: -13, commission: 0, swap: 0, time: todayAgo(120) }]);
      await js(`(() => { window.__notes = []; window.__NotifKeep = window.Notification; window.Notification = function (t, o) { window.__notes.push({ t, b: o && o.body }); };
        localStorage.removeItem('risk.notified'); localStorage.removeItem('risk.bannerHidden'); localStorage.removeItem('salerts.cfg'); PT.RISK.set(null); return 1; })()`);
      send('positions', null); await sleep(150); send('positions', await js('window.__posMoney')); await sleep(1300);
      const off = JSON.parse(await js(`(() => { const el = document.getElementById('positions-panel');
        return JSON.stringify({ off: !!el.querySelector('[data-risk=off]'), bar: !!el.querySelector('.risk-bar'), badges: el.querySelectorAll('.pos-rk').length, banner: !document.getElementById('risk-banner') || document.getElementById('risk-banner').classList.contains('hidden'), notes: window.__notes.length }); })()`));
      check('risk rules: off by default — a hint to set them, no bar/badges/banner/notification', off.off && !off.bar && off.badges === 0 && off.banner && off.notes === 0, off);
      // settings → กฎความเสี่ยง: presets fill the numbers and save locally
      const st = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); await PT.openSettings('risk'); await w(150);
        const sec = document.querySelector('#modal-settings section[data-sec=risk]'), vis = sec && !sec.classList.contains('hidden');
        document.querySelector('[data-risk-preset=conservative]').click(); await w(50); const c = PT.RISK.get(), saved = JSON.parse(localStorage.getItem('risk.rules') || 'null');
        document.querySelector('[data-risk-preset=standard]').click(); await w(50); const s = PT.RISK.get();
        const cb = document.querySelector('[data-rr="tradesPerDay.on"]'); cb.click(); await w(50); const t = PT.RISK.get().tradesPerDay.on;
        document.querySelector('[data-risk-preset=off]').click(); await w(50); const o = PT.RISK.get();
        PT.SETTINGS ? PT.SETTINGS.close() : document.querySelector('#modal-settings .x').click();
        return JSON.stringify({ vis, nav: !!document.querySelector('.st-nav [data-st=risk]'), c: [c.perTrade.on, c.perTrade.pct, c.dailyLoss.value], saved: saved && saved.perTrade.pct, s: [s.perTrade.pct, s.dailyLoss.value], t, off: [o.perTrade.on, o.dailyLoss.on, o.coolDown.on], keepPct: o.perTrade.pct }); })()`));
      check('risk rules: settings section with presets (conservative 1%/3%, standard 2%/5%), saved locally, all-off keeps the numbers', st.vis && st.nav && st.c[0] === true && st.c[1] === 1 && st.c[2] === 3 && st.saved === 1 && st.s[0] === 2 && st.s[1] === 5 && st.t === false && st.off.every((x) => x === false) && st.keepPct === 2, st);
      // every rule on its own, then all together
      const RULES = { perTrade: { on: true, pct: 1 }, dailyLoss: { on: true, mode: 'amt', value: 15, floating: true }, openRisk: { on: true, pct: 1.5 }, perSymbol: { on: true, max: 1 }, tradesPerDay: { on: true, max: 1 }, coolDown: { on: true, losses: 2, minutes: 60 } };
      const each = JSON.parse(await js(`(async () => { const R = ${JSON.stringify(RULES)}, out = {}, el = document.getElementById('positions-panel');
        for (const k of Object.keys(R)) { PT.RISK.set({ [k]: R[k] }); await new Promise((r) => setTimeout(r, 80));   // the Svelte panel re-renders asynchronously
          out[k] = { rules: [...el.querySelectorAll('.risk-issues li')].map((li) => li.dataset.rule + ':' + li.className), text: [...el.querySelectorAll('.risk-issues li')].map((li) => li.textContent).join(' | '),
            b11: (el.querySelector('tr[data-ticket="11"] .pos-rk') || {}).className || '', b12: (el.querySelector('tr[data-ticket="12"] .pos-rk') || {}).className || '',
            meters: [...el.querySelectorAll('.risk-m')].map((m) => m.dataset.m + '=' + m.querySelector('b').textContent) }; }
        return JSON.stringify(out); })()`));
      const has = (k, rule, lvl) => each[k].rules.includes(rule + ':' + lvl);
      check('risk rule per trade: #11 −$19.30 > 1% ($10.00) → violation badge; #12 without SL → violation (cannot be measured)', has('perTrade', 'perTrade', 'violation') && has('perTrade', 'noSL', 'violation') && /pos-rk violation/.test(each.perTrade.b11) && /pos-rk violation/.test(each.perTrade.b12) && /\$19\.30/.test(each.perTrade.text) && /\$10\.00/.test(each.perTrade.text) && /ตามกฎที่คุณตั้งไว้/.test(each.perTrade.text) && each.perTrade.meters.some((m) => m === 'pertrade=$10.00 (1%)'), each.perTrade);
      check('risk rule daily loss: closed −$25 (deposit excluded) + floating +$5.30 = −$19.70 ≥ $15 → violation, suggests a break', has('dailyLoss', 'dailyLoss', 'violation') && /พัก/.test(each.dailyLoss.text) && each.dailyLoss.meters.some((m) => m === 'daily=$19.70 / $15.00'), each.dailyLoss);
      check('risk rule open risk: $19.30 at SL > 1.5% ($15.00) → violation, meter shows used / allowed', has('openRisk', 'openRisk', 'violation') && each.openRisk.meters.some((m) => /^open=\$19\.30 \/ \$15\.00/.test(m)) && each.openRisk.b11 === '', each.openRisk);
      check('risk rule positions per symbol: 2 open > 1 → violation on both rows', has('perSymbol', 'perSymbol', 'violation') && /violation/.test(each.perSymbol.b11) && /violation/.test(each.perSymbol.b12), each.perSymbol);
      check('risk rule trades per day: 2 opened today > 1 → violation, meter "2 / 1 ไม้"', has('tradesPerDay', 'tradesPerDay', 'violation') && each.tradesPerDay.meters.some((m) => m === 'trades=2 / 1 ไม้'), each.tradesPerDay);
      check('risk rule cool-down: 2 losses in a row → reminder with time left, no badge on positions', has('coolDown', 'coolDown', 'warning') && /ขาดทุนติดกัน 2 ไม้/.test(each.coolDown.text) && /เหลืออีก \d+ นาที/.test(each.coolDown.text) && each.coolDown.b11 === '' && each.coolDown.meters.some((m) => /^streak=2 \/ 2 ไม้ · พักถึง/.test(m)), each.coolDown);
      check('risk rules: wording is non-advisory (no buy/sell/close instructions)', Object.values(each).every((x) => !/ควรซื้อ|ควรขาย|ปิดไม้นี้|ซื้อเลย|ขายเลย/.test(x.text)), null);
      // all rules on: banner + in-panel stop note; desktop notification once per breach (start from a clean "already told" list)
      await js(`(() => { window.__notes = []; localStorage.removeItem('risk.notified'); PT.RISK.set(null); return 1; })()`);
      const before = await js('window.__notes.length');
      await js(`PT.RISK.set(${JSON.stringify(RULES)}); PT.POSITIONS && PT.POSITIONS.refresh && PT.POSITIONS.refresh(); 1`); await sleep(1300);
      const all = JSON.parse(await js(`(() => { const el = document.getElementById('positions-panel'), b = document.getElementById('risk-banner');
        return JSON.stringify({ v: +el.querySelector('.risk-bar').dataset.violations, stop: !!el.querySelector('[data-risk-stop]'), state: el.querySelector('.risk-state').textContent,
          banner: b && !b.classList.contains('hidden') ? b.textContent : null, kind: b && b.dataset.kind, notes: window.__notes.length, first: window.__notes[0] || null,
          toast: [...document.querySelectorAll('#toasts .toast')].some((t) => /กฎ/.test(t.textContent)) }); })()`));
      await shot('risk-panel');
      check('risk rules: all on → violations counted, "daily loss reached" banner + panel note suggesting a break', all.v >= 6 && all.stop && /เกินกฎ/.test(all.state) && all.banner && /ถึงขีดขาดทุนต่อวัน/.test(all.banner) && /พักก่อน/.test(all.banner) && /ไม่ได้ปิดหรือหยุดออเดอร์/.test(all.banner) && all.kind === 'daily', all);
      check('risk rules: one desktop notification for the new breaches (+ toast), read-only note in it', before === 0 && all.notes === 1 && /อ่านอย่างเดียว/.test(all.first.b) && all.toast, { before, notes: all.notes, first: all.first });
      send('positions', await js('window.__posMoney')); await sleep(1300); await js('PT.POSITIONS && PT.POSITIONS.refresh && PT.POSITIONS.refresh(); 1'); await sleep(200);
      check('risk rules: no repeat notification for the same breach', (await js('window.__notes.length')) === 1, null);
      // quiet hours of smart alerts: new breach today → in-app only
      // a window from 1 h before to 1 h after now (it may wrap midnight): 00:00–23:59 would leave out the day's last minute
      await js(`(() => { const hm = (ms) => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
        localStorage.setItem('salerts.cfg', JSON.stringify({ quiet: { on: true, from: hm(Date.now() - 3600e3), to: hm(Date.now() + 3600e3) } })); localStorage.removeItem('risk.notified'); PT.POSITIONS.refresh(); return 1; })()`); await sleep(200);
      const q = JSON.parse(await js(`JSON.stringify({ notes: window.__notes.length, sent: (JSON.parse(localStorage.getItem('risk.notified') || '{}').ids || []).length })`));
      check('risk rules: quiet hours (smart alerts) → no desktop notification, breach still recorded', q.notes === 1 && q.sent >= 6, q);
      // banner: hide for today
      const hb = JSON.parse(await js(`(() => { document.querySelector('#risk-banner button').click(); PT.POSITIONS.refresh(); return JSON.stringify({ hidden: document.getElementById('risk-banner').classList.contains('hidden') }); })()`));
      check('risk rules: banner can be hidden for today', hb.hidden, hb);
      // planner: plan over the per-trade rule → warning before going to MT5 + max lot, measured on the MT5 balance
      const pl = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), keep = { ...PT.S.plan }; document.querySelector('#tabs [data-tab="calc"]').click();
        PT.RISK.set({ perTrade: { on: true, pct: 1 } });
        Object.assign(PT.S.plan, { account: 'std', balance: '1000', riskMode: 'pct', risk: '2', side: 'buy', entry: '3500.00', sl: '3490.00', tp1: '', tp2: '', adds: '0', vpp: '100', lotStep: 0.01, minLot: 0.01 });
        PT.renderPlanner(); await w(50); const r = PT.computePlan(), el = document.querySelector('#planner [data-risk-plan]');
        const out = { lot: r.totalLot, over: r.rule && r.rule.over, max: r.rule && r.rule.maxLot, src: r.rule && r.rule.src, ui: el && el.dataset.riskPlan, uiMax: el && el.dataset.maxLot, text: el ? el.textContent : '' };
        if (el) { el.scrollIntoView({ block: 'center' }); await w(100); }
        window.__planKeep2 = keep; return JSON.stringify(out); })()`));
      await shot('risk-planner');
      const fit = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const b = document.querySelector('#planner [data-risk-fit]'); b && b.click(); await w(50);
        const r = PT.computePlan(), el = document.querySelector('#planner [data-risk-plan]'); const out = { btn: !!b, lot: r.totalLot, ui: el && el.dataset.riskPlan, mode: PT.S.plan.riskMode, risk: PT.S.plan.risk };
        PT.RISK.set(null); PT.renderPlanner(); out.off = !document.querySelector('#planner [data-risk-plan]');
        Object.assign(PT.S.plan, window.__planKeep2); PT.savePlan(); PT.renderPlanner(); document.querySelector('#tabs [data-tab="market"]').click(); return JSON.stringify(out); })()`));
      check('risk planner: 0.02 lot loses $20 at SL > 1% of the MT5 balance ($10) → warning before MT5 + max lot 0.01', pl.lot === 0.02 && pl.over === true && pl.max === 0.01 && pl.src === 'mt5' && pl.ui === 'over' && pl.uiMax === '0.01' && /ก่อนไปเปิดใน MT5/.test(pl.text) && /lot สูงสุดตามกฎนี้ ≈ 0\.01/.test(pl.text) && /ตามกฎที่คุณตั้งไว้/.test(pl.text), pl);
      check('risk planner: "recalculate within the rule" → 0.01 lot, within the rule; rule off → no note', fit.btn && Math.abs(fit.lot - 0.01) < 1e-9 && fit.ui === 'ok' && fit.mode === 'amt' && fit.off, fit);
      // two MT5 accounts (accounts list from the multi-account agent): evaluated per account
      await js(`(() => { const m = JSON.parse(JSON.stringify(window.__posMoney)); m.accounts = [{ id: 'a1', currency: 'USD', balance: 1000 }, { id: 'a2', currency: 'USD', balance: 100000 }];
        m.positions[0].acc = 'a2'; m.positions[1].acc = 'a1'; window.__posMulti = m; return 1; })()`);
      await js(`PT.RISK.set({ perTrade: { on: true, pct: 1 } }); 1`);
      send('positions', await js('window.__posMulti')); await sleep(1300);
      const mm = JSON.parse(await js(`(() => { const el = document.getElementById('positions-panel'), bars = [...el.querySelectorAll('.risk-bar')];
        return JSON.stringify({ n: bars.length, acc: bars.map((b) => b.dataset.riskAccount), a2: bars[1] ? [...bars[1].querySelectorAll('.risk-issues li')].map((li) => li.dataset.rule) : null, a1: bars[0] ? [...bars[0].querySelectorAll('.risk-issues li')].map((li) => li.dataset.rule) : null, b11: (el.querySelector('tr[data-ticket="11"] .pos-rk') || {}).className || '' }); })()`));
      check('risk rules: several MT5 accounts → one bar per account ($19.30 is within 1% of $100k on a2; #12 without SL on a1)', mm.n === 2 && mm.acc.join() === 'a1,a2' && mm.a2.length === 0 && mm.a1.join() === 'noSL' && mm.b11 === '', mm);
      await js(`(() => { PT.RISK.set(null); localStorage.removeItem('salerts.cfg'); localStorage.removeItem('risk.notified'); localStorage.removeItem('risk.bannerHidden'); if (window.__NotifKeep) window.Notification = window.__NotifKeep; return 1; })()`);
      ipcMain.removeHandler('mt5-deals'); ipcMain.handle('mt5-deals', () => []);
    }
    send('positions', await js('window.__posMoney')); await new Promise((r) => setTimeout(r, 1300)); await shot('money-chart');
    send('status', { connected: true, loggedIn: true, stage: 'connected', symbols: ['XAUUSD'], traySymbol: 'XAUUSD', source: 'vcg' });
    await js(`PT.S.source = 'vcg'; true`); send('positions', null);
    await js(`PT.PAGES.close('learn'); PT.PAGES.close('news'); PT.PAGES.close('dashboard'); true`);
    // page tabs: open Log as a full page, side panel keeps working, close puts it back
    const pg = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
      PT.PAGES.open('log'); await w(150);
      const r = { bar: !document.getElementById('pagebar').classList.contains('hidden'), inPage: !!document.querySelector('#pages .page [id=tab-log]'),
        chartHidden: getComputedStyle(document.getElementById('chart-wrap')).display === 'none' || document.getElementById('chart-wrap').offsetParent === null, lessonsShown: document.querySelectorAll('#tab-log *').length > 3 };
      document.querySelector('#tabs [data-tab="calc"]').click(); await w(50);
      r.sideCalc = !document.getElementById('tab-calc').classList.contains('hidden') && !document.getElementById('tab-log').classList.contains('hidden');
      document.querySelector('#tabs [data-tab="log"]').click(); await w(50);
      r.learnTabFocusesPage = PT.PAGES.active() === 'log' && document.querySelector('#tabs [data-tab="calc"]').classList.contains('active');
      PT.PAGES.activate('chart'); await w(50); r.chartBack = getComputedStyle(document.getElementById('chart-wrap')).display !== 'none';
      PT.PAGES.close('log'); await w(50);
      r.docked = document.getElementById('tab-log').parentElement.id === 'side' && document.getElementById('tab-log').classList.contains('tab') && document.getElementById('pagebar').classList.contains('hidden');
      return JSON.stringify(r); })()`));
    check('page tabs: Log opens as a page, side tabs still work, close docks it back', Object.values(pg).every(Boolean), pg);
    await js(`PT.PAGES.open('news'); PT.PAGES.open('learn'); true`); await new Promise((r) => setTimeout(r, 300)); await shot('page-tabs'); await js(`PT.PAGES.close('learn'); PT.PAGES.close('news'); true`);
    const abd = JSON.parse(await js(`(() => { const a = document.querySelector('[data-sec="about"] .about-dev'); return JSON.stringify({ dev: !!a && /guitar-dev/.test(a.textContent), support: !!a && /สนับสนุนผู้พัฒนา/.test(a.textContent), issues: !!a && !!a.querySelector('a[href$="/issues"]') }); })()`));
    check('about: developer credit + support section', abd.dev && abd.support && abd.issues, abd);
    // ---------------- dashboard: many symbol charts + widgets, drag & drop, themes
    {
      reqs.length = 0;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      await js(`PT.DASH.open(); const sel = document.querySelector('#dashboard .dash-layout'); sel.value = '__p:ทองคำ'; sel.dispatchEvent(new Event('change')); true`);
      await wait(700);
      const d1 = JSON.parse(await js(`JSON.stringify({ active: PT.PAGES.active(), n: document.querySelectorAll('#dashboard .wd').length, charts: document.querySelectorAll('#dashboard .wd-chart').length,
        kinds: [...new Set([...document.querySelectorAll('#dashboard .wd')].map((e) => e.className.match(/wd-(\\w+)/)[1]))] })`));
      const slots = reqs.filter((r) => /^w\d/.test(r.slot || ''));
      check('dashboard: opens as a page with the default widgets', d1.active === 'dashboard' && d1.n === 7 && d1.charts === 4 && ['quotes', 'sessions', 'news'].every((k) => d1.kinds.includes(k)), d1);
      check('dashboard: separate chart slots for several symbols (visible ones only)', new Set(slots.map((r) => r.slot)).size >= 3 && new Set(slots.map((r) => r.symbol)).size >= 2, slots.map((r) => r.slot + ':' + r.symbol + '/' + r.candleType));
      const base = { XAUUSD: 3510, EURUSD: 1.0861, BTCUSD: 96800 }, ending = (arr, px) => { const k = px / arr.at(-1).close; return arr.map((c) => ({ ...c, open: c.open * k, high: c.high * k, low: c.low * k, close: c.close * k })); };
      for (const r of slots) send('chart', { type: 'chart', slot: r.slot, data: { symbol: r.symbol, history: { candles: ending(walk(400, r.candleType === 2 ? 900 : 3600, base[r.symbol] || 100, r.symbol === 'EURUSD' ? 0.0009 : 0.0016, r.slot.length + r.candleType * 13), base[r.symbol] || 100) } } });
      send('quotes', [{ symbol: 'EURUSD', time: new Date().toISOString(), bid: 1.0861, ask: 1.0862, digits: 5, spread: 0.0001, change: 0.002, changePct: 0.18 }, { symbol: 'BTCUSD', time: new Date().toISOString(), bid: 96800, ask: 96820, digits: 2, spread: 20, change: -800, changePct: -0.82 }]);
      await wait(1500);
      const d2 = JSON.parse(await js(`JSON.stringify({ feeds: PT.DASH.feeds(), msgs: [...document.querySelectorAll('#dashboard .wd-msg:not(.hidden)')].length, px: [...document.querySelectorAll('#dashboard .wd-px b')].map((e) => e.textContent) })`));
      check('dashboard: chart widgets get their own candles', d2.feeds.length >= 3 && d2.feeds.every((f) => f.n > 300) && d2.msgs === 0, d2);
      await wait(1100);
      const dcd = JSON.parse(await js(`JSON.stringify(PT.countdowns.filter((c) => c.shown && c.size < 11).map((c) => c.text))`));
      check('dashboard: chart widgets show the candle countdown too', dcd.length >= 3 && dcd.every((t) => /^\d\d:\d\d$/.test(t)), dcd);
      await A.shot('dashboard-dark');
      // drag the first widget onto the 4th one
      const dr = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); PT.DASH.setEdit(true); await w(100);
        const before = PT.DASH.layout().map((x) => x.id), els = [...document.querySelectorAll('#dashboard .wd')];
        const h = els[0].querySelector('.wd-drag').getBoundingClientRect(), t = els[2].getBoundingClientRect();
        const ev = (type, x, y, el) => (el || window).dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, isPrimary: true }));
        ev('pointerdown', h.x + 5, h.y + 5, els[0].querySelector('.wd-drag'));
        for (let i = 1; i <= 8; i++) { ev('pointermove', h.x + (t.x + t.width * 0.75 - h.x) * i / 8, h.y + (t.y + t.height * 0.8 - h.y) * i / 8); await w(16); }
        ev('pointerup', t.x + t.width * 0.75, t.y + t.height * 0.8); await w(100);
        const after = PT.DASH.layout().map((x) => x.id), saved = JSON.parse(localStorage.getItem('dash.layout')).layouts[PT.DASH.cfg().cur].map((x) => x.id);
        return JSON.stringify({ order: after.map((id) => before.indexOf(id)).join(), moved: before[0] !== after[0] && after.indexOf(before[0]) >= 1, saved: JSON.stringify(saved) === JSON.stringify(after), dom: [...document.querySelectorAll('#dashboard .wd')].map((e) => e.dataset.id).join() === after.join() }); })()`));
      check('dashboard: drag & drop reorders and saves the layout', dr.moved && dr.saved && dr.dom, dr);
      await js(`document.querySelector('#dashboard .dash-add').click(); true`); await wait(200); await A.shot('dashboard-edit');
      const ar = JSON.parse(await js(`(() => { const n0 = PT.DASH.layout().length; document.querySelector('#dashboard [data-add="notes"]').click(); const n1 = PT.DASH.layout().length;
        const id = PT.DASH.layout().at(-1).id; document.querySelector('#dashboard .wd[data-id="' + id + '"] .wd-rm').click(); return JSON.stringify({ n0, n1, n2: PT.DASH.layout().length, dom: document.querySelectorAll('#dashboard .wd').length }); })()`));
      check('dashboard: add and remove a widget from the catalog', ar.n1 === ar.n0 + 1 && ar.n2 === ar.n0 && ar.dom === ar.n0, ar);
      await js(`document.querySelector('#dashboard .cat-x').click(); PT.DASH.setEdit(false); PT.THEME.set('light'); true`); await wait(400);
      const lt = JSON.parse(await js(`JSON.stringify({ bg: getComputedStyle(document.querySelector('#dashboard .wd')).backgroundColor, dash: getComputedStyle(document.querySelector('#dashboard')).backgroundColor })`));
      const lum = (c) => { const m = c.match(/\d+/g).map(Number); return (m[0] + m[1] + m[2]) / 3; };
      check('dashboard: light theme applies to widgets', lum(lt.bg) > 200 && lum(lt.dash) > 200, lt);
      await A.shot('dashboard-light');
      await js(`PT.THEME.set('dark'); PT.DASH.close(); true`); await wait(200);
      check('dashboard: closing returns to the chart', await js(`PT.PAGES.active() === 'chart' && getComputedStyle(document.getElementById('chart-wrap')).display !== 'none'`));
      // the grid button in the title bar says "แดชบอร์ด" on wide windows (easy to find), icon only at <= 1180 px
      const dlbl = () => js(`(() => { const b = document.getElementById('dash-btn'), s = b && b.querySelector('.tb-lbl'), ic = b && b.querySelector('svg');
        return JSON.stringify({ text: s ? s.textContent : null, shown: !!s && s.getBoundingClientRect().width > 0, icon: !!ic && ic.getBoundingClientRect().width > 0, vw: innerWidth }); })()`).then(JSON.parse);
      const sz0 = A.w.getSize();
      A.w.setSize(1400, 900); await wait(400); const lw = await dlbl();
      A.w.setSize(1100, 760); await wait(400); const ln = await dlbl();
      A.w.setSize(sz0[0], sz0[1]); await wait(300);
      check('dashboard: title-bar grid button shows "แดชบอร์ด" on a wide window and hides the label at <= 1180 px (icon stays)',
        lw.text === 'แดชบอร์ด' && lw.shown && lw.icon && lw.vw > 1180 && !ln.shown && ln.icon && ln.vw <= 1180, { lw, ln });
    }
    // trader features: MTF link groups + HTF overlay, data-trust chip, honest back-test stats (tests/ui/trader-scenario.js)
    await require('./trader-scenario')({ A, check, sleep, reqs, walk, candles });
    // BTCUSD widget: no zero-price bars from broken history rows or bid 0 / null quotes (tests/ui/zero-bars-scenario.js)
    await require('./zero-bars-scenario')({ A, check, sleep, reqs, walk });
    // drawings on dashboard chart widgets (synced with the main chart), hide/show all, layout edit hint + resize (tests/ui/drawings-scenario.js)
    await require('./drawings-scenario').dashboard({ A, check, sleep, reqs, walk });
    // several MT5 accounts at once (after the dashboard block: the scenario opens/closes the dashboard page itself): two mocked EAs on two ports (real bridges from gen/main/mt5.js)
    await require('./accounts-scenario')({ ROOT, A, ipcMain, check, sleep, reqs });
    // trading actions (bulk close, SL/TP, order ticket, confirmation, rules, live word): mt5-trade + trade-settings are MOCKED, no real order is ever sent
    await require('./trading-scenario')({ A, ipcMain, check, sleep });
    // "เชื่อมมือถือ": QR in Settings → a phone window opens the link on the REAL host module (fake MT5 data, fake key store), pairs,
    // reads the same account, an order needs the confirmation window, revoke cuts it off (tests/ui/phone-link-scenario.js; no real order)
    await require('./phone-link-scenario')({ ROOT, A, BrowserWindow, ipcMain, check, sleep });
    // upgrade from price-tracker-app v2.16.3: its localStorage + a schema:3 backup file, in windows of their own (tests/fixtures/v2.16.3)
    await require('./upgrade-scenario')({ ROOT, BrowserWindow, check, sleep });
    // ---- money management: lessons, plan table, practice problems, cent accounts (mm.js / mm-learn.ts / planner.ts)
    const mmL = JSON.parse(await js(`(() => { const ls = PT.LEARN.lessons().filter((l) => l.cat === 'mm'); PT.LEARN.open('p:mmplan');
      return JSON.stringify({ cat: !!document.querySelector('#learn-center .lc-cat[data-cat="mm"]'), n: ls.length, plan: !!document.querySelector('#learn-center .mm-widget[data-w="plan"]') }); })()`));
    await new Promise((r) => setTimeout(r, 200));
    const mmP = JSON.parse(await js(`(() => { const w = document.querySelector('#learn-center .mm-widget[data-w="plan"]'); if (!w || !w.dataset.on) return JSON.stringify({ mounted: false });
      const click = (k, v) => w.querySelector('[data-p="' + k + '"][data-v="' + v + '"]').click();
      click('risk', 1); click('type', 'auto'); click('size', 100); const s100 = w.querySelector('.mm-sum').textContent, l100 = w.querySelector('.mm-t tbody tr:last-child td:nth-child(2) b').textContent;
      click('size', 10000); const s10k = w.querySelector('.mm-sum').textContent, l10k = w.querySelector('.mm-t tbody tr:first-child td:nth-child(2) b').textContent;
      click('size', 1000); return JSON.stringify({ mounted: true, cent100: /เซ็นต์/.test(s100) && /10,000 USC/.test(s100), l100, std10k: /มาตรฐาน/.test(s10k), l10k }); })()`));
    await new Promise((r) => setTimeout(r, 200)); await shot('mm-plan');
    await js(`(() => { const l = PT.LEARN.lessons().find((x) => x.cat === 'mm' && /บัญชีเซ็นต์/.test(x.title)); if (l) PT.LEARN.open(l.id); })(); true`);
    await new Promise((r) => setTimeout(r, 150)); await shot('mm-lesson');
    check('mm: lessons category with 10+ lessons', mmL.cat && mmL.n >= 10 && mmL.plan, mmL);
    check('mm: plan table switches account size ($100 → cent 0.10 cent lot, $10k → 0.33 lot)', mmP.mounted && mmP.cent100 && mmP.l100 === '0.10' && mmP.std10k && mmP.l10k === '0.33', mmP);
    const mmQ = JSON.parse(await js(`(async () => { const w8 = (ms) => new Promise((r) => setTimeout(r, ms));
      const btn = document.createElement('button'); btn.dataset.mmPractice = ''; document.body.appendChild(btn); btn.click(); btn.remove(); await w8(80);   // a lesson's "ฝึกโจทย์" button
      const w = document.querySelector('#learn-center .mm-widget[data-w="quiz"]'); if (!w || !w._mm) return JSON.stringify({ ok: false, view: PT.LEARN.view() });
      w._mm.next(); const p = w._mm.get(); const put = (v) => { w.querySelector('.mm-ans input').value = v; w.querySelector('.mm-ans button').click(); };
      put(String(p.answer * 1.5 + 1)); await w8(30); const bad = !!w.querySelector('.mm-bad');
      put(String(p.answer)); await w8(30); const good = !!w.querySelector('.mm-ok'), steps = w.querySelectorAll('.mm-steps li').length;
      return JSON.stringify({ ok: true, reached: PT.LEARN.view() === 'p:mmquiz' && PT.PAGES.active() === 'learn', kind: p.kind, bad, good, steps }); })()`));
    await shot('mm-quiz');
    check('mm: practice opens in the learning center — wrong answer flagged, right answer accepted with worked steps', mmQ.ok && mmQ.reached && mmQ.bad && mmQ.good && mmQ.steps >= 2, mmQ);
    await js(`PT.LEARN.close(true); true`);
    const cent = JSON.parse(await js(`(() => { const keep = { ...PT.S.plan }; document.querySelector('#tabs [data-tab="calc"]').click();
      Object.assign(PT.S.plan, { account: 'cent', balance: '10000', riskMode: 'pct', risk: '1', side: 'buy', entry: '3500.00', sl: '3490.00', tp1: '', tp2: '', adds: '0', vpp: '', lotStep: 0.01, minLot: 0.01 });
      PT.renderPlanner(); const r = PT.computePlan(); const t = document.getElementById('planner').textContent;
      const out = { lot: r.totalLot, usc: /USC/.test(t), centLot: /cent lot/.test(t), std: /0\\.0010 lot มาตรฐาน/.test(t), label: /ทุน \\(USC\\)/.test(t), tab: !document.getElementById('tab-calc').classList.contains('hidden') };
      document.getElementById('planner').scrollIntoView({ block: 'start' });
      window.__planKeep = keep; return JSON.stringify(out); })()`));
    await new Promise((r) => setTimeout(r, 200)); await shot('calc-cent');
    await js(`Object.assign(PT.S.plan, window.__planKeep); PT.savePlan(); PT.renderPlanner(); document.querySelector('#tabs [data-tab="market"]').click(); true`);
    check('mm: calculator cent account (10,000 USC, 1%, SL 1000 pts → 0.10 cent lot = 0.0010 lot)', Math.abs(cent.lot - 0.1) < 1e-9 && cent.usc && cent.centLot && cent.std && cent.label, cent);
    const ff = JSON.parse(await js(`(async () => { PT.NEWSPAGE.open(); await new Promise((r) => setTimeout(r, 200)); const r = { btns: document.querySelectorAll('#news-page [data-ff]').length };
      const b = document.querySelector('#news-page [data-ff=calendar]'); if (b) b.click(); await new Promise((r) => setTimeout(r, 100)); PT.NEWSPAGE.close(); return JSON.stringify(r); })()`));
    check('news page: Forex Factory buttons open the site in-app', ff.btns === 2 && globalThis.__siteOpened === 'https://www.forexfactory.com/calendar', { ...ff, opened: globalThis.__siteOpened });
    // trading journal ("ผลการเทรด") with the sample account
    const w8 = (ms) => new Promise((r) => setTimeout(r, ms));
    await js(`PT.JOURNALPAGE.setRange && PT.store.set('jr.range', 'all'); PT.JOURNALPAGE.sample(true, ${JOURNAL_AT}).then(() => PT.JOURNALPAGE.open()); true`); await w8(700); await js(`PT.JOURNALPAGE.setRange('all'); true`); await w8(400);
    const jr = JSON.parse(await js(`(() => { const d = PT.JOURNALPAGE.data(), st = d.st, el = document.getElementById('journal-page');
      const sum = Math.round(d.ts.reduce((a, t) => a + t.net, 0) * 100) / 100;
      const big = el.querySelector('.jr-kpi.big .jr-kv').textContent;
      return JSON.stringify({ page: PT.PAGES.active(), trades: st.trades, net: st.net, sum, big, kpis: el.querySelectorAll('.jr-kpi').length,
        days: el.querySelectorAll('.jr-cd[data-day]:not([disabled])').length, rows: el.querySelectorAll('tr[data-pos]').length,
        charts: el.querySelectorAll('.jr-chart canvas').length, months: el.querySelectorAll('.jr-mt tbody td:not(.none):not(.tot)').length, note: /เก็บไว้ในเครื่องนี้เท่านั้น/.test(el.textContent) }); })()`));
    await shot('journal-dark');
    check('journal: opens with the sample account, KPIs match the trades', jr.page === 'journal' && jr.trades > 50 && Math.abs(jr.net - jr.sum) < 0.01 && jr.big.includes(Math.abs(jr.net).toLocaleString('en-US', { minimumFractionDigits: 2 })) && jr.kpis === 8 && jr.note, jr);
    check('journal: calendar days, monthly table, charts and trade rows', jr.days > 3 && jr.months >= 4 && jr.charts >= 2 && jr.rows === 15, jr);
    const jr7 = JSON.parse(await js(`(() => { PT.JOURNALPAGE.setRange('7d'); const a = PT.JOURNALPAGE.data().st.trades; PT.JOURNALPAGE.setRange('all'); return JSON.stringify({ a, all: PT.JOURNALPAGE.data().st.trades }); })()`));
    check('journal: range switch changes the numbers', jr7.a < jr7.all && jr7.a >= 0, jr7);
    await js(`document.querySelector('#journal-page .jr-cd[data-day]:not([disabled])').click(); true`); await w8(300);
    await js(`document.getElementById('journal-page').scrollTop = 520; document.getElementById('pages').scrollTop = 520; true`); await w8(200); await shot('journal-calendar');
    const dayRows = await js(`document.querySelectorAll('#journal-page tr[data-pos]').length`);
    check('journal: calendar day filters the trades', dayRows >= 1 && dayRows <= 3, dayRows);
    const before = reqs.length;
    await js(`document.querySelector('#journal-page tr[data-pos]').click(); true`); await w8(300);
    const jd = JSON.parse(await js(`(() => { const dr = document.getElementById('jr-drawer'), row = document.querySelector('#journal-page tr[data-pos]');
      return JSON.stringify({ open: !!dr, pos: dr && dr.dataset.pos, row: row.dataset.pos, tl: dr ? dr.querySelectorAll('.jr-tl li').length : 0, r: dr && dr.querySelector('[data-r]').textContent, shots: dr ? dr.querySelectorAll('[data-shot]').length : 0, setups: dr ? dr.querySelectorAll('[data-f=setups] button').length : 0 }); })()`));
    check('journal v2: trade row opens the detail drawer (timeline, R, shots, note form)', jd.open && jd.pos === jd.row && jd.tl >= 2 && /R$|—/.test(jd.r) && jd.shots === 2 && jd.setups >= 12, jd);
    // the fake MT5 answers the chart request with history ending a little after the trade (the sample trades are in
    // the past of JOURNAL_AT, older than the 1H bars loaded so far)
    const SECS = { 0: 60, 1: 300, 2: 900, 3: 3600, 4: 14400, 5: 86400, 6: 604800 };
    const answerTrade = async (pos) => { const t = JSON.parse(await js(`JSON.stringify(PT.JOURNALPAGE.data().all.find((x) => x.pos === ${pos}))`)), tfNow = await js('PT.S.tf'), sec = SECS[tfNow];
      if (!(await js('PT.S.pendingHistory'))) await js('PT.loadChart(); true');     // same timeframe: reload, so the fake MT5 can send history around the trade
      for (let i = 0; i < 20 && !reqs.slice(before).some((r) => r.candleType === tfNow); i++) await w8(50);
      send('chart', { type: 'chart', slot: 'main', data: { history: { candles: candles(600, sec, 5, await js('PT.S.candles.at?.(-1)?.close || (PT.S.quotes.XAUUSD && PT.S.quotes.XAUUSD.bid) || 3500'), t.close + 40 * sec) } } });
      return { t, sec }; };
    const marksOk = () => js(`(() => { const c = PT.S.candles, m = PT.drawings.filter((d) => d.by === 'journal'), ts = new Set(c.map((x) => x.time));
      return JSON.stringify({ n: m.length, ok: m.length >= 1 && m.every((d) => d.pts.every((p) => Number.isFinite(p.time) && ts.has(p.time))), times: m.map((d) => d.pts[0].time), first: c[0] && c[0].time, bars: c.length }); })()`).then(JSON.parse);
    const drPos = +(await js(`document.getElementById('jr-drawer').dataset.pos`));
    await js(`document.querySelector('#jr-drawer [data-a=chart]').click(); true`); await w8(150);
    const at = await answerTrade(drPos); await w8(900);
    const jt = JSON.parse(await js(`JSON.stringify({ page: PT.PAGES.active(), drawer: !!document.getElementById('jr-drawer') })`)), jm = await marksOk();
    check('journal: "ดูบนกราฟ" in the drawer opens the chart with entry/exit marks on candles of the trade', jt.page === 'chart' && jm.ok && jm.first < Math.min(...jm.times) && !jt.drawer && reqs.length >= before, { ...jt, ...jm, reqs: reqs.length - before });
    {
      // regression: the timeframe switch empties the chart until MT5 answers. Marks used to be placed after 4 s
      // anyway, with an undefined time on an empty chart (and S.candles stayed []); now they wait for the candles.
      const cur = await js('PT.S.tf'), want = cur === 1 ? 3 : 1;   // 5m ↔ 1H: a trade shorter than 3 h opens on 5m, 3 h – 2 days on 1H
      const pos = await js(`(() => { const t = PT.JOURNALPAGE.data().ts.find((x) => x.closed && x.duration != null && (${want} === 1 ? x.duration < 3 * 3600 : x.duration >= 3 * 3600 && x.duration < 2 * 86400)); return t ? t.pos : null; })()`);
      const b2 = reqs.length;
      await js(`(() => { PT.drawings = PT.drawings.filter((d) => d.by !== 'journal'); PT.JOURNALPAGE.showOnChart(PT.JOURNALPAGE.data().ts.find((x) => x.pos === ${pos})); return true; })()`);
      await w8(4600);   // past the old 4 s give-up, no answer from MT5 yet
      const waiting = JSON.parse(await js(`JSON.stringify({ tf: PT.S.tf, bars: PT.S.candles.length, pending: PT.S.pendingHistory, marks: PT.drawings.filter((d) => d.by === 'journal').length })`));
      const req = reqs.slice(b2).find((r) => r.candleType === want);
      const t = JSON.parse(await js(`JSON.stringify(PT.JOURNALPAGE.data().ts.find((x) => x.pos === ${pos}))`));
      send('chart', { type: 'chart', slot: 'main', data: { history: { candles: candles(600, SECS[want], 6, await js('(PT.S.quotes.XAUUSD && PT.S.quotes.XAUUSD.bid) || 3500'), t.close + 40 * SECS[want]) } } }); await w8(900);
      const late = await marksOk();
      check('journal: trade on the chart with a timeframe still loading — no marks at an undefined time, placed on the candles once they arrive', pos != null && !!req && waiting.tf === want && waiting.bars === 0 && waiting.pending && waiting.marks === 0 && late.ok && late.bars > 500, { pos, want, req: !!req, waiting, late });
    }
    await js(`PT.JOURNALPAGE.open(); PT.THEME.set('light'); true`); await w8(600); await js(`document.getElementById('journal-page').scrollTop = 0; document.getElementById('pages').scrollTop = 0; true`); await w8(100); await shot('journal-light');
    const jl = await js(`getComputedStyle(document.getElementById('journal-page')).backgroundColor`);
    check('journal: light theme', /255, 255, 255|24[0-9], 24[0-9], 2[45][0-9]/.test(jl), jl);
    await js(`PT.THEME.set('dark'); PT.JOURNALPAGE.sample(false); true`); await w8(700); await shot('journal-empty');
    check('journal: empty state when no MT5 history', await js(`!!document.querySelector('#journal-page .jr-empty') && /ดูตัวอย่าง/.test(document.querySelector('#journal-page .jr-empty').textContent)`));
    {
      // journal v2 insights (sample notes): the table per setup matches journal-insights computed here
      const JI = require(path.join(ROOT, 'gen', 'journal-insights.js')), JOURNAL = require(path.join(ROOT, 'gen', 'journal.js'));
      await js(`PT.JOURNALPAGE.sample(true, ${JOURNAL_AT}).then(() => PT.JOURNALPAGE.open()); true`); await w8(900); await js(`PT.JOURNALPAGE.setRange('all'); true`); await w8(400);
      const pg = JSON.parse(await js(`JSON.stringify({ ts: PT.JOURNALPAGE.data().ts, v: PT.JOURNALPAGE.notes() })`));
      const exp = JI.insights(pg.ts, pg.v.notes, pg.v.plans);
      const tv = JSON.parse(await js(`(async () => { const a = !!document.getElementById('jr-insights'); document.querySelector('#journal-page [data-view=insights]').click(); await new Promise((r) => setTimeout(r, 120));
        return JSON.stringify({ before: a, after: !!document.getElementById('jr-insights'), kpis: document.querySelectorAll('#journal-page .jr-kpi').length, trades: !!document.getElementById('jr-trades') }); })()`));
      check('journal v2: Insights is its own tab (overview hidden, trades list kept for tagging)', !tv.before && tv.after && tv.kpis === 0 && tv.trades, tv);
      const ui = JSON.parse(await js(`(() => { const el = document.getElementById('jr-insights'); el.scrollIntoView({ block: 'start' });
        const num = (x) => +String(x.textContent).replace(/[^\\d.]/g, '') * (/[−-]/.test(x.textContent) ? -1 : 1);
        const rows = [...el.querySelectorAll('.jr-ins-tbl tbody tr[data-g]')].map((r) => ({ k: r.dataset.g, n: +r.children[1].textContent, small: r.classList.contains('small'), win: r.querySelector('[data-c=win]').textContent, exp: num(r.querySelector('[data-c=exp]')), r: r.querySelector('[data-c=r]').textContent }));
        return JSON.stringify({ rows, best: el.querySelector('[data-co=best] b').textContent, worst: el.querySelector('[data-co=worst] b').textContent, warn: el.querySelectorAll('.jr-small').length, cov: el.querySelector('.jr-ins-cov').textContent }); })()`));
      await w8(150); await shot('journal-insights');
      check('journal v2: insights per setup (n, order, small-sample flags) match the stats', ui.rows.length === exp.bySetup.length && ui.rows.every((r, i) => r.k === exp.bySetup[i].key && r.n === exp.bySetup[i].n && r.small === exp.bySetup[i].small) && exp.bySetup.length >= 4, { ui: ui.rows, exp: exp.bySetup.map((g) => [g.key, g.n]) });
      check('journal v2: insights show win rate, expectancy and average R per setup', ui.rows.every((r, i) => { const g = exp.bySetup[i]; return r.win === (g.winRate * 100).toFixed(0) + '%' && Math.abs(r.exp - g.exp) < 0.006 && r.r === (g.avgR == null ? '—' : (g.avgR > 0 ? '+' : '') + g.avgR.toFixed(2) + 'R'); }) && exp.bySetup.some((g) => g.avgR != null), { ui: ui.rows.slice(0, 3), exp: exp.bySetup.slice(0, 3).map((g) => [g.winRate, g.exp, g.avgR]) });
      check('journal v2: callouts best / worst setup + coverage', ui.best === (exp.best && exp.best.label) && ui.worst === (exp.worst && exp.worst.label) && new RegExp(`${exp.annotated} / ${exp.total}`).test(ui.cov), { ui, best: exp.best && exp.best.label, worst: exp.worst && exp.worst.label });
      const tabs = JSON.parse(await js(`(async () => { const r = {}; for (const k of ['emotion', 'mistake', 'plan']) { document.querySelector('#jr-insights [data-it=' + k + ']').click(); await new Promise((x) => setTimeout(x, 60)); r[k] = document.querySelectorAll('#jr-insights .jr-ins-tbl tbody tr[data-g]').length; } document.querySelector('#jr-insights [data-it=setup]').click(); return JSON.stringify(r); })()`));
      check('journal v2: insights by emotion / mistake / followed plan', tabs.emotion === exp.byEmotion.length && tabs.mistake === exp.byMistake.length && tabs.plan === exp.byPlan.length && tabs.plan === 2, tabs);
      const csv = JI.csvWithNotes(pg.ts, pg.v.notes, pg.v.plans);
      check('journal v2: CSV has the annotation columns', /setups,reason,emotion_before,emotion_after,followed_plan,mistakes,rating,lesson/.test(csv.split('\n')[0]) && csv.trimEnd().split('\n').length === pg.ts.filter((t) => t.closed).length + 1, csv.split('\n')[0]);

      // desktop path (no sample): MT5 history + positions seen by the main process → screenshots → "บันทึกไม้นี้" toast → drawer → save
      const view = JOURNAL.sample(7); delete view.sample; view.account = { key: 'test', broker: 'Test Broker', server: 'Test-Demo', currency: 'USD', demo: true }; view.status = { state: 'ok', msg: '' };
      const last = JOURNAL.trades(view.deals).filter((t) => t.closed).sort((a, b) => b.close - a.close)[0];
      const risk = Math.abs(last.closePrice - last.openPrice) || 1, sl = last.side === 'buy' ? last.openPrice - risk : last.openPrice + risk;
      const posOf = (sl2) => ({ ticket: last.pos, s: last.s, side: last.side, vol: last.vol, open: last.openPrice, sl: sl2, tp: 0, price: last.openPrice, profit: 0, swap: 0, time: last.open });
      const snapP = (ps) => ({ at: 0, acct: { balance: 1000 }, positions: ps, orders: [] });
      let caps = 0; const deps = { capture: async () => { caps++; return (await A.w.webContents.capturePage({ x: 0, y: 40, width: 640, height: 400 })).toPNG(); }, canShoot: (s) => JN.sameSymbol(last.s, s), onClosed: (c) => send('journal-trade-closed', { pos: c.pos, s: c.s }) };
      await JN.positionsHook(jn, 'test', snapP([]), deps); await JN.positionsHook(jn, 'test', snapP([posOf(sl)]), deps);
      const capOpen = caps; await JN.positionsHook(jn, 'test', snapP([]), deps);
      check('journal v2: screenshot captured when a position opens and when it closes', capOpen === 1 && caps === 2 && jn.view('test').shots[String(last.pos)].entry && jn.view('test').shots[String(last.pos)].exit, { capOpen, caps });
      ipcMain.removeHandler('journal-get'); ipcMain.handle('journal-get', () => view);
      await js(`PT.JOURNALPAGE.sample(false); PT.JOURNALPAGE.close(); true`); await w8(600);
      const qt = await js(`!!document.querySelector('#toasts .jr-qt[data-pos="${last.pos}"] .jr-qt-b')`);
      check('journal v2: "บันทึกไม้นี้" toast after a trade closes', qt);
      await js(`document.querySelector('#toasts .jr-qt .jr-qt-b').click(); true`); await w8(1200);
      const dd = JSON.parse(await js(`(() => { const dr = document.getElementById('jr-drawer'); return JSON.stringify({ page: PT.PAGES.active(), pos: dr && dr.dataset.pos, imgs: dr ? dr.querySelectorAll('.jr-shot img').length : 0, r: dr && dr.querySelector('[data-r]').textContent }); })()`));
      check('journal v2: toast opens the drawer of that trade with both screenshots and its R', dd.page === 'journal' && dd.pos === String(last.pos) && dd.imgs === 2 && /^[+−-]?\d+\.\d\dR$/.test(dd.r), dd);
      await js(`(() => { const dr = document.getElementById('jr-drawer'), q = (s) => dr.querySelector(s);
        q('[data-tag="OB"]').click(); q('[data-f=emoBefore] [data-emo=fomo]').click(); q('[data-f=emoAfter] [data-emo=calm]').click(); q('[data-f=followed] [data-v=no]').click(); q('[data-mk=early]').click(); q('[data-star="2"]').click();
        const ta = q('[data-f=reason]'); ta.value = 'ราคาแตะ OB แต่ยังไม่มีแท่งยืนยัน'; ta.dispatchEvent(new Event('input', { bubbles: true }));
        const le = q('[data-f=lesson]'); le.value = 'รอ CHoCH ก่อนเข้า'; le.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`); await w8(100);
      await shot('journal-drawer');
      await js(`document.querySelector('#jr-drawer [data-a=save-note]').click(); true`); await w8(300);
      // my own pictures: paste an image, drop an image, "capture the chart now" (chart brought to the front, then back)
      const pics = JSON.parse(await js(`(async () => { const w8 = (ms) => new Promise((r) => setTimeout(r, ms));
        const mk = (c) => new Promise((r) => { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 40; const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 64, 40); cv.toBlob((b) => r(new File([b], 'x.png', { type: 'image/png' })), 'image/png'); });
        const dt1 = new DataTransfer(); dt1.items.add(await mk('#f00')); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt1, bubbles: true })); await w8(500);
        const a = document.querySelectorAll('#jr-drawer .jr-mine img').length;
        const dt2 = new DataTransfer(); dt2.items.add(await mk('#0f0')); const dr = document.getElementById('jr-drawer');
        dr.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt2, bubbles: true, cancelable: true })); await w8(50); const over = dr.classList.contains('over');   // the drawer's class is Svelte state: applied on the next tick
        dr.dispatchEvent(new DragEvent('drop', { dataTransfer: dt2, bubbles: true, cancelable: true })); await w8(500);
        const b = document.querySelectorAll('#jr-drawer .jr-mine img').length;
        const txt = new DataTransfer(); txt.setData('text/plain', 'hello'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: txt, bubbles: true })); await w8(200);
        const c = document.querySelectorAll('#jr-drawer .jr-mine figure').length;
        const cap = document.querySelector('#jr-drawer [data-a=capture]'); cap && cap.click(); await w8(1500);
        const d2 = document.getElementById('jr-drawer');
        return JSON.stringify({ a, b, c, over, cap: !!cap, page: PT.PAGES.active(), open: !!d2 && d2.dataset.pos, n: document.querySelectorAll('#jr-drawer .jr-mine figure').length, local: /เก็บไว้ในเครื่องนี้เท่านั้น/.test(d2 ? d2.textContent : '') }); })()`));
      const ex = (jn.view('test').shots[String(last.pos)] || {}).extra || [];
      check('journal v2: paste and drop an image into the drawer → saved as my pictures (text paste ignored)', pics.a === 1 && pics.b === 2 && pics.c === 2 && pics.over && pics.local, pics);
      check('journal v2: "จับภาพกราฟตอนนี้" captures with the chart in front, then returns to the drawer', pics.cap && globalThis.__capPage === 'chart' && pics.page === 'journal' && pics.open === String(last.pos) && pics.n === 3 && ex.length === 3, { ...pics, capPage: globalThis.__capPage, stored: ex.length });
      await shot('journal-drawer-pictures');
      const saved = jn.view('test').notes[String(last.pos)];
      jn.flush(); jn = JN.createJournalNotes({ dir: jnDir });          // "restart" the main process store
      const again = jn.view('test').notes[String(last.pos)];
      check('journal v2: annotation saved through IPC and persists after a restart', saved && again && again.setups.join() === 'OB' && again.emoBefore === 'fomo' && again.emoAfter === 'calm' && again.followed === false && again.mistakes.join() === 'early' && again.rating === 2 && /OB/.test(again.reason) && /CHoCH/.test(again.lesson), again);
      await js(`document.querySelector('#jr-drawer [data-a=close-drawer]').click(); PT.JOURNALPAGE.close(); true`); await w8(200); await js(`PT.JOURNALPAGE.open(); true`); await w8(900);
      const re = JSON.parse(await js(`(() => { document.querySelector('#journal-page tr[data-pos="${last.pos}"]').click(); return new Promise((r) => setTimeout(() => { const dr = document.getElementById('jr-drawer');
        r(JSON.stringify({ ob: dr.querySelector('[data-tag="OB"]').classList.contains('on'), star: dr.querySelectorAll('[data-f=rating] .on').length, pics: dr.querySelectorAll('.jr-mine img').length, mark: !!document.querySelector('#journal-page tr[data-pos="${last.pos}"] .jr-noted'), ins: document.querySelector('#jr-insights .jr-ins-cov').textContent })); }, 300)); })()`));
      check('journal v2: reopened drawer (after a store restart) shows the saved note and my 3 pictures; row marked; insights count it', re.ob && re.star === 2 && re.pics === 3 && re.mark && /บันทึกแล้ว 1 \//.test(re.ins), re);
      const del = JSON.parse(await js(`(async () => { document.querySelector('#jr-drawer .jr-mine [data-a=del-shot]').click(); await new Promise((r) => setTimeout(r, 300)); return JSON.stringify({ n: document.querySelectorAll('#jr-drawer .jr-mine figure').length }); })()`));
      check('journal v2: deleting one of my pictures removes it from the drawer and the disk', del.n === 2 && jn.view('test').shots[String(last.pos)].extra.length === 2, { ...del, stored: jn.view('test').shots[String(last.pos)].extra });
      await js(`document.querySelector('#jr-drawer [data-a=close-drawer]').click(); PT.JOURNALPAGE.tab('overview'); true`);
      ipcMain.removeHandler('journal-get'); ipcMain.handle('journal-get', () => ({ account: null, deals: [], snapshots: [], status: { state: 'ready' } }));
    }
    await js(`PT.JOURNALPAGE.close(); PT.drawings = PT.drawings.filter((d) => d.by !== 'journal'); PT.dirty = true; true`);
    // back to the 1H chart with recent bars (the journal checks left it on the timeframe / history of a sample trade)
    await js(`(() => { const b = document.querySelector('#tfs button[data-t="3"]'); if (PT.S.tf !== 3) b.click(); else PT.loadChart(); return true; })()`); await w8(150);
    send('chart', { type: 'chart', slot: 'main', data: { history: { candles: candles(1500, 3600, 11) } } }); await w8(1200);
    check('chart: back on 1H with recent bars after the journal checks', await js(`PT.S.tf === 3 && PT.S.candles.length > 1400 && Date.now() / 1000 - PT.S.candles.at(-1).time < 3 * 86400`), await js(`JSON.stringify({ tf: PT.S.tf, n: PT.S.candles.length })`));
    // EA auto-update controls in settings
    check('settings: EA auto-update toggle + buttons', await js(`!!document.getElementById('st-ea-auto') && !!document.getElementById('st-ea-update') && !!document.getElementById('st-ea-editor')`));
    const al = JSON.parse(await js(`(async () => { document.getElementById('open-settings').click(); await new Promise((r) => setTimeout(r, 300));
      const a = document.getElementById('st-mt5-autolaunch'), c = document.getElementById('st-mt5-closequit'); const r = { has: !!a && !!c, def: !!(a && a.checked && !c.checked), note: !!document.getElementById('st-mt5-closequit-note') };
      if (a) { a.checked = false; a.dispatchEvent(new Event('change', { bubbles: true })); } const save = document.getElementById('st-save'); if (save) save.click(); await new Promise((r) => setTimeout(r, 200));
      document.getElementById('modal-settings').classList.add('hidden'); return JSON.stringify(r); })()`));
    const sv = globalThis.__savedSettings && globalThis.__savedSettings.mt5;
    await js(`(async () => { document.getElementById('open-settings').click(); await new Promise((r) => setTimeout(r, 300)); document.getElementById('st-ea-update').click(); await new Promise((r) => setTimeout(r, 150)); document.getElementById('st-ea-editor').click(); await new Promise((r) => setTimeout(r, 150)); document.getElementById('modal-settings').classList.add('hidden'); return true; })()`);
    check('settings: "อัปเดต EA ตอนนี้" and "เปิด MetaEditor" buttons are wired', (globalThis.__eaCalls || []).includes('update') && (globalThis.__eaCalls || []).includes('editor'), globalThis.__eaCalls);
    check('settings: MT5 auto-launch toggles (auto-launch on, close-on-quit off by default + keep-running note) are saved', al.has && al.def && al.note && sv && sv.autoLaunch === false && sv.closeOnQuit === false, { ...al, saved: sv });
    // object tree: per-row delete keeps the list open; locked drawings explain instead of doing nothing; close button works
    {
      const ot = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const D = PT.drawings; D.length = 0;
        D.push({ id: 91, type: 'hline', pts: [{ time: 0, price: 100 }], color: '#2962ff' }, { id: 92, type: 'hline', pts: [{ time: 0, price: 200 }], color: '#ef5350' });
        PT.saveDrawings(); PT.S.locked = false; const p = document.getElementById('layers-pop'); p.classList.add('hidden');
        document.getElementById('t-layers').click(); await w(80);
        document.querySelector('#layers-pop [data-del="0"]').click(); await w(80);
        const afterDel = { n: D.length, open: !p.classList.contains('hidden') };
        document.getElementById('t-lock').click(); await w(50); document.getElementById('t-layers').click(); if (p.classList.contains('hidden')) document.getElementById('t-layers').click(); await w(80);
        document.querySelector('#layers-pop [data-del="0"]').click(); await w(80);
        const locked = { n: D.length, banner: !!p.querySelector('.lp-lock'), toast: /ล็อก/.test(document.getElementById('toasts').textContent) };
        p.querySelector('[data-unlock]').click(); await w(80);
        const unlocked = !PT.S.locked && !p.querySelector('.lp-lock');
        const x = p.querySelector(':scope > .pop-x'); if (x) x.click(); await w(50);
        const r = { afterDel, locked, unlocked, hasX: !!x, closed: p.classList.contains('hidden') }; D.length = 0; PT.saveDrawings(); return JSON.stringify(r); })()`));
      check('object tree: delete removes the row and keeps the list open', ot.afterDel.n === 1 && ot.afterDel.open, ot);
      check('object tree: locked → delete explains (banner + toast), unlock button works, close (x) closes', ot.locked.n === 1 && ot.locked.banner && ot.locked.toast && ot.unlocked && ot.hasX && ot.closed, ot);
    }
    // drawings ⇄ file (JSON) and → TradingView (Pine Script)
    {
    await js(`(() => { const D = PT.drawings; D.length = 0; const c = PT.S.candles, t = (k) => c[c.length - k].time;
      D.push({ id: 1, type: 'trend', pts: [{ time: t(40), price: c[c.length - 40].close }, { time: t(5), price: c[c.length - 5].close }], color: '#2962ff', label: 'แนวต้าน' });
      D.push({ id: 2, type: 'hline', pts: [{ time: 0, price: c[c.length - 1].close }], color: '#f5a623' });
      D.push({ id: 3, type: 'text', pts: [{ time: t(20), price: c[c.length - 20].high }], text: 'Entry ตรงนี้', size: 18 });
      D.push({ id: 4, type: 'fib', pts: [{ time: t(60), price: c[c.length - 60].low }, { time: t(30), price: c[c.length - 30].high }] });
      PT.saveDrawings(); document.getElementById('t-io').click(); return true; })()`);
    await new Promise((r) => setTimeout(r, 200));
    await shot('drawings-io-menu');
    const io1 = JSON.parse(await js(`JSON.stringify({ items: [...document.querySelectorAll('#t-io-g .fly [data-io]')].map((b) => b.dataset.io), icon: !!document.querySelector('#t-io svg path') })`));
    check('drawings io: drawing-toolbar menu has export / export-all / import / Pine (Lucide icon)', io1.icon && ['export', 'export-all', 'import', 'pine'].every((k) => io1.items.includes(k)), io1);
    await js(`document.querySelector('#t-io-g [data-io=export]').click(); true`);
    await new Promise((r) => setTimeout(r, 400));
    const sf = globalThis.__savedFile; let env = null; try { env = JSON.parse(sf.content); } catch (_) {}
    const tz = env ? env.tzOffset : null;
    check('drawings io: export writes a versioned envelope with UTC times', !!env && env.format === 'price-tracker-drawings' && env.version === 1 && sf.ext === 'json'
      && Object.values(env.symbols)[0].length === 4 && Object.values(env.symbols)[0][1].pts[0].time === 0
      && Object.values(env.symbols)[0][0].pts[0].time === (await js('PT.drawings[0].pts[0].time')) - tz, { name: sf && sf.defaultName, keys: env && Object.keys(env), tz });
    // import the same file back (merge → all duplicates skipped), then a changed copy, then undo
    globalThis.__openFile = { name: 'x.json', content: sf.content };
    await js(`document.getElementById('t-io').click(); document.querySelector('#t-io-g [data-io=import]').click(); true`); await new Promise((r) => setTimeout(r, 300));
    const menuClosed = await js(`!document.querySelector('#t-io-g .fly')`);
    await js(`document.querySelector('#io-import [data-m=merge]').click(); true`);
    const n1 = await js('PT.drawings.length');
    const env2 = JSON.parse(sf.content); const k2 = Object.keys(env2.symbols)[0]; env2.symbols[k2].push({ id: 99, type: 'rect', pts: [{ time: env2.symbols[k2][0].pts[0].time, price: 1 }, { time: env2.symbols[k2][0].pts[1].time, price: 2 }], color: '#26a69a' });
    globalThis.__openFile = { name: 'y.json', content: JSON.stringify(env2) };
    await js(`PT.DRAWINGS_IO.importDrawings(); true`); await new Promise((r) => setTimeout(r, 300));
    await js(`document.querySelector('#io-import [data-m=merge]').click(); true`);
    const n2 = await js('PT.drawings.length');
    await js(`PT.undo(); true`);
    const n3 = await js('PT.drawings.length');
    check('drawings io: import merges (duplicates skipped), adds new ones, undo removes them', menuClosed && n1 === 4 && n2 === 5 && n3 === 4, { menuClosed, n1, n2, n3 });
    // replace: round trip restores exactly the exported drawings (types, prices, chart-local times)
    const before = await js(`JSON.stringify(PT.drawings.map((d) => [d.type, d.pts.map((p) => [p.time, p.price])]))`);
    await js(`PT.drawings.splice(0, 2); PT.saveDrawings(); true`);
    globalThis.__openFile = { name: 'x.json', content: sf.content };
    await js(`PT.DRAWINGS_IO.importDrawings(); true`); await new Promise((r) => setTimeout(r, 300));
    await js(`document.querySelector('#io-import [data-m=replace]').click(); true`);
    const after = await js(`JSON.stringify(PT.drawings.map((d) => [d.type, d.pts.map((p) => [p.time, p.price])]))`);
    check('drawings io: export → replace-import round trip gives back the same drawings', after === before, { before: before.slice(0, 120), after: after.slice(0, 120) });
    // drag-drop a .json on the chart
    env2.symbols[k2].push({ id: 98, type: 'hline', pts: [{ time: 0, price: 3 }], color: '#ef5350' });
    const dropRes = JSON.parse(await js(`(async () => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(JSON.stringify(env2))}], 'drop.json', { type: 'application/json' }));
      const w = document.getElementById('chart-wrap'); w.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); const hl = w.classList.contains('io-drop');
      w.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 300));
      const dlg = !document.getElementById('io-import').classList.contains('hidden'); document.querySelector('#io-import [data-m=merge]').click();
      return JSON.stringify({ hl, dlg, n: PT.drawings.length }); })()`));
    check('drawings io: dropping a .json on the chart opens the import dialog and merges', dropRes.hl && dropRes.dlg && dropRes.n === 6, dropRes);
    await js(`PT.undo(); true`);
    globalThis.__openFile = { name: 'bad.json', content: '{"format":"nope"}' };
    await js(`PT.DRAWINGS_IO.importDrawings(); true`); await new Promise((r) => setTimeout(r, 300));
    check('drawings io: a wrong file is refused (no dialog, drawings unchanged)', (await js('PT.drawings.length')) === 4 && (await js(`document.getElementById('io-import').classList.contains('hidden')`)) === true);
    // Pine
    await js(`document.getElementById('t-io').click(); true`); await new Promise((r) => setTimeout(r, 150));
    await js(`document.querySelector('#t-io-g [data-io=pine]').click(); true`); await new Promise((r) => setTimeout(r, 300));
    const pine = JSON.parse(await js(`(() => { const m = document.getElementById('io-pine'), ta = document.getElementById('io-pine-code'); return JSON.stringify({ open: !m.classList.contains('hidden'), code: ta ? ta.value : '',
      steps: m.querySelectorAll('.io-steps li').length, en: /Pine Editor/.test(m.querySelector('.io-en') ? m.querySelector('.io-en').textContent : ''), save: !!document.getElementById('io-pine-save') }); })()`));
    await shot('pine-export');
    await js(`document.getElementById('io-pine-copy').click(); true`); await new Promise((r) => setTimeout(r, 300));
    const copied = require('electron').clipboard.readText();
    check('pine: modal shows a v6 script with lines/labels + Thai/English steps; Copy puts it on the clipboard', pine.open && pine.steps >= 6 && pine.en && pine.save && pine.code.startsWith('//@version=6') && /line\.new\(/.test(pine.code) && /"Entry ตรงนี้"/.test(pine.code) && copied === pine.code, { open: pine.open, steps: pine.steps, en: pine.en, head: pine.code.slice(0, 40), copied: copied.length });
    globalThis.__savedFile = null;
    await js(`document.getElementById('io-pine-save').click(); true`); await new Promise((r) => setTimeout(r, 300));
    const ps = globalThis.__savedFile;
    check('pine: Save writes a .pine file through the save dialog', !!ps && ps.ext === 'pine' && /\.pine$/.test(ps.defaultName) && ps.content === pine.code, ps && { name: ps.defaultName, ext: ps.ext });
    await js(`document.getElementById('io-pine').classList.add('hidden'); PT.drawings.length = 0; PT.saveDrawings(); true`);
    }
    // indicator library on the chart: picker, settings, panes, legend, one list for all symbols, migration
    await require('./indicators-scenario')({ A, ipcMain, check, sleep });
    // reference prices while MT5 is closed (opt-in): crypto from Binance, badged; money/alerts keep MT5
    await require('./ref-scenario')({ A, check, reqs });
    // ราคา tab polish: duplicate rows, no-data states, bid flash fade, alerts form/list, empty orders history
    await require('./side-panel-scenario')({ A, ipcMain, check, sleep });
    // title bar: every button is clickable under the .drag overlay; wallet / grid open ผลการเทรด / แดชบอร์ด; the wallet shows a ผลการเทรด label
    await require('./titlebar-scenario')({ A, check, sleep, shotPath: path.join(OUT, 'titlebar.png') });
    // several symbols: broker symbol picker, prices of oil / silver / dollar index in the list, each as its own dashboard chart; old saved data
    await require('./multi-symbol-scenario')({ ROOT, A, BrowserWindow, ipcMain, check, sleep, reqs, walk });
    // merge of v3-fixes + multi-symbol + trading: title-bar buttons clickable, drawings on a "เปิดกราฟแยก" widget, hide/show (tests/ui/merge-scenario.js)
    await require('./merge-scenario')({ A, check, sleep, reqs, walk });
    // "ผลการเทรด" layout at 900 / 1024 / 1280 / 1440 px: no overflow, calendar text fits, daily chart bars (tests/ui/journal-layout-scenario.js)
    await require('./journal-layout-scenario').desktop({ A, ipcMain, check, sleep });
    // removing dashboard widgets with real clicks (✕ in edit mode / on hover, ⚙ → ลบ); reloads the window, so it runs last (tests/ui/dashboard-delete-scenario.js)
    await require('./dashboard-delete-scenario').desktop({ A, check, sleep });
    check('desktop: no console errors', A.errs.length === 0, A.errs.slice(0, 3));
    A.w.destroy();
    await require('./layout-scenario').mobile({ open, ROOT, fs, path, check, sleep });
    await require('./journal-layout-scenario').phone({ open, ROOT, check, sleep });

    // ------------------------------------------------------------------ mobile (www build, no Electron preload)
    const www = path.join(ROOT, 'www', 'index.html');
    if (fs.existsSync(www)) {
      const M = await open(www, { width: 390, height: 844, preload: false });
      await sleep(1500);
      const mb = JSON.parse(await M.js(`JSON.stringify({ mobile: document.body.classList.contains('mobile'), nav: !!document.querySelector('#mnav2'), platform: vcg.platform })`));
      check('mobile: boots in mobile layout', mb.mobile && mb.nav, mb);
      await M.js(`PT.SETUP.open('mt5', 1)`); await sleep(300); await M.shot('setup-mobile'); await M.js(`PT.SETUP.close()`);
      await M.js(`PT.DASH.open(); true`); await sleep(600);
      const dm = JSON.parse(await M.js(`JSON.stringify({ shown: !document.getElementById('dashboard').classList.contains('hidden'), w: document.querySelector('#dashboard .wd') ? Math.round(document.querySelector('#dashboard .wd').getBoundingClientRect().width) : 0, n: document.querySelectorAll('#dashboard .wd').length })`));
      await M.shot('dashboard-mobile');
      check('mobile: dashboard in one column', dm.shown && dm.n > 0 && dm.w > 340, dm);
      const mdl = JSON.parse(await M.js(`JSON.stringify({ svg: !!document.querySelector('#dashboard .wd-cv svg.wdd-svg'), layers: PT.WDRAW.length })`));
      const mErr = M.errs.filter((e) => !/net::|Failed to fetch|WebSocket|offline/i.test(e));
      check('mobile: dashboard chart widgets mount the drawings layer, no console errors', mdl.svg && mdl.layers > 0 && mErr.length === 0, { ...mdl, errs: mErr.slice(0, 3) });
      await M.js(`PT.DASH.close(); true`);
      await M.shot('mobile');
      const real = M.errs.filter((e) => !/net::|Failed to fetch|WebSocket|offline/i.test(e));
      check('mobile: no console errors', real.length === 0, real.slice(0, 3));
      const card = JSON.parse(await M.js(`JSON.stringify({ source: PT.S.source, shown: !document.getElementById('connect').classList.contains('hidden') })`));
      check('mobile (browser): starts on Demo data, no connect screen', card.source === 'demo' && !card.shown, card);
      // removing dashboard widgets on the phone layout with real clicks (✕ in edit mode, ⚙ → ลบ), persistence after a reload (tests/ui/dashboard-delete-scenario.js)
      await require('./dashboard-delete-scenario').phone({ M, check, sleep });
      M.w.destroy();

      // Android app path (Capacitor mock): not logged in → login window opens by itself, connect screen guides the user
      const N = await open(www, { width: 390, height: 844, preload: false, mock: true });
      await sleep(4500);
      const n1 = JSON.parse(await N.js(`JSON.stringify({ shows: __mock.shows, connect: !document.getElementById('connect').classList.contains('hidden'), text: document.getElementById('connect').textContent, overflow: document.documentElement.scrollWidth - innerWidth })`));
      check('android: login window opened automatically on first run', n1.shows >= 1, n1.shows);
      check('android: connect screen visible with login step', n1.connect && /เข้าสู่ระบบ VCG/.test(n1.text), n1.connect);
      check('android: page has no horizontal overflow', n1.overflow <= 1, n1.overflow);
      await N.js(`__mock.visible = false; document.querySelector('[data-cn=login]').click(); 1`); await sleep(400);
      check('android: login button opens the login window', await N.js(`__mock.shows`) >= 2);
      await N.shot('android-connect');
      // phone shell: pages are full width, sheets open and close, back button unwinds
      const shell = JSON.parse(await N.js(`(async () => { const W = (ms) => new Promise((r) => setTimeout(r, ms)); const r = {};
        document.getElementById('connect').classList.add('hidden');
        for (const p of ['market', 'analysis', 'practice', 'more']) { document.querySelector('[data-nav=' + p + ']').click(); await W(80); r[p] = Math.round(document.getElementById('side').getBoundingClientRect().width); }
        document.querySelector('[data-do=learn]').click(); await W(120); const lc = document.getElementById('learn-center');
        r.learnVisible = !lc.classList.contains('hidden') && Math.round(lc.getBoundingClientRect().width) >= 380 && !lc.classList.contains('m-reading');
        lc.querySelector('.lc-nav .lc-les').click(); await W(80); r.reader = lc.classList.contains('m-reading') && !!lc.querySelector('.lc-doc.lesson h1');
        r.backToList = PT.__mobileBack() && !lc.classList.contains('m-reading') && !lc.classList.contains('hidden');
        r.backClose = PT.__mobileBack() && lc.classList.contains('hidden');
        document.querySelector('[data-nav=learn]').click(); await W(80); r.navLearn = !lc.classList.contains('hidden') && document.querySelector('[data-nav=learn]').classList.contains('on');
        document.querySelector('[data-nav=chart]').click(); await W(80); r.chartHidden = document.body.classList.contains('hide-side');
        document.getElementById('m-draw').click(); await W(80); r.toolsSheet = PT.MSHEET.isOpen() && document.querySelectorAll('#msheet [data-t]').length >= 15;
        document.querySelector('#msheet [data-t=trend]').click(); await W(80); r.pill = !document.getElementById('m-pill').classList.contains('hidden') && PT.S.tool === 'trend';
        r.back1 = PT.__mobileBack() && PT.S.tool === 'cursor';
        document.querySelector('[data-m=ind]').dispatchEvent(new MouseEvent('click', { bubbles: true })); await W(80); r.indSheet = PT.MSHEET.isOpen() && !!document.querySelector('#msheet #ind-menu');
        r.back2 = PT.__mobileBack() && !PT.MSHEET.isOpen() && !!document.querySelector('.dropdown #ind-menu');
        return JSON.stringify(r); })()`));
      check('android shell: pages fill the screen', ['market', 'analysis', 'practice', 'more'].every((k) => shell[k] >= 380), shell);
      check('android shell: learning center list → reader → back, from More and the bottom nav; back to chart', shell.learnVisible && shell.reader && shell.backToList && shell.backClose && shell.navLearn && shell.chartHidden, shell);
      await N.js(`PT.LEARN.open(); true`); await sleep(250); await N.shot('learn-mobile-list');
      await N.js(`PT.JOURNALPAGE.sample(true).then(() => PT.JOURNALPAGE.open()); true`); await sleep(900); await N.shot('journal-mobile');
      check('journal (phone): full-screen page with KPI cards', await N.js(`!document.getElementById('journal-page').classList.contains('hidden') && document.querySelectorAll('#journal-page .jr-kpi').length === 8 && document.getElementById('journal-page').scrollWidth <= 392`));
      const md = JSON.parse(await N.js(`(() => { document.querySelector('#journal-page tr[data-pos]').click(); return new Promise((r) => setTimeout(() => { const dr = document.getElementById('jr-drawer');
        const out = { open: !!dr, w: dr ? Math.round(dr.getBoundingClientRect().width) : 0, sw: dr ? dr.scrollWidth : 0 }; if (dr) dr.querySelector('[data-tag="OB"]').click(); r(JSON.stringify(out)); }, 300)); })()`));
      await sleep(150); await N.shot('journal-drawer-mobile');
      check('journal (phone): trade detail drawer fills the screen', md.open && md.w >= 380 && md.sw <= 400, md);
      await N.js(`document.querySelector('#jr-drawer [data-a=close-drawer]').click(); PT.JOURNALPAGE.close(); true`);
      await N.js(`PT.LEARN.open(PT.LEARN.lessons().find((l) => /^Hammer/.test(l.title)).id); true`); await sleep(300); await N.shot('learn-mobile-reader'); await N.js(`PT.LEARN.close(); true`);
      check('android shell: drawing sheet + tool pill + back', shell.toolsSheet && shell.pill && shell.back1, shell);
      check('android shell: indicator sheet borrows and returns the menu', shell.indSheet && shell.back2, shell);
      await N.js(`document.getElementById('connect').classList.remove('hidden'); PT.renderConnect(); 1`);
      await N.js(`document.querySelector('[data-cn=demo]').click(); 1`); await sleep(800);
      check('android: demo button hides connect screen', await N.js(`PT.S.source === 'demo' && document.getElementById('connect').classList.contains('hidden')`));
      // phone: text editor is a bottom sheet with the style bar; long-press menu exists
      const mt = JSON.parse(await N.js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
        PT.TXT.edit({ kind: 'text', pt: { time: 1, price: 1 }, x: 120, y: 300 }); await w(150);
        const b = document.querySelector('.txe'); const r = { sheet: !!b && b.classList.contains('txe-sheet'), style: !!b && b.querySelectorAll('.txs [data-sz]').length === 4,
          bottom: !!b && Math.abs(b.getBoundingClientRect().bottom - innerHeight) < 2, focus: document.activeElement && document.activeElement.tagName === 'TEXTAREA' };
        if (b) { const ta = b.querySelector('textarea'); ta.value = 'โซน Demand H1\\nรอแท่งยืนยัน'; ta.dispatchEvent(new Event('input')); }
        return JSON.stringify(r); })()`));
      await sleep(200); await N.shot('text-mobile-editor');
      await N.js(`PT.TXT.close(); 1`);
      check('mobile: text editor opens as a bottom sheet with style options', mt.sheet && mt.style && mt.bottom, mt);
      const mm = JSON.parse(await N.js(`(async () => { document.querySelector('#mnav2 [data-nav=more]').click(); await new Promise((r) => setTimeout(r, 250));
        const t = document.getElementById('tab-more'); return JSON.stringify({ emoji: /\\p{Extended_Pictographic}/u.test(t.textContent), svg: t.querySelectorAll('svg.ico').length }); })()`));
      check('icons: mobile More page uses Lucide icons, no emoji', !mm.emoji && mm.svg >= 6, mm);
      await N.shot('icons-mobile-more'); await N.js(`PT.THEME.set('light'); 1`); await sleep(250); await N.shot('icons-mobile-more-light'); await N.js(`PT.THEME.set('dark'); 1`);
      // light theme on the phone: market page + chart
      const ml = JSON.parse(await N.js(`(async () => { PT.THEME.set('light'); await new Promise((r) => setTimeout(r, 200)); return JSON.stringify({ bg: getComputedStyle(document.body).backgroundColor, nav: getComputedStyle(document.getElementById('mnav2')).backgroundColor, chart: PT.chart.options().layout.background.color }); })()`));
      check('mobile: light theme (page, bottom nav, chart)', ml.bg === 'rgb(255, 255, 255)' && ml.nav !== 'rgb(18, 21, 29)' && ml.chart === '#ffffff', ml);
      await sleep(300); await N.shot('theme-light-mobile');
      await N.js(`document.querySelector('#mnav2 [data-nav=market]').click(); 1`); await sleep(400); await N.shot('theme-light-mobile-market');
      await N.js(`PT.THEME.set('dark'); 1`);
      N.w.destroy();
    } else console.log('skip mobile: run `npm run build:www` first');
  } catch (e) { check('suite crashed', false, String(e && e.message || e) + ' | renderer: ' + (globalThis.__lastErrs || []).slice(-3).join(' || ')); }

  fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 2));
  console.log(`\n${results.length - failed}/${results.length} passed`);
  app.exit(failed ? 1 : 0);
});
