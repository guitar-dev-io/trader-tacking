// UI scenario: the Layout menu next to the fullscreen button (src/app/layout.ts) — fit to screen (menu + Alt/Option+R),
// focus chart (Esc / ออกจากโฟกัส), right panel modes (docked, auto-hide with the right-edge hot zone, wide), dragging
// the panel edge, persistence, reset; on the phone: the ⋯ sheet commands, back exits focus, dashboard widget fit.
// Screenshots: tests/ui/out/layout-*.png
// candles in the feed's wire format (demo data comes from Binance, which the suite cannot count on)
const WIRE = `const wire = (base, sec, n) => { const now = Math.floor(Date.now() / 1000 / sec) * sec, e = (v) => ({ scale: 2, value: Math.round(v * 100) }); let p = base; const c = [];
    for (let i = n; i >= 0; i--) { const o = p; p = base + Math.sin(i / 30) * base * 0.004 + ((i * 7919) % 13 - 6) * base * 0.0002;
      c.push({ timeSeconds: String(now - i * sec), open: e(o), high: e(Math.max(o, p) * 1.0005), low: e(Math.min(o, p) * 0.9995), close: e(p) }); } return c; };`;
const JS_HELPERS = `const W = (ms) => new Promise((r) => setTimeout(r, ms)), $ = (s) => document.querySelector(s), R = (s) => $(s).getBoundingClientRect();
  const vis = (s) => { const e = $(s); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0; };
  const fitInfo = () => { const ts = PT.chart.timeScale(), r = ts.getVisibleLogicalRange(), n = PT.S.candles.length;
    const bars = Math.min(n - 1, r.to) - Math.max(0, r.from) + 1;
    return { n, from: Math.round(r.from), to: Math.round(r.to), bars: Math.round(bars), spacing: +(ts.width() / (r.to - r.from)).toFixed(2), auto: PT.chart.priceScale('right').options().autoScale === true }; };
  const fitOk = (f) => f.bars >= 20 && f.spacing >= 6 && f.spacing <= 12 && f.to >= f.n - 1 && f.auto;
  const item = (k) => { $('#layout-btn').click(); $('#layout-menu [data-lay="' + k + '"]').click(); };
  const saved = () => JSON.stringify(PT.store.get('layout')) === JSON.stringify(PT.LAYOUT.state);`;

