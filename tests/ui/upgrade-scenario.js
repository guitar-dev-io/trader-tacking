// UI scenario: upgrade from v2.16.3 (price-tracker-app). The window starts with the localStorage a v2.16.3 install left behind
// (tests/fixtures/v2.16.3/localStorage.json) and must show the user's indicators, drawings, alerts and scripts with no console
// error, switch the saved source 'vcg' → MT5 and show the one-time notice once. Second part: restoring a schema:3 backup file
// written by v2.16.3 (Settings → กู้คืนจากไฟล์). Report: .agents/tasks/price-tracker-app-migration-report.md section 5.2 (1, 4).
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
module.exports = async function upgradeScenario({ ROOT, BrowserWindow, check, sleep }) {
  const FX = path.join(ROOT, 'tests', 'fixtures', 'v2.16.3'), fx = (f) => JSON.parse(fs.readFileSync(path.join(FX, f), 'utf8'));
  const LS = fx('localStorage.json'), BACKUP = fx('backup-schema3.json');
  const T0 = 1750000000, N = 400;
  const candles = Array.from({ length: N }, (_, i) => { const p = 3400 + Math.sin(i / 30) * 40 + i * 0.1, e = (v) => ({ scale: 2, value: Math.round(v * 100) });
    return { timeSeconds: String(T0 + i * 3600), open: e(p), high: e(p + 3), low: e(p - 3), close: e(p + 1) }; });
  // a window whose localStorage holds `seed` before the app's first line runs (same file:// origin, own in-memory session)
  async function boot(seed) {
    const w = new BrowserWindow({ width: 1400, height: 900, show: true, webPreferences: { partition: 'upgrade-' + Date.now() + Math.random(), preload: path.join(ROOT, 'gen', 'main', 'preload.js'), contextIsolation: true } });
    const errs = []; w.webContents.on('console-message', (e) => { if (e.level === 'error') errs.push(e.message); });
    w.webContents.on('preload-error', (_e, p, err) => errs.push('preload ' + err));
    const blank = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pt-upg-')), 'blank.html'); fs.writeFileSync(blank, '<!doctype html><title>seed</title>');
    await w.loadFile(blank);
    await w.webContents.executeJavaScript(`(() => { localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(seed)})) localStorage.setItem(k, v); return localStorage.length; })()`);
    await w.loadFile(path.join(ROOT, 'dist-renderer', 'index.html'));
    const js = (code) => w.webContents.executeJavaScript(code), send = (ch, d) => w.webContents.send(ch, d);
    send('status', { connected: true, loggedIn: true, stage: 'connected', symbols: ['XAUUSD'], traySymbol: 'XAUUSD', source: 'mt5', mt5: { connected: true, listening: true, port: 7788, broker: 'Test', symbols: ['XAUUSD'] } });
    await sleep(300);
    send('chart', { type: 'chart', slot: 'main', data: { history: { candles } } });
    await sleep(700);
    return { w, js, send, errs };
  }
  // ------------------------------------------------------------ (1) the v2.16.3 localStorage
  const U = await boot(LS);
  const st = JSON.parse(await U.js(`JSON.stringify({ source: PT.S.source, lsSource: localStorage.getItem('source'), inds: PT.S.inds.map((i) => i.type + ':' + i.id),
    scripts: PT.S.scripts.map((s) => s.name), alerts: PT.S.alerts.length, an: { swing: PT.S.an.swing, autofib: PT.S.an.autofib, td: PT.S.an.td }, prefs: PT.S.prefs && PT.S.prefs.rr2,
    drawings: PT.drawings.map((d) => ({ type: d.type, n: (d.pts || []).length, price: d.pts && d.pts[0] && d.pts[0].price })), symbol: PT.S.symbol })`));
  check('upgrade v2.16.3: the 11 table indicators + the script indicator are loaded with their saved params', st.inds.length === 12 && st.inds.slice(0, 11).map((x) => x.split(':')[0]).join() === 'sma,ema,wma,bb,donchian,keltner,rsi,macd,stoch,atr,cci' && st.inds[11].startsWith('custom'), st.inds);
  check('upgrade v2.16.3: scripts, alerts, analysis + prefs settings survive', st.scripts.length === 1 && st.alerts === 2 && st.an.swing === true && st.an.autofib === true && st.an.td === false && st.prefs === 2 && st.symbol === 'XAUUSD', st);
  check('upgrade v2.16.3: drawings in the old shapes ({type,p1,p2}, hline.price) are normalized to pts', st.drawings.length === 4 && st.drawings.every((d) => d.n >= 1) && st.drawings.map((d) => d.type).join() === 'trend,hline,fib,rect' && st.drawings[1].price === 3450, st.drawings);
  const ch = JSON.parse(await U.js(`(async () => { await new Promise((r) => setTimeout(r, 200)); PT.redraw(); PT.dirty = true; await new Promise((r) => setTimeout(r, 200));
    const panes = PT.chart.panes().map((p) => p.getSeries().map((s) => s.data().length));
    return JSON.stringify({ panes: panes.length, counts: panes.map((p) => p.length), empty: panes.flat().filter((n) => n === 0).length, legend: document.getElementById('legend').textContent.length }); })()`));
  check('upgrade v2.16.3: every indicator draws (6 panes, 22 series, none empty) and the legend renders', ch.panes === 6 && ch.counts.reduce((a, b) => a + b, 0) === 22 && ch.empty === 0 && ch.legend > 20, ch);
  await sleep(1200);
  const n1 = JSON.parse(await U.js(`JSON.stringify({ modal: !!document.getElementById('vcg-notice'), title: (document.querySelector('#vcg-notice .modal-h') || {}).textContent })`));
  check('upgrade v2.16.3: saved source vcg → MT5 and the one-time notice is shown', st.source === 'mt5' && st.lsSource === '"mt5"' && n1.modal && /MT5/.test(n1.title), { source: st.source, ls: st.lsSource, ...n1 });
  await U.js(`document.querySelector('#vcg-notice [data-act=ok]').click(); 1`); await sleep(200);
  check('upgrade v2.16.3: acknowledging the notice stores vcgNoticeShown', await U.js(`!document.getElementById('vcg-notice') && localStorage.getItem('vcgNoticeShown') === '1'`));
  U.w.webContents.reload(); await sleep(2800);
  const n2 = JSON.parse(await U.js(`JSON.stringify({ modal: !!document.getElementById('vcg-notice'), source: PT.S.source, inds: PT.S.inds.length, drawings: PT.drawings.length })`));
  check('upgrade v2.16.3: second start: no notice again, data still there', !n2.modal && n2.source === 'mt5' && n2.inds === 12 && n2.drawings === 4, n2);
  check('upgrade v2.16.3: no console error while loading the v2.16.3 data (two starts)', U.errs.length === 0, U.errs.slice(0, 3));
  U.w.destroy();
  // ------------------------------------------------------------ (4) restore a schema:3 backup written by v2.16.3
  const R = await boot({ junk: '"stays?"', setupDone: '1', symbol: '"EURUSD"' });
  await R.js(`PT.openSettings(); 1`); await sleep(400);
  const has = await R.js(`!!document.getElementById('st-file') && !!document.getElementById('st-restore')`);
  check('restore: settings has the restore-from-file input', has);
  globalThis.__savedSettings = null;
  await R.js(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(JSON.stringify(BACKUP))}], 'price-tracker-backup-2025-06-01.json', { type: 'application/json' }));
    const f = document.getElementById('st-file'); f.files = dt.files; f.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`);
  await sleep(3500);   // restore() writes localStorage, sends main settings, reloads the page
  const rs = JSON.parse(await R.js(`JSON.stringify({ ls: Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])), inds: PT.S.inds.length, drawings: PT.drawings.length, scripts: PT.S.scripts.length, source: PT.S.source })`));
  // the app may add default fields to an object it loads (e.g. mtf); what the user saved must still be there unchanged
  const covers = (a, e) => (e && typeof e === 'object' && !Array.isArray(e) ? a && typeof a === 'object' && Object.keys(e).every((k) => covers(a[k], e[k])) : JSON.stringify(a) === JSON.stringify(e));
  const lost = Object.keys(BACKUP.local).filter((k) => k !== 'source' && !(k in rs.ls && covers(JSON.parse(rs.ls[k]), JSON.parse(BACKUP.local[k]))));
  const same = lost.length === 0;
  check('restore v2.16.3 backup: every saved key is back with the saved values (source is switched to MT5 on start), keys not in the backup are gone', same && !('junk' in rs.ls) && rs.ls.source === '"mt5"', { lost, junk: 'junk' in rs.ls });
  check('restore v2.16.3 backup: indicators, drawings, scripts load after the restart; main settings were sent to the app', rs.inds === 12 && rs.drawings === 4 && rs.scripts === 1 && rs.source === 'mt5' && JSON.stringify(globalThis.__savedSettings) === JSON.stringify(BACKUP.main), { inds: rs.inds, drawings: rs.drawings, scripts: rs.scripts, saved: !!globalThis.__savedSettings });
  check('restore v2.16.3 backup: no console error', R.errs.length === 0, R.errs.slice(0, 3));
  R.w.destroy();
};
