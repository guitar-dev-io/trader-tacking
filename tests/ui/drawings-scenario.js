// UI scenario: hiding drawings and keeping every chart of a symbol in sync.
//  • main(): the main chart — hide one drawing from the object tree (also while locked) or from the txt-bar (ซ่อน),
//    the shared hide-all state (#t-hide + the chip on the chart), and the change bus (another writer's save reloads
//    the main chart, undo reverts it). Called from tests/ui/run.js after the text-tools checks.
//  • dashboard(): drawings on dashboard chart widgets (FEAT-003).
async function main({ A, check }) {
  const { js } = A;
  const r = JSON.parse(await js(`(async () => {
    const w = (ms) => new Promise((res) => setTimeout(res, ms));
    const frame = async () => { PT.dirty = true; PT.redraw(); await w(30); };
    const save = PT.drawings, sym = PT.S.symbol, key = 'drawings:' + sym, c = PT.S.candles, n = c.length, r = { sym };
    PT.S.selected = null; PT.setAllHidden(false); PT.S.locked = false;
    const px = c[n - 1].close, hl = { id: 9101, type: 'hline', pts: [{ time: 0, price: px }], color: '#abcdef' };
    const rc = { id: 9102, type: 'rect', pts: [{ time: c[n - 40].time, price: px * 0.998 }, { time: c[n - 20].time, price: px * 1.002 }], color: '#123456' };
    PT.drawings = [hl, rc]; PT.saveDrawings(); await frame();
    const rects = () => PT.svg.querySelectorAll('rect[fill="#12345626"]').length;
    const stored = (id) => (PT.store.get(key) || []).find((d) => d.id === id) || {};
    const idx = (id) => PT.drawings.findIndex((d) => d.id === id);
    const cx = (PT.xOfT(rc.pts[0].time) + PT.xOfT(rc.pts[1].time)) / 2, cy = PT.yOf(px);
    r.before = { rects: rects(), hit: PT.hitTest(cx, cy) === idx(9102) };
    // object tree: the eye of the rect hides it (not drawn, not hit, stored as hidden), a second click shows it
    const pop = document.getElementById('layers-pop');
    if (pop.classList.contains('hidden')) document.getElementById('t-layers').click();
    const vis = (id) => pop.querySelector('[data-vis="' + idx(id) + '"]');
    vis(9102).click(); await frame();
    r.hidden = { rects: rects(), hit: PT.hitTest(cx, cy) === idx(9102), stored: stored(9102).hidden === true,
      row: !!pop.querySelector('.item.is-hidden'), header: pop.querySelector('.group').textContent.includes('ซ่อน 1'), title: vis(9102).title };
    vis(9102).click(); await frame();
    r.shown = { rects: rects(), hit: PT.hitTest(cx, cy) === idx(9102), stored: !('hidden' in stored(9102)) };
    // locked: hiding from the tree still works, deleting does not
    PT.S.locked = true; document.getElementById('t-layers').click(); document.getElementById('t-layers').click();
    vis(9102).click(); await frame();
    r.lockHide = stored(9102).hidden === true && rects() === 0;
    const len = PT.drawings.length; pop.querySelector('[data-del="' + idx(9102) + '"]').click(); await frame();
    r.lockDel = PT.drawings.length === len;
    // "แสดงทั้งหมด" in the header shows the hidden ones again
    const sa = pop.querySelector('[data-showall]'); r.showAllBtn = !!sa; if (sa) sa.click(); await frame();
    r.showAll = !('hidden' in stored(9102)) && rects() === r.before.rects;
    PT.S.locked = false;
    // txt-bar: select the hline → ซ่อน hides it
    PT.S.selected = idx(9101); await frame();
    const hb = document.querySelector('.txt-bar:not(.hidden) [data-b=hide]'); r.barBtn = !!hb;
    if (hb) hb.click(); await frame();
    r.barHide = stored(9101).hidden === true && PT.S.selected == null && !PT.svg.querySelector('line[stroke="#abcdef"]');
    // hide all: the toolbar says how to bring them back and the chip on the chart shows them again
    document.getElementById('t-hide').click(); await frame();
    const chip = document.getElementById('draw-hidden-chip');
    r.allHidden = { S: PT.S.hidden === true, title: document.getElementById('t-hide').title, pressed: document.getElementById('t-hide').getAttribute('aria-pressed'),
      chip: !!chip && !chip.classList.contains('hidden') && chip.offsetParent !== null, rects: rects() };
    if (chip) chip.click(); await frame();
    r.allShown = { S: PT.S.hidden === false, title: document.getElementById('t-hide').title, chip: !!chip && chip.classList.contains('hidden'), rects: rects() };
    // change bus: another writer saves this symbol → the main chart reloads it; one undo reverts that
    const tr = { id: 9103, type: 'trend', pts: [{ time: c[n - 30].time, price: px }, { time: c[n - 10].time, price: px * 1.001 }], color: '#2962ff' };
    PT.saveDrawingsFor(sym, [...PT.store.get(key), tr], 'test');
    r.bus = PT.drawings.some((d) => d.id === 9103);
    PT.undo(); r.busUndo = !PT.drawings.some((d) => d.id === 9103);
    // restore
    if (!pop.classList.contains('hidden')) document.getElementById('t-layers').click();
    PT.S.selected = null; PT.drawings = save; PT.saveDrawings(); PT.dirty = true;
    return JSON.stringify(r); })()`));
  check('drawings: setup (rect drawn and hit on ' + r.sym + ')', r.before.rects === 1 && r.before.hit, r.before);
  check('drawings: object-tree eye hides one drawing (not drawn, not hit, stored hidden, row dimmed, header count)',
    r.hidden.rects === 0 && !r.hidden.hit && r.hidden.stored && r.hidden.row && r.hidden.header && r.hidden.title === 'แสดงรูปวาดนี้', r.hidden);
  check('drawings: object-tree eye shows it again (hidden key removed)', r.shown.rects === 1 && r.shown.hit && r.shown.stored, r.shown);
  check('drawings: while locked hiding works, deleting does not', r.lockHide && r.lockDel, { lockHide: r.lockHide, lockDel: r.lockDel });
  check('drawings: "แสดงทั้งหมด" shows the hidden drawings', r.showAllBtn && r.showAll, { btn: r.showAllBtn, ok: r.showAll });
  check('drawings: txt-bar ซ่อน hides the selected drawing', r.barBtn && r.barHide, { btn: r.barBtn, ok: r.barHide });
  check('drawings: hide all → toolbar title + chip on the chart', r.allHidden.S && r.allHidden.title.includes('แสดงรูปวาดทั้งหมด') && r.allHidden.pressed === 'true' && r.allHidden.chip && r.allHidden.rects === 0, r.allHidden);
  check('drawings: chip click shows all again', r.allShown.S && r.allShown.title === 'ซ่อนรูปวาดทั้งหมด' && r.allShown.chip && r.allShown.rects === 1, r.allShown);
  check('drawings: change bus — another writer\'s save reaches the main chart, undo reverts it', r.bus && r.busUndo, { bus: r.bus, undo: r.busUndo });
}
// filled by FEAT-003 (drawings on dashboard chart widgets)
async function dashboard() {}
module.exports = { main, dashboard };