async function desktop({ A, check, sleep }) {
  const { js } = A;
  const run = async (body) => JSON.parse(await js(`(async () => { ${JS_HELPERS} ${body} })()`));
  // keep the chart view as found, so later scenarios see the same chart
  await js(`window.__layRange = PT.chart.timeScale().getVisibleLogicalRange(); document.querySelectorAll('.menu, .modal').forEach((m) => m.classList.add('hidden')); PT.LAYOUT.reset(); true`);
  await sleep(350);
  // ---- button + menu
  const m = await run(`const b = $('#layout-btn'); b.click(); await W(100);
    return JSON.stringify({ beforeFull: b.closest('.dropdown').nextElementSibling === $('#full') && !!b.closest('#tb-end'), open: vis('#layout-menu'),
      items: [...document.querySelectorAll('#layout-menu [data-lay]')].map((i) => i.dataset.lay), icon: !!b.querySelector('svg'),
      inView: R('#layout-menu').right <= innerWidth && R('#layout-menu').left >= 0, defOn: $('#layout-menu [data-lay=panel-default]').classList.contains('on'),
      key: $('#layout-menu [data-lay=fit] kbd').textContent, label: b.getAttribute('aria-label') });`);
  check('layout: Layout button sits right before the fullscreen button, menu has fit / focus / 3 panel modes / reset', m.beforeFull && m.open && m.icon && m.inView && m.defOn && m.label === 'Layout'
    && ['fit', 'focus', 'panel-default', 'panel-auto', 'panel-wide', 'reset'].every((k) => m.items.includes(k)) && /R$/.test(m.key), m);
  await A.shot('layout-menu');
  // ---- fit: from a zoomed-in view (menu) and from all bars (Alt/Option+R)
  const f = await run(`$('#layout-menu').classList.add('hidden'); const n = PT.S.candles.length;
    PT.chart.priceScale('right').applyOptions({ autoScale: false }); PT.chart.timeScale().setVisibleLogicalRange({ from: n - 8, to: n }); await W(100);
    const f0 = PT.LAYOUT.fits(); item('fit'); await W(150); const a = fitInfo(), menuClosed = !vis('#layout-menu');
    PT.chart.timeScale().setVisibleLogicalRange({ from: 0, to: n }); PT.chart.priceScale('right').applyOptions({ autoScale: false }); await W(100);
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: '®', altKey: true, bubbles: true, cancelable: true })); await W(150); const b = fitInfo();
    const f1 = PT.LAYOUT.fits(); const inp = $('#alert-input'); inp.focus();
    inp.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: '®', altKey: true, bubbles: true, cancelable: true })); await W(100); inp.blur();
    return JSON.stringify({ a, b, aOk: fitOk(a), bOk: fitOk(b), menuClosed, counted: f1 - f0, typed: PT.LAYOUT.fits() - f1, autoBtn: $('#bottombar [data-scale=auto]').classList.contains('active') });`);
  check('layout: fit to screen (menu) — ≥20 bars at 6–12 px, last bar in view, price axis auto', f.aOk && f.menuClosed && f.autoBtn, f.a);
  check('layout: Alt/Option+R fits from any zoom (⌥R gives key "®", matched by code)', f.bOk && f.counted === 2, f.b);
  check('layout: Alt+R while typing in a field does not fit', f.typed === 0, f.typed);
  // ---- focus chart
  const fo = await run(`const before = { wrap: R('#chart-wrap').width, side: R('#side').width, tools: R('#tools').width }; const f0 = PT.LAYOUT.fits();
    item('focus'); await W(350);
    const hid = ['#side', '#tools', '#bottombar', '#side-rail'].every((s) => getComputedStyle($(s)).display === 'none');
    return JSON.stringify({ before, wrap: R('#chart-wrap').width, hid, exit: vis('#focus-exit'), refit: PT.LAYOUT.fits() - f0, toolbar: vis('#toolbar'), on: PT.LAYOUT.state.focus, saved: saved() });`);
  check('layout: focus chart hides the right panel, drawing tools and bottom bar; chart takes the space; refits', fo.on && fo.hid && fo.exit && fo.toolbar && fo.saved && fo.refit >= 1
    && fo.wrap >= fo.before.wrap + fo.before.side + fo.before.tools - 12, fo);
  await A.shot('layout-focus');
  const esc = await run(`const k = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    $('#layout-btn').click(); await W(80); const menuOpen = vis('#layout-menu'); k(); await W(80);
    const first = { menu: vis('#layout-menu'), focus: PT.LAYOUT.state.focus }; k(); await W(300);
    const second = { focus: PT.LAYOUT.state.focus, side: vis('#side'), tools: vis('#tools'), bottom: vis('#bottombar'), exit: vis('#focus-exit') };
    item('focus'); await W(300); const again = PT.LAYOUT.state.focus; $('#focus-exit').click(); await W(300);
    return JSON.stringify({ menuOpen, first, second, again, button: !PT.LAYOUT.state.focus && vis('#side'), saved: saved() });`);
  check('layout: Esc closes an open menu first, the next Esc leaves focus and the panels come back', esc.menuOpen && !esc.first.menu && esc.first.focus && !esc.second.focus && esc.second.side && esc.second.tools && esc.second.bottom && !esc.second.exit, esc);
  check('layout: "ออกจากโฟกัส" button leaves focus', esc.again && esc.button && esc.saved, esc);
  // ---- auto-hide panel
  // the slide is a 150 ms transition; a window behind another one gets few animation frames, so the checks read the
  // end positions with the transition off
  await js(`const st = document.createElement('style'); st.id = 'lay-test-notrans'; st.textContent = '#side { transition: none !important; }'; document.head.appendChild(st); true`);
  const au = await run(`item('panel-auto'); await W(350);
    const a = { wrapRight: R('#chart-wrap').right, sideLeft: R('#side').left, iw: innerWidth, edge: vis('#side-edge'), rail: vis('#side-rail'), toasts: getComputedStyle($('#toasts')).right, saved: saved() };
    return JSON.stringify(a);`);
  check('layout: auto-hide mode — chart takes the full width, panel off-screen, edge hot zone ready', au.wrapRight >= au.iw - 60 && au.sideLeft >= au.iw - 1 && au.edge && !au.rail && au.saved, au);
  check('layout: toasts move off the hidden panel column in auto-hide mode', au.toasts === '70px', au.toasts);
  await A.shot('layout-auto');
  const pk = await run(`const f0 = PT.LAYOUT.fits(); $('#side-edge').dispatchEvent(new PointerEvent('pointerenter')); await W(300);
    const inView = R('#side').left < innerWidth - 200, peek = document.body.classList.contains('lay-side-peek');
    return JSON.stringify({ inView, peek, left: Math.round(R('#side').left), refit: PT.LAYOUT.fits() - f0 });`);
  check('layout: mouse at the right edge slides the panel in over the chart (no refit)', pk.inView && pk.peek && pk.refit === 0, pk);
  await A.shot('layout-auto-peek');
  const lv = await run(`$('#side').dispatchEvent(new PointerEvent('pointerenter')); $('#side').dispatchEvent(new PointerEvent('pointerleave')); await W(750);
    return JSON.stringify({ peek: document.body.classList.contains('lay-side-peek'), left: Math.round(R('#side').left), iw: innerWidth });`);
  check('layout: the panel hides again after the mouse leaves it', !lv.peek && lv.left >= lv.iw - 1, lv);
  await js(`document.getElementById('lay-test-notrans').remove(); true`);
  // ---- wide panel
  const wd = await run(`item('panel-wide'); await W(350); return JSON.stringify({ w: R('#side').width, on: $('#layout-menu [data-lay=panel-wide]').classList.contains('on'), saved: saved(), docked: R('#chart-wrap').right <= R('#side').left + 1 });`);
  check('layout: wide panel is 520 px and docked', Math.abs(wd.w - 520) <= 1 && wd.on && wd.saved && wd.docked, wd);
  await A.shot('layout-wide');
  // ---- dragging the panel edge (default mode, then from wide mode)
  const drag = (dx) => `{ const x = R('#side').left + 1, y = 300, ev = (t, cx, el) => (el || window).dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: cx, clientY: y, pointerId: 1, button: 0, isPrimary: true }));
      ev('pointerdown', x, $('#side-resizer')); for (let i = 1; i <= 4; i++) { ev('pointermove', x + (${dx}) * i / 4); await W(16); } ev('pointerup', x + (${dx})); await W(300); }`;
  const dg = await run(`item('panel-default'); await W(300); const w0 = R('#side').width; ${drag(-80)}
    const d1 = { w0, w1: R('#side').width, stored: PT.store.get('sideW'), panel: PT.LAYOUT.state.panel };
    item('panel-wide'); await W(300); const ww = R('#side').width; ${drag(-50)}
    const d2 = { ww, w2: R('#side').width, stored: PT.store.get('sideW'), panel: PT.LAYOUT.state.panel, saved: saved(), defOn: $('#layout-menu [data-lay=panel-default]').classList.contains('on') };
    return JSON.stringify({ d1, d2 });`);
  check('layout: dragging the panel edge resizes it and the width is remembered', Math.abs(dg.d1.w1 - dg.d1.w0 - 80) <= 2 && Math.abs(dg.d1.stored - dg.d1.w1) <= 1 && dg.d1.panel === 'default', dg.d1);
  check('layout: a drag in wide mode keeps that width and switches to the normal mode', Math.abs(dg.d2.w2 - dg.d2.ww - 50) <= 2 && Math.abs(dg.d2.stored - dg.d2.w2) <= 1 && dg.d2.panel === 'default' && dg.d2.saved && dg.d2.defOn, dg.d2);
  await A.shot('layout-drag');   // custom width from the drag above
  // ---- reset
  const rs = await run(`item('panel-auto'); await W(100); PT.LAYOUT.setFocus(true); await W(300); const f0 = PT.LAYOUT.fits(); item('reset'); await W(350);
    return JSON.stringify({ st: PT.LAYOUT.state, stored: PT.store.get('layout'), sideW: PT.store.get('sideW'), w: Math.round(R('#side').width), refit: PT.LAYOUT.fits() - f0, side: vis('#side'), tools: vis('#tools') });`);
  check('layout: reset → normal panel at 330 px, focus off, saved, refit', rs.st.panel === 'default' && !rs.st.focus && rs.stored.panel === 'default' && rs.stored.focus === false && rs.sideW === 330 && rs.w === 330 && rs.refit >= 1 && rs.side && rs.tools, rs);
  await A.shot('layout-default');
  await js(`document.getElementById('layout-menu').classList.add('hidden'); if (window.__layRange) PT.chart.timeScale().setVisibleLogicalRange(window.__layRange); delete window.__layRange; true`);
  await sleep(150);
}

