// UI scenario: every dashboard widget type can be removed with a real mouse click (layout edit mode → ✕ "ลบ widget"),
// the widget is gone afterwards and stays gone after a reload (the layout is persisted). Drawings stay on the main chart.
// Called from tests/ui/run.js (A = main window); run on its own with `DASHDEL_ONLY=1`.
async function run({ A, check, sleep }, mobile) {
  const { w, js } = A;
  const tag = mobile ? 'dashboard delete (phone): ' : 'dashboard delete: ';
  const click = async (sel) => {   // a real mouse click at the centre of the element that is actually on top there
    const r = JSON.parse(await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return 'null'; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(), x = Math.round(b.left + b.width / 2), y = Math.round(b.top + b.height / 2), top = document.elementFromPoint(x, y);
      return JSON.stringify({ x, y, vis: b.width > 0 && b.height > 0, hit: !!top && (top === e || e.contains(top)), cover: top ? top.tagName + '.' + top.className : null }); })()`));
    if (!r || !r.vis) return r;
    w.webContents.sendInputEvent({ type: 'mouseMove', x: r.x, y: r.y });
    w.webContents.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    w.webContents.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    await sleep(250); return r;
  };
  if (mobile) { await sleep(4000); await js(`PT.SETUP.isOpen() && PT.SETUP.close(); true`); }   // a fresh phone shows the first-run wizard over the dashboard
  const types = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); PT.DASH.open(); await w(300);
    for (const x of [...PT.DASH.layout()]) PT.DASH.remove(x.id);
    const ids = {}; for (const k of PT.DASH.TYPES) ids[k] = PT.DASH.add(k).id;
    await w(300); return JSON.stringify(ids); })()`));
  // seed one drawing on the main chart's symbol and one on another symbol (as a widget chart would hold): removing widgets must not touch either
  const seed = JSON.parse(await js(`(() => { const sy = [PT.S.symbol, 'EURUSD'], mk = (n) => ({ id: 9300 + n, type: 'hline', pts: [{ time: 0, price: 3500 + n }], color: '#abcdef' });
    const f = (s) => (PT.loadDrawingsFor(s) || []).length; sy.forEach((s, i) => { if (!f(s)) PT.saveDrawingsFor(s, [mk(i)], 'main'); });
    return JSON.stringify({ sy, n: sy.map(f) }); })()`));
  check(tag + 'drawings seeded (main chart + widget symbol)', seed.n.every((n) => n >= 1), seed);
  const countDr = `JSON.stringify({ n: ${JSON.stringify(seed.sy)}.map((s) => (PT.loadDrawingsFor(s) || []).length), main: PT.drawings.length })`;
  const drBefore = JSON.parse(await js(countDr));
  // the edit button must be easy to find: visible in the top bar with a label (phone: icon only, with the title)
  const eb = JSON.parse(await js(`(() => { const b = document.querySelector('#dashboard .dash-edit'); const r = b && b.getBoundingClientRect(); return JSON.stringify({ vis: !!b && r.width > 0 && r.height > 0 && r.top >= 0, text: b ? b.textContent.trim() : '', title: b ? b.title : '' }); })()`));
  check(tag + 'edit button "แก้ไขเลย์เอาต์" is visible in the top bar', eb.vis && (mobile ? /จัดเลย์เอาต์/.test(eb.title) : eb.text === 'แก้ไขเลย์เอาต์'), eb);
  // the ✕ must be reachable at every widget width too (3/4/6/8/12 columns), chart headers (symbol, TF, link chip, price) are the widest
  const widths = mobile ? [] : JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const out = [];
    document.querySelector('#dashboard.editing') || document.querySelector('#dashboard .dash-edit').click(); await w(100);
    for (const L of PT.DASH.layout()) { L.opts.symbol = L.opts.symbol || undefined; }
    for (const k of ['chart', 'bounce', 'quotes', 'news', 'sessions']) { const x = PT.DASH.layout().find((y) => y.type === k); if (!x) continue;
      for (const cols of [3, 4, 6, 8, 12]) { x.w = cols; await w(80); const el = document.querySelector('#dashboard .wd[data-id="' + x.id + '"]'), b = el.querySelector('.wd-rm'); el.scrollIntoView({ block: 'center' }); await w(30); const r = b.getBoundingClientRect(), e = el.getBoundingClientRect();
        const top = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
        out.push({ k, cols, inside: r.right <= e.right + 0.5 && r.left >= e.left && r.width > 0, hit: !!top && (top === b || b.contains(top)) }); } }
    return JSON.stringify(out); })()`));
  const clipped = widths.filter((x) => !x.inside || !x.hit);
  check(tag + '✕ is inside the widget and not covered at 3/4/6/8/12 columns', clipped.length === 0, clipped);
  const kinds = Object.keys(types);
  const has = (id) => js(`!!document.querySelector('#dashboard .wd[data-id="${id}"]') && PT.DASH.layout().some((x) => x.id === "${id}")`);
  const res = {};
  for (const k of kinds) {
    const id = types[k];
    if (await js(`document.querySelector('#dashboard.editing') === null`)) await click('#dashboard .dash-edit');
    const hit = await click(`#dashboard .wd[data-id="${id}"] .wd-rm`);
    res[k] = { hit: hit && hit.hit, cover: hit && hit.cover, gone: !(await has(id)) };
  }
  const bad = Object.entries(res).filter(([, v]) => !v.hit || !v.gone).map(([k]) => k);
  check(tag + 'every widget type is removed by a real click on its ✕', bad.length === 0, { bad, res });
  const tip = await js(`(() => { const L = PT.DASH.layout(); return L.length; })()`);
  check(tag + 'layout is empty after removing them all', tip === 0, tip);
  // the other way out: ⚙ → "ลบ" in the settings popover (works outside edit mode), for every type
  if (await js(`!!document.querySelector('#dashboard.editing')`)) await click('#dashboard .dash-edit');
  const ids2 = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const o = {}; for (const k of PT.DASH.TYPES) o[k] = PT.DASH.add(k).id; await w(300); return JSON.stringify(o); })()`));
  const res2 = {};
  for (const k of kinds) {
    const id = ids2[k], sel = `#dashboard .wd[data-id="${id}"] .wd-set`;
    const g = await click(sel), p = await click('.wd-pop .p-rm');
    res2[k] = { gear: g && g.hit, pop: p && p.hit, cover: [g && g.cover, p && p.cover], gone: !(await has(id)) };
  }
  const bad2 = Object.entries(res2).filter(([, v]) => !v.gear || !v.pop || !v.gone).map(([k]) => k);
  check(tag + '⚙ → "ลบ" removes every widget type (real clicks, no edit mode)', bad2.length === 0, { bad2, res2 });
  // hover → ✕ appears without edit mode and removes the widget with one click
  if (!mobile) {
  if (await js(`!!document.querySelector('#dashboard.editing')`)) await click('#dashboard .dash-edit');
  const hv = JSON.parse(await js(`(async () => { const a = PT.DASH.add('news'); await new Promise((r) => setTimeout(r, 300)); const e = document.querySelector('#dashboard .wd[data-id="' + a.id + '"] .wd-h'); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return JSON.stringify({ id: a.id, x: Math.round(b.left + 60), y: Math.round(b.top + b.height / 2) }); })()`));
  w.webContents.sendInputEvent({ type: 'mouseMove', x: hv.x, y: hv.y }); await sleep(400);
  const op = await js(`getComputedStyle(document.querySelector('#dashboard .wd[data-id="${hv.id}"] .wd-rm')).opacity`);
  await click(`#dashboard .wd[data-id="${hv.id}"] .wd-rm`);
  check(tag + 'hovering a widget shows ✕ (no edit mode needed) and one click removes it', op === '1' && !(await has(hv.id)), { op });
  }
  // persistence: reload the window, open the dashboard again
  // browser build only: a stored source 'demo' makes the next boot call ui.demo before it exists (unrelated to widgets), so start it like a fresh install
  if (mobile) await js(`localStorage.removeItem('source'); true`);
  await w.webContents.reloadIgnoringCache(); await sleep(2500);
  for (let i = 0; i < 30 && !(await js(`!!(window.PT && PT.DASH)`).catch(() => false)); i++) await sleep(300);   // the web build boots slower
  const after = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); PT.DASH.open(); await w(500);
    return JSON.stringify({ layout: PT.DASH.layout().length, dom: document.querySelectorAll('#dashboard .wd').length, }); })()`));
  check(tag + 'removed widgets stay gone after a reload', after.layout === 0 && after.dom === 0, after);
  const drAfter = JSON.parse(await js(countDr));
  check(tag + 'removing widgets keeps the drawings (main chart + widget symbol), also after the reload', drBefore.n.every((n) => n >= 1) && JSON.stringify(drAfter.n) === JSON.stringify(drBefore.n), { drBefore, drAfter });
  // the ✕ is findable: visible, with the Thai tooltip, once edit mode is on; and the edit button is in the top bar
  const types2 = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms)); const a = PT.DASH.add('sessions'); await w(200); return JSON.stringify({ id: a.id }); })()`));
  if (await js(`document.querySelector('#dashboard.editing') === null`)) await click('#dashboard .dash-edit');
  const rm = JSON.parse(await js(`(() => { const b = document.querySelector('#dashboard .wd[data-id="${types2.id}"] .wd-rm'); return JSON.stringify({ title: b && b.title, vis: !!b && b.offsetParent !== null }); })()`));
  check(tag + '✕ shows in edit mode with tooltip "ลบ widget"', rm.vis && rm.title === 'ลบ widget', rm);
  await click(`#dashboard .wd[data-id="${types2.id}"] .wd-rm`); await click('#dashboard .dash-edit');
}
module.exports = { desktop: (c) => run(c, false), phone: (c) => run({ ...c, A: c.M }, true) };
