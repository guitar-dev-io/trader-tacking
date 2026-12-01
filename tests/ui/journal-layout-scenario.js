// UI scenario: "ผลการเทรด" layout at window widths 900 / 1024 / 1280 / 1440 and on the phone, with real-looking MT5 history
// (57 trades of XAUUSDbrex., Sep–Dec 2026, a +$944.87 day, losing days, a month of −$1,234.56): nothing may overflow, overlap
// or be clipped — page cards and tables, calendar cell text, monthly + symbol tables — and the daily P/L chart draws one bar
// per trading day. Screenshots go to $JL_SHOTS (default tests/ui/out): journal-<width>.png, journal-phone.png.
// Called from tests/ui/run.js with the main window (A); run on its own with `JOURNAL_ONLY=1`.
const fs = require('fs'), path = require('path');
const SHOTS = process.env.JL_SHOTS || path.join(__dirname, 'out');
const WIDTHS = [900, 1024, 1280, 1440];
const HEIGHT = 800;   // the window is clamped to the screen height, so each width gets three screenshots: top, calendar + daily chart + monthly, tables
// day (UTC), net P/L of the day, number of trades that day — 57 trades in all
const DAYS = [
  ['2026-09-08', 120.5, 2], ['2026-09-15', -60.25, 2], ['2026-09-22', 310, 3],
  ['2026-10-05', 510.2, 3], ['2026-10-12', -95.4, 2], ['2026-10-20', 1075.75, 4],
  ['2026-11-03', -800, 4], ['2026-11-17', -434.56, 3],                                  // November: −$1,234.56
  ['2026-12-01', 88.1, 2], ['2026-12-02', -45.3, 2], ['2026-12-03', 130.25, 2], ['2026-12-04', -77.7, 2], ['2026-12-08', 56.4, 2],
  ['2026-12-09', -210.8, 2], ['2026-12-10', 340.1, 2], ['2026-12-11', -19.99, 2], ['2026-12-15', 205.5, 2], ['2026-12-16', -90.1, 2],
  ['2026-12-22', 65.4, 2], ['2026-12-23', 171.15, 2], ['2026-12-24', -288.65, 2], ['2026-12-26', -30.96, 2], ['2026-12-29', 944.87, 3], ['2026-12-30', -15.2, 3],
];
function fixture() {
  const deals = [{ ticket: 1, pos: 0, s: '', side: 'balance', entry: 'in', vol: 0, price: 0, profit: 5000, commission: 0, swap: 0, time: Date.UTC(2026, 8, 1) / 1000 }];
  let tk = 10, pos = 100;
  for (const [day, net, n] of DAYS) {
    const [y, m, d] = day.split('-').map(Number), part = Math.round((net / n) * 100) / 100; let left = Math.round(net * 100);
    for (let i = 0; i < n; i++) {
      const pl = i === n - 1 ? left / 100 : part; left -= Math.round(part * 100);
      const open = Date.UTC(y, m - 1, d, 8 + i * 2) / 1000, buy = i % 2 === 0, p = pos++, px = 4180 + i;
      deals.push({ ticket: tk++, pos: p, s: 'XAUUSDbrex.', side: buy ? 'buy' : 'sell', entry: 'in', vol: 0.1, price: px, profit: 0, commission: 0, swap: 0, time: open });
      deals.push({ ticket: tk++, pos: p, s: 'XAUUSDbrex.', side: buy ? 'sell' : 'buy', entry: 'out', vol: 0.1, price: px + (buy ? 1 : -1), profit: pl, commission: 0, swap: 0, time: open + 1800 });
    }
  }
  const last = DAYS[DAYS.length - 1][0].split('-').map(Number), now = Date.UTC(last[0], last[1] - 1, last[2], 20) / 1000;
  return { account: { key: 'real', broker: 'Brex Markets', server: 'Brex-Live', currency: 'USD', demo: false }, deals,
    snapshots: [{ time: now, balance: 9300.12, equity: 9312.4 }], syncedAt: now, from: Date.UTC(2026, 8, 1) / 1000, status: { state: 'ready' } };
}
// runs in the page: every overflow / overlap measure of the open journal page (after `settle`)
const MEASURE = `(() => {
  const page = document.getElementById('journal-page'), bad = [], R = (e) => e.getBoundingClientRect(), nm = (e) => (e.id ? '#' + e.id : '') + '.' + String(e.className && e.className.baseVal != null ? e.className.baseVal : e.className).trim().split(/\\s+/).join('.');
  const inside = (c, p, tol = 0.5) => c.left >= p.left - tol && c.right <= p.right + tol;
  // page and cards: no horizontal overflow of their own box
  const fit = (e, what) => { if (e.scrollWidth > e.clientWidth + 0.5) bad.push({ what, el: nm(e), scrollWidth: e.scrollWidth, clientWidth: e.clientWidth }); };
  fit(page, 'page'); fit(page.querySelector('.jr-in'), 'page');
  for (const c of page.querySelectorAll('.jr-card, .jr-kpi')) fit(c, 'card');
  // tables: the table itself fits the box it sits in (the long trades list scrolls inside its own wrapper by design)
  for (const t of page.querySelectorAll('table')) {
    const wrap = t.closest('.jr-card'), scroller = t.closest('.jr-tw') || (innerWidth < 600 && t.closest('.jr-mt-wrap'));   // the trades list (and, on a phone, the monthly table) scroll inside their own wrapper by design
    if (!scroller) { fit(t, 'table'); if (!inside(R(t), R(wrap))) bad.push({ what: 'table outside card', el: nm(t), t: R(t).right, card: R(wrap).right }); }
    for (const x of t.querySelectorAll('th, td')) { if (!scroller && !inside(R(x), R(wrap))) { bad.push({ what: 'cell outside card', el: nm(t), text: x.textContent.trim(), right: Math.round(R(x).right), card: Math.round(R(wrap).right) }); break; } }
  }
  for (const w of page.querySelectorAll('.jr-mt-wrap')) { if (innerWidth >= 600) fit(w, 'monthly wrapper'); }
  // calendar: every cell's text sits inside its own cell, the cells stay on the 7-column grid
  const cal = page.querySelector('.jr-cal'), cells = cal ? [...cal.querySelectorAll('.jr-cd[data-day]')] : [], cellBad = [];
  const rows = new Set();
  for (const c of cells) {
    const cr = R(c); rows.add(Math.round(cr.top));
    fit(c, 'calendar cell');
    for (const x of c.querySelectorAll('i, b, small')) { const xr = R(x); if (xr.width && (!inside(xr, cr) || xr.top < cr.top - 0.5 || xr.bottom > cr.bottom + 0.5 || x.scrollWidth > x.clientWidth + 0.5)) cellBad.push({ day: c.dataset.day, el: x.tagName, text: x.textContent, x: [Math.round(xr.left), Math.round(xr.right)], cell: [Math.round(cr.left), Math.round(cr.right)] }); }
  }
  // cells of one week share a row; no two cells overlap
  let overlap = 0; for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < Math.min(cells.length, i + 8); j++) { const a = R(cells[i]), b = R(cells[j]); if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap++; }
  const lead = cal ? cal.querySelectorAll('.jr-cd.blank').length : 0, n = cells.length;
  const expectRows = cal ? Math.ceil((lead + n) / 7) : 0;
  const cardR = cal ? R(cal) : null, gridR = cal ? R(cal.querySelector('.jr-cgrid')) : null;
  // card order / position: the page is scrolled to its top and starts below the tab bar
  const pr = R(page), tabs = document.getElementById('pagebar');
  const first = page.querySelector('.jr-head'), fr = first ? R(first) : null;
  return JSON.stringify({ vw: innerWidth, bad, cellBad, overlap, rows: rows.size, expectRows, cells: n,
    calOk: !!cal && inside(gridR, cardR), one: !document.getElementById('pages') || document.getElementById('pages').scrollHeight <= document.getElementById('pages').clientHeight + 1 && page.scrollHeight > page.clientHeight, pageTop: Math.round(pr.top), headTop: fr && Math.round(fr.top), scrollTop: page.scrollTop,
    tabsBottom: tabs ? Math.round(R(tabs).bottom) : null, pageScrollW: page.scrollWidth, pageClientW: page.clientWidth,
    docScrollW: document.documentElement.scrollWidth, monthly: [...page.querySelectorAll('.jr-mt tbody tr')].map((tr) => ({ y: tr.querySelector('th').textContent, cells: tr.querySelectorAll('td').length, last: Math.round(R(tr.lastElementChild).right) })),
    monthlyCard: page.querySelector('.jr-monthly') ? Math.round(R(page.querySelector('.jr-monthly')).right) - 17 : null });
})()`;
// pixel check of the daily P/L chart (up bars teal #26a69a, down bars red #ef5350): the number of separate up / down bars drawn (runs of green / red columns)
function countBars(img, rect, scale) {
  const { width, height } = img.getSize(), buf = img.toBitmap(), x0 = Math.round(rect.x * scale), y0 = Math.round(rect.y * scale), w = Math.round(rect.width * scale), h = Math.round(rect.height * scale);
  let runs = 0, inRun = false, cols = 0, first = -1, last = -1;
  for (let x = x0; x < Math.min(width, x0 + w - 70 * scale); x++) {
    let hit = false;
    for (let y = y0; y < Math.min(height, y0 + h - 30 * scale) && !hit; y++) { const i = (y * width + x) * 4, b = buf[i], g = buf[i + 1], r = buf[i + 2]; hit = (g > r + 40 && g > b - 10) || (r > g + 40 && r > b + 40); }
    if (hit) { cols++; if (!inRun) runs++; if (first < 0) first = x - x0; last = x - x0; }
    inRun = hit;
  }
  const plot = w - 70 * scale; return { runs, cols, from: first < 0 ? null : +(first / plot).toFixed(2), to: last < 0 ? null : +(last / plot).toFixed(2) };
}
async function desktop({ A, ipcMain, check, sleep }) {
  const { w, js } = A, size0 = w.getContentSize();
  fs.mkdirSync(SHOTS, { recursive: true });
  const trading = DAYS.length, trades = DAYS.reduce((s, d) => s + d[2], 0);
  try {
    ipcMain.removeHandler('journal-get'); ipcMain.handle('journal-get', () => fixture());
    w.focus();
    await js(`PT.store.set('jr.sample', false); PT.store.set('jr.range', 'all'); PT.JOURNALPAGE.sample(false).then(() => PT.JOURNALPAGE.open()); true`); await sleep(900);
    await js(`PT.JOURNALPAGE.setRange('all'); true`); await sleep(300);
    const base = JSON.parse(await js(`JSON.stringify({ page: PT.PAGES.active(), trades: PT.JOURNALPAGE.data().st.trades, days: PT.JOURNALPAGE.data().st.byDay.length, byDayNet: PT.JOURNALPAGE.data().st.byDay.map((g) => g.net) })`));
    check('journal layout: fixture loads (57 trades of XAUUSDbrex., one trading day each in the daily stats)', base.page === 'journal' && base.trades === trades && trades === 57 && base.days === trading, base);
    for (const W of WIDTHS) {
      w.setContentSize(W, HEIGHT); await sleep(500);
      await js(`document.getElementById('journal-page').scrollTop = 0; document.getElementById('pages').scrollTop = 0; true`); await sleep(500);
      const m = JSON.parse(await js(MEASURE));
      if (process.env.JL_DEBUG) console.log('GEOM', W, await js(`JSON.stringify(['#journal-page', '#journal-page .jr-in', '#pages', '#main', '#app'].map((q) => { const e = document.querySelector(q); if (!e) return q; const r = e.getBoundingClientRect(); return [q, Math.round(r.left), Math.round(r.right), e.clientWidth, e.scrollWidth, innerHeight]; }))`));
      const snap = async (name, q) => { await js(`(() => { const e = ${q ? `document.querySelector('#journal-page ${q}')` : 'null'}; document.getElementById('journal-page').scrollTop = 0; document.getElementById('pages').scrollTop = 0; if (e) e.scrollIntoView({ block: 'start' }); })()`); await sleep(350); fs.writeFileSync(path.join(SHOTS, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
      await snap(`journal-${W}`); await snap(`journal-${W}-calendar`, '.jr-row2'); await snap(`journal-${W}-tables`, '.jr-row2b'); await snap(`journal-${W}-symbols`, '.jr-row3'); await js(`document.getElementById('journal-page').scrollTop = 0; document.getElementById('pages').scrollTop = 0; true`);
      check(`journal layout @${W}: no card, table or page overflows horizontally`, m.vw === W && !m.bad.length && m.pageScrollW <= m.pageClientW && m.docScrollW <= m.vw, { vw: m.vw, bad: m.bad.slice(0, 6), page: [m.pageScrollW, m.pageClientW], doc: m.docScrollW });
      check(`journal layout @${W}: calendar cell text fits its cell, cells stay in ${m.expectRows} week rows, none overlap`, m.cells === 31 && !m.cellBad.length && m.overlap === 0 && m.rows === m.expectRows && m.calOk, { cellBad: m.cellBad.slice(0, 6), overlap: m.overlap, rows: m.rows, expect: m.expectRows, calOk: m.calOk });
      check(`journal layout @${W}: monthly table shows every month and the total inside its card (nothing clipped)`, m.monthly.length >= 1 && m.monthly.every((r) => r.cells === 13 && r.last <= m.monthlyCard + 1), { monthly: m.monthly, card: m.monthlyCard });
      check(`journal layout @${W}: the page scrolls by itself (one scroller) and its header sits right under the tab bar`, m.one && m.tabsBottom > 0 && m.headTop >= m.tabsBottom && m.headTop - m.tabsBottom <= 24, { one: m.one, pageTop: m.pageTop, headTop: m.headTop, tabsBottom: m.tabsBottom, scrollTop: m.scrollTop });
      // the same calendar on October, the month with +$1,075.75: the longest amounts still fit their cells
      await js(`document.querySelector('#journal-page [data-cm="-1"]').click(); document.querySelector('#journal-page [data-cm="-1"]').click(); true`); await sleep(300);
      const oct = JSON.parse(await js(MEASURE));
      await js(`document.querySelector('#journal-page [data-cm="1"]').click(); document.querySelector('#journal-page [data-cm="1"]').click(); true`); await sleep(300);
      check(`journal layout @${W}: calendar cells of the month with +$1,075.75 fit too`, oct.cells === 31 && !oct.cellBad.length && oct.overlap === 0 && oct.rows === oct.expectRows, { cellBad: oct.cellBad.slice(0, 4), rows: oct.rows, expect: oct.expectRows });
      const dr = JSON.parse(await js(`(() => { const e = document.getElementById('jr-daily'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.left, y: r.top, width: r.width, height: r.height, canvases: e.querySelectorAll('canvas').length }); })()`));
      await sleep(400);
      const bars = countBars(await w.webContents.capturePage({ x: Math.round(dr.x), y: Math.round(dr.y), width: Math.round(dr.width), height: Math.round(dr.height) }), { x: 0, y: 0, width: dr.width, height: dr.height }, (await js('devicePixelRatio')));
      check(`journal layout @${W}: the daily P/L chart draws one bar per trading day, spread over the whole plot`, dr.canvases > 0 && bars.runs === trading && bars.from <= 0.1 && bars.to >= 0.9, { bars, trading });
    }
    // Buddhist year: the calendar title and the monthly table use the same year (2026 → 2569)
    const yr = JSON.parse(await js(`JSON.stringify({ cal: document.querySelector('#journal-page .jr-mnav > span').textContent.trim(), rows: [...document.querySelectorAll('#journal-page .jr-mt tbody th')].map((x) => x.textContent.trim()) })`));
    check('journal layout: calendar title and monthly table use the same (Buddhist) year', /ธ\.ค\. 2569$/.test(yr.cal) && yr.rows.includes('2569') && yr.rows.every((x) => /^25\d\d$/.test(x)), yr);
    // the long money values fit: the widest ones of the fixture are on the page, in full (or as a tooltip when compacted)
    const tx = await js(`(() => { const t = document.getElementById('journal-page').textContent; return JSON.stringify({ k: /1,234\\.56/.test(t) || !!document.querySelector('#journal-page [title*="1,234.56"]'), d: !!document.querySelector('#journal-page [data-day="2026-12-29"]') }); })()`);
    check('journal layout: the −$1,234.56 month and the +$944.87 day are shown', JSON.parse(tx).k && JSON.parse(tx).d, tx);
  } catch (e) { check('journal layout scenario ran', false, String(e && e.stack || e)); }
  finally { await js(`PT.JOURNALPAGE.close(); PT.JOURNALPAGE.sample(false); true`).catch(() => {}); ipcMain.removeHandler('journal-get'); ipcMain.handle('journal-get', () => ({ account: null, deals: [], snapshots: [], status: { state: 'ready' } })); w.setContentSize(size0[0], size0[1]); await sleep(300); }
}
async function phone({ open, ROOT, check, sleep }) {
  const www = path.join(ROOT, 'www', 'index.html');
  if (!fs.existsSync(www)) { console.log('skip journal layout phone: run `npm run build:www` first'); return; }
  const M = await open(www, { width: 390, height: 844, preload: false, mock: true });
  try {
    for (let i = 0; i < 12 && !(await M.js('!!window.PT && !!PT.JOURNALPAGE')); i++) await sleep(250);
    await M.js(`PT.store.set('setupDone', 1); if (PT.SETUP.isOpen()) PT.SETUP.close(true); document.getElementById('connect').classList.add('hidden'); window.vcg.journalGet = async () => (${JSON.stringify(fixture())}); PT.store.set('jr.range', 'all'); PT.JOURNALPAGE.sample(false).then(() => PT.JOURNALPAGE.open()); true`); await sleep(1200);
    await M.js(`PT.JOURNALPAGE.setRange('all'); document.getElementById('journal-page').scrollTop = 0; true`); await sleep(500);
    const m = JSON.parse(await M.js(MEASURE));
    fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'journal-phone.png'), (await M.w.webContents.capturePage()).toPNG());
    for (const [name, q] of [['calendar', '.jr-cal'], ['monthly', '.jr-monthly']]) { await M.js(`document.querySelector('#journal-page ${q}').scrollIntoView({ block: 'start' }); true`); await sleep(350); fs.writeFileSync(path.join(SHOTS, `journal-phone-${name}.png`), (await M.w.webContents.capturePage()).toPNG()); }
    check('journal layout (phone): no card, table or page overflows horizontally', m.cells === 31 && !m.bad.length && m.docScrollW <= m.vw, { vw: m.vw, cells: m.cells, bad: m.bad.slice(0, 6), doc: m.docScrollW });
    check('journal layout (phone): calendar cell text fits its cell, no overlap', !m.cellBad.length && m.overlap === 0 && m.rows === m.expectRows && m.calOk, { cellBad: m.cellBad.slice(0, 6), overlap: m.overlap, rows: m.rows, expect: m.expectRows });
    const sc = JSON.parse(await M.js(`(() => { const w = document.querySelector('#journal-page .jr-mt-wrap'), c = w.closest('.jr-card'); return JSON.stringify({ overflowX: getComputedStyle(w).overflowX, scrolls: w.scrollWidth > w.clientWidth, wrapInCard: w.getBoundingClientRect().right <= c.getBoundingClientRect().right + 1, cardFits: c.scrollWidth <= c.clientWidth }); })()`));
    check('journal layout (phone): monthly table scrolls inside its card (card itself does not overflow)', m.monthly.length >= 1 && m.monthly.every((r) => r.cells === 13) && sc.overflowX === 'auto' && sc.wrapInCard && sc.cardFits, sc);
  } catch (e) { check('journal layout (phone) scenario ran', false, String(e && e.stack || e)); }
  finally { M.w.destroy(); }
}
module.exports = { desktop, phone, fixture, DAYS };