async function mobile({ open, ROOT, fs, path, check, sleep }) {
  const www = path.join(ROOT, 'www', 'index.html');
  if (!fs.existsSync(www)) { console.log('skip layout mobile: run `npm run build:www` first'); return; }
  const M = await open(www, { width: 390, height: 844, preload: false });
  M.w.webContents.setBackgroundThrottling(false);   // the dashboard mounts widgets on animation frames: keep them coming behind other windows
  for (let i = 0; i < 12 && !(await M.js('PT.S.candles.length')); i++) await sleep(250);
  await M.js(`PT.store.set('setupDone', 1); if (PT.SETUP.isOpen()) PT.SETUP.close(true); document.getElementById('connect').classList.add('hidden'); true`); await sleep(200);   // first-run guide covers the chart
  // demo data comes from Binance (offline in the suite): hand the chart 600 hourly bars the way a feed does
  await M.js(`(() => { if (PT.S.candles.length) return true; ${WIRE} const q = PT.S.quotes[PT.S.symbol];
    PT.S.pendingHistory = true; PT.onChartMsg({ type: 'chart', slot: 'main', data: { history: { candles: wire((q && q.bid) || 3500, 3600, 600) } } }); return true; })()`);
  await sleep(300);
  await M.shot('layout-mobile');
  const run = async (body) => JSON.parse(await M.js(`(async () => { ${JS_HELPERS} ${body} })()`));
  const s = await run(`$('#mtfrow [data-m=opts]').click(); await W(150);
    const sheet = { fit: !!$('#msheet [data-a=fit]'), focus: !!$('#msheet [data-a=focus]') };
    $('#msheet [data-a=focus]').click(); await W(350);
    return JSON.stringify({ sheet, closed: !PT.MSHEET.isOpen(), on: PT.LAYOUT.state.focus, stored: PT.store.get('layout.m'), mtf: vis('#mtfrow'), nav: vis('#mnav2'), draw: vis('#m-draw'), exit: vis('#focus-exit'),
      appTop: Math.round(R('#app').top), appBottom: Math.round(R('#app').bottom), ih: innerHeight });`);
  check('layout (phone): ⋯ sheet has พอดีหน้าจอ and โฟกัสกราฟ', s.sheet.fit && s.sheet.focus, s.sheet);
  check('layout (phone): focus hides the TF row, bottom nav and draw button; chart fills the screen', s.closed && s.on && !s.mtf && !s.nav && !s.draw && s.exit && s.appBottom >= s.ih - 1 && s.appTop <= 60 && s.stored && s.stored.focus === true, s);
  await M.shot('layout-mobile-focus');
  const b = await run(`const handled = PT.__mobileBack(); await W(300);
    const desk = [...document.querySelectorAll('#layout-menu .lay-desk')], hidden = desk.length > 0 && desk.every((e) => getComputedStyle(e).display === 'none');
    const n = PT.S.candles.length, f0 = PT.LAYOUT.fits(); PT.chart.timeScale().setVisibleLogicalRange({ from: 0, to: Math.max(1, n - 200) });
    $('#mtfrow [data-m=opts]').click(); await W(150); $('#msheet [data-a=fit]').click(); await W(200);
    const r = PT.chart.timeScale().getVisibleLogicalRange();
    return JSON.stringify({ handled, off: !PT.LAYOUT.state.focus, mtf: vis('#mtfrow'), nav: vis('#mnav2'), hidden, n, to: r && Math.round(r.to), fitted: PT.LAYOUT.fits() - f0, closed: !PT.MSHEET.isOpen() });`);
  check('layout (phone): back leaves focus mode', b.handled && b.off && b.mtf && b.nav, b);
  check('layout (phone): right-panel modes are not offered (no right panel on a phone)', b.hidden, b.hidden);
  check('layout (phone): พอดีหน้าจอ brings the last bar into view', b.n > 0 && b.to >= b.n - 1 && b.fitted === 1 && b.closed, b);
  // dashboard chart widget: its own fit button
  const d = await run(`PT.DASH.open(); let cv = null; for (let i = 0; i < 60 && !cv; i++) { await W(150); cv = document.querySelector('#dashboard .wd-chart .wd-cv canvas') && document.querySelector('#dashboard .wd-chart .wd-cv'); }
    ${WIRE} await W(300); for (const f of PT.DASH.feeds()) if (!f.n) PT.DASH.onMsg({ type: 'chart', slot: f.slot, data: { history: { candles: wire(PT.S.quotes[f.sym] ? PT.S.quotes[f.sym].bid : 100, 3600, 400) } } });
    const fitBtns = [...document.querySelectorAll('#dashboard .wd-fit')], onlyCharts = fitBtns.length > 0 && fitBtns.every((x) => x.closest('.wd').classList.contains('wd-chart'))
      && document.querySelectorAll('#dashboard .wd-chart').length === fitBtns.length;
    await W(1200); const btn = cv && cv.closest('.wd').querySelector('.wd-fit'); const shown = !!btn && btn.getBoundingClientRect().width > 0; if (btn) btn.click(); await W(150);
    const fitTo = cv ? Number(cv.dataset.fitTo) : NaN; PT.DASH.close(); await W(200);
    return JSON.stringify({ mounted: !!cv, onlyCharts, n: fitBtns.length, shown, fitTo, title: btn && btn.title });`);
  check('layout (phone): dashboard chart widgets have a พอดีหน้าจอ button that fits that chart', d.mounted && d.onlyCharts && d.shown && d.title === 'พอดีหน้าจอ' && d.fitTo >= 20, d);
  const real = M.errs.filter((e) => !/net::|Failed to fetch|WebSocket|offline/i.test(e));
  check('layout (phone): no console errors', real.length === 0, real.slice(0, 3));
  M.w.destroy();
}

module.exports = { desktop, mobile };
