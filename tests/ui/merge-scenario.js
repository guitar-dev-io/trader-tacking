// Merge check (v3-fixes + multi-symbol + trading): after all three sets of changes are in one build,
//  • the title-bar buttons are still the element under their centre and clickable by mouse, also while the
//    dashboard is open and while the shared #sym-title shows a long broker symbol (USOILBREX.) with the other chips,
//  • a chart widget opened by the multi-symbol "เปิดกราฟแยก" (PT.DASH.addChart) has the v3-fixes widget drawings:
//    a click tool adds a drawing for ITS symbol (not the main one), hide-all hides it, show-all shows it again.
module.exports = async function mergeScenario({ A, check, sleep, reqs, walk }) {
  const { w, js, send } = A, SYM = 'USOILBREX.';
  const size0 = w.getSize();
  const centre = (id) => js(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }); })()`).then(JSON.parse);
  const click = async (id) => { const { x, y } = await centre(id);
    w.webContents.sendInputEvent({ type: 'mouseMove', x, y });
    w.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
    w.webContents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 }); await sleep(400); };
  const hits = () => js(`JSON.stringify([...document.querySelectorAll('#titlebar button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden'; })
    .map((b) => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, el = document.elementFromPoint(x, y);
      return { id: b.id || b.className, inside: r.right <= innerWidth + 1, ok: !!el && b.contains(el) }; }))`).then(JSON.parse);
  const answered = new Set();
  const feed = async () => {
    for (const r of reqs) {
      if (!/^w\d/.test(r.slot || '') || answered.has(r) || r.symbol !== SYM) continue;
      answered.add(r);
      const sec = [60, 300, 900, 3600, 14400, 86400, 604800][r.candleType] || 3600, c = walk(400, sec, 62.4, 0.002, 5 + r.candleType);
      const k = 62.4 / c.at(-1).close;
      send('chart', { type: 'chart', slot: r.slot, data: { symbol: SYM, history: { candles: c.map((x) => ({ ...x, open: x.open * k, high: x.high * k, low: x.low * k, close: x.close * k })) } } });
    }
    await sleep(400);
  };
  let before = null;
  try {
    w.focus(); await js(`PT.PAGES.activate('chart'); PT.setAllHidden(false); true`);
    w.setSize(1100, 760); await sleep(400);
    // long broker symbol in the shared title (the item that shrinks) + the chips next to it
    await js(`document.getElementById('cur-sym').textContent = '${SYM}'; document.getElementById('cur-bid').textContent = '62.41'; true`);
    const t1 = await hits(), tw = await js(`JSON.stringify({ sym: document.getElementById('sym-title').getBoundingClientRect().width, ov: getComputedStyle(document.getElementById('sym-title')).overflow, mw: getComputedStyle(document.getElementById('sym-title')).minWidth })`).then(JSON.parse);
    check('merge: title bar at 1100 px with a long broker symbol: every button is under its own centre, inside the window, #sym-title still shrinks',
      t1.length >= 7 && t1.every((h) => h.ok && h.inside) && tw.sym > 0 && tw.ov === 'hidden' && tw.mw === '0px', { bad: t1.filter((h) => !h.ok || !h.inside), n: t1.length, tw });
    await js(`document.getElementById('cur-sym').textContent = PT.S.symbol; true`);
    // widget drawings on a multi-symbol chart widget
    reqs.length = 0;
    await js(`PT.DASH.open(); for (const x of [...PT.DASH.layout()]) PT.DASH.remove(x.id); PT.DASH.close(); PT.setTool('cursor'); true`); await sleep(200);
    await js(`PT.DASH.addChart('${SYM}'); true`); await sleep(900); await feed(); await sleep(500); await feed(); await sleep(600);
    before = JSON.parse(await js(`JSON.stringify({ main: PT.drawings.length, oil: (PT.loadDrawingsFor('${SYM}') || []).length })`));
    const id = await js(`(PT.DASH.layout().find((x) => x.type === 'chart' && x.opts.symbol === '${SYM}') || {}).id`);
    const host = `document.querySelector('#dashboard .wd[data-id="${id}"] .wd-cv')`;
    const a = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), h = ${host}, r = h.getBoundingClientRect();
      PT.setTool('hline'); await w(30);
      h.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.left + r.width * 0.4, clientY: r.top + r.height * 0.5 })); await w(150);
      PT.setTool('cursor'); await w(30);
      const oil = PT.loadDrawingsFor('${SYM}') || [];
      return JSON.stringify({ main: PT.drawings.length, oil: oil.length, drawn: +(h.dataset.drawn || 0), svg: !!h.querySelector('svg.wdd-svg') }); })()`));
    check('merge: a chart widget opened with "เปิดกราฟแยก" takes a drawing for its own symbol (stored under it, main chart unchanged)',
      a.oil === before.oil + 1 && a.main === before.main && a.drawn >= 1 && a.svg, { before, a });
    const hb = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)), h = ${host}, btn = document.querySelector('#dashboard .dash-drawvis');
      const drawn = () => +(h.dataset.drawn || 0), n = drawn();
      if (!btn) return JSON.stringify({ btn: false });
      btn.click(); await w(150); const hid = drawn(), pressed = btn.getAttribute('aria-pressed');
      btn.click(); await w(150);
      return JSON.stringify({ btn: true, n, hid, pressed, back: drawn(), S: PT.S.hidden }); })()`));
    check('merge: "ซ่อนรูปวาด" on the dashboard hides the drawings of that widget and shows them again',
      hb.btn && hb.n >= 1 && hb.hid === 0 && hb.pressed === 'true' && hb.back === hb.n && hb.S === false, hb);
    // title bar with the dashboard open: both buttons still react to a real mouse click
    await js(`PT.DASH.open(); true`); await sleep(400);
    const d1 = await hits();
    await click('journal-btn'); const toJ = await js(`PT.PAGES.active()`);
    await click('dash-btn'); const toD = await js(`PT.PAGES.active()`);
    await click('dash-btn'); const back = await js(`PT.PAGES.active()`);
    check('merge: with the dashboard open, the buttons stay clickable (ผลการเทรด opens the journal, แดชบอร์ด opens then closes the dashboard)',
      d1.every((h) => h.ok) && toJ === 'journal' && toD === 'dashboard' && back === 'chart', { toJ, toD, back, bad: d1.filter((h) => !h.ok) });
  } catch (e) { check('merge scenario ran', false, String(e && e.stack || e)); }
  finally {
    await js(`(() => { PT.setTool('cursor'); PT.setAllHidden(false); if (${JSON.stringify(before)}) PT.saveDrawingsFor('${SYM}', [], 'test'); for (const x of [...PT.DASH.layout()]) if (x.opts && x.opts.symbol === '${SYM}') PT.DASH.remove(x.id); PT.DASH.close(); PT.PAGES.activate('chart'); return 1; })()`).catch(() => {});
    w.setSize(size0[0], size0[1]); await sleep(300);
  }
};
