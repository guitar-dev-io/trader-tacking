// title bar: every visible button is the element under its own centre (the full-width `.drag` overlay in style.css
// once covered the non-positioned ones: wallet, grid, theme, «), real mouse clicks on the wallet / grid buttons open
// ผลการเทรด / แดชบอร์ด, and the wallet button carries a "ผลการเทรด" label that hides on narrow windows like เรียนรู้
module.exports = async function titlebarScenario({ A, check, sleep, shotPath }) {
  const { w, js } = A;
  const size0 = w.getSize();
  const hits = () => js(`JSON.stringify([...document.querySelectorAll('#titlebar button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(b).visibility !== 'hidden'; })
    .map((b) => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, el = document.elementFromPoint(x, y);
      return { id: b.id || b.className, x: Math.round(x), y: Math.round(y), ok: !!el && b.contains(el), under: el ? (el.id || el.className || el.tagName) : null }; }))`).then(JSON.parse);
  const centre = (id) => js(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }); })()`).then(JSON.parse);
  const click = async (id) => { const { x, y } = await centre(id);
    w.webContents.sendInputEvent({ type: 'mouseMove', x, y });
    w.webContents.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
    w.webContents.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 }); await sleep(400); };
  const label = (id) => js(`(() => { const b = document.getElementById('${id}'), s = b && b.querySelector('.tb-lbl'), ic = b && b.querySelector('svg');
    return JSON.stringify({ text: s ? s.textContent : null, shown: !!s && s.getBoundingClientRect().width > 0, icon: !!ic && ic.getBoundingClientRect().width > 0 }); })()`).then(JSON.parse);
  try {
    w.focus();
    await js(`PT.PAGES.activate('chart'); true`);
    w.setSize(1400, 900); await sleep(400);
    const wide = await hits();
    check('titlebar: at 1400 px every visible button is the element under its centre (not the .drag overlay)', wide.length >= 7 && wide.every((h) => h.ok), wide.filter((h) => !h.ok).concat(wide.length < 7 ? [{ n: wide.length }] : []));
    const lw = await label('journal-btn');
    check('titlebar: wide window: the wallet button shows "ผลการเทรด" next to its icon', lw.text === 'ผลการเทรด' && lw.shown && lw.icon, lw);
    if (shotPath) require('fs').writeFileSync(shotPath, (await w.webContents.capturePage({ x: 0, y: 0, width: 1400, height: 40 })).toPNG());
    await click('journal-btn');
    const pj = await js(`PT.PAGES.active()`);
    await click('journal-btn');
    check('titlebar: a mouse click on the wallet button opens ผลการเทรด, a second click returns to the chart', pj === 'journal' && (await js(`PT.PAGES.active()`)) === 'chart', { pj });
    await click('dash-btn');
    const pd = await js(`PT.PAGES.active()`);
    await click('dash-btn');
    check('titlebar: a mouse click on the grid button opens the dashboard, a second click returns to the chart', pd === 'dashboard' && (await js(`PT.PAGES.active()`)) === 'chart', { pd });
    // just above the 1180 px breakpoint: the narrowest width where เรียนรู้ and ผลการเทรด both show their labels
    w.setSize(1200, 800); await sleep(400);
    const mid = await hits(), lm = await label('journal-btn'), vw = await js(`innerWidth`);
    check('titlebar: at 1200 px (labels shown) every visible button is still the element under its centre', vw > 1180 && lm.shown && mid.length >= 7 && mid.every((h) => h.ok), { vw, lm, bad: mid.filter((h) => !h.ok), n: mid.length });
    w.setSize(1100, 760); await sleep(400);
    const narrow = await hits(), ln = await label('journal-btn');
    check('titlebar: at 1100 px every visible button is still the element under its centre', narrow.length >= 7 && narrow.every((h) => h.ok), narrow.filter((h) => !h.ok));
    check('titlebar: narrow window: the "ผลการเทรด" label hides (like เรียนรู้), the icon stays', !ln.shown && ln.icon, ln);
  } catch (e) { check('titlebar scenario ran', false, String(e && e.stack || e)); }
  finally { await js(`PT.PAGES.activate('chart'); true`).catch(() => {}); w.setSize(size0[0], size0[1]); await sleep(300); }
};
