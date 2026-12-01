// UI scenario: hiding drawings and keeping every chart of a symbol in sync.
//  • main(): the main chart — hide one drawing from the object tree (also while locked) or from the txt-bar (ซ่อน),
//    the shared hide-all state (#t-hide + the chip on the chart), and the change bus (another writer's save reloads
//    the main chart, undo reverts it). Called from tests/ui/run.js after the text-tools checks.
//  • dashboard(): drawings on dashboard chart widgets, the hide/show-all button and the layout edit hint / resize.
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
// Drawings on dashboard chart widgets: two XAUUSD widgets (1H + 15m) and one EURUSD widget. Shown on both XAUUSD
// charts, a drag on one reaches the main chart, the store and the other widget; a click tool adds one; hiding (one
// drawing / all) and the lock apply; layout edit mode explains itself and resizes. Called from run.js after the
// zero-bars scenario. Screenshots: drawings-widget, drawing-hidden, widget-drag (also copied to TASK_DIR).
const TASK_DIR = '/Users/anuwat.t/_private/trader-tacking/.agents/tasks/drawings-everywhere';
async function dashboard({ A, check, sleep, reqs, walk }) {
  const fs = require('fs'), path = require('path');
  const { js, send, shot } = A;
  reqs.length = 0;
  const answered = new Set();
  // answer the dashboard-slot chart requests (w1…w6): XAUUSD ends at the main chart's last close, EURUSD at 1.0861
  async function feed() {
    const px = await js(`(PT.S.candles.at(-1) || { close: 3500 }).close`);
    for (const r of reqs) {
      if (!/^w\d/.test(r.slot || '') || answered.has(r)) continue;
      answered.add(r);
      const sec = [60, 300, 900, 3600, 14400, 86400, 604800][r.candleType] || 3600, end = r.symbol === 'EURUSD' ? 1.0861 : px;
      const c = walk(400, sec, end, r.symbol === 'EURUSD' ? 0.0009 : 0.0016, r.slot.length + r.candleType * 7), k = end / c.at(-1).close;
      send('chart', { type: 'chart', slot: r.slot, data: { symbol: r.symbol, history: { candles: c.map((x) => ({ ...x, open: x.open * k, high: x.high * k, low: x.low * k, close: x.close * k })) } } });
    }
    await sleep(400);
  }
  const sym = await js(`PT.S.symbol`);
  const setup = JSON.parse(await js(`(() => {
    const c = PT.S.candles, t = c.at(-1).time, px = c.at(-1).close, H = 3600;
    window.__wdSave = { drawings: PT.drawings };
    PT.S.selected = null; PT.setAllHidden(false); PT.S.locked = false; PT.setTool('cursor');
    PT.drawings = [
      { id: 9201, type: 'rect', pts: [{ time: t - 30 * H, price: px * 0.998 }, { time: t - 4 * H, price: px * 1.002 }], color: '#123456' },
      { id: 9202, type: 'long', pts: [{ time: t - 8 * H, price: px * 0.999 }, { time: t - 2 * H, price: px * 0.997 }], rr: 2, color: '#2962ff' },
      { id: 9203, type: 'hline', pts: [{ time: 0, price: px }], color: '#abcdef' },
    ];
    PT.saveDrawings();
    PT.DASH.open(); for (const x of [...PT.DASH.layout()]) PT.DASH.remove(x.id);
    const a = PT.DASH.add('chart', { symbol: '${sym}', tf: 3 }), b = PT.DASH.add('chart', { symbol: '${sym}', tf: 2 }), e = PT.DASH.add('chart', { symbol: 'EURUSD', tf: 3 });
    return JSON.stringify({ ids: [a.id, b.id, e.id], px }); })()`));
  const [h1, m15, eu] = setup.ids;
  await sleep(700); await feed(); await sleep(600); await feed(); await sleep(800);
  const host = (id) => `document.querySelector('#dashboard .wd[data-id="${id}"] .wd-cv')`;
  const drawn = (id) => `+(${host(id)}.dataset.drawn || 0)`;
  const lineY = (id) => `(() => { const l = ${host(id)}.querySelector('svg.wdd-svg line[stroke="#abcdef"]'); return l ? +l.getAttribute('y1') : null; })()`;
  // (a) shown on both charts of the symbol, not on the other symbol
  const a = JSON.parse(await js(`JSON.stringify({ h1: ${drawn(h1)}, m15: ${drawn(m15)}, eu: ${drawn(eu)}, svg: !!${host(h1)}.querySelector('svg.wdd-svg'), y1: ${lineY(h1)}, y15: ${lineY(m15)}, layers: PT.WDRAW.length })`));
  check(`drawings on widgets: both ${sym} widgets (1H + 15m) draw the 3 drawings, EURUSD none`, a.h1 >= 3 && a.m15 >= 3 && a.eu === 0 && a.svg && a.y1 != null && a.y15 != null && a.layers >= 3, a);
  await shot('drawings-widget');
  // (b) drag the hline on the 1H widget → main chart, store and the 15m widget follow
  const b = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
    const h = ${host(h1)}, r = h.getBoundingClientRect(), y = ${lineY(h1)}, x = r.left + r.width * 0.4, y15 = ${lineY(m15)};
    const ev = (type, cy, el) => (el || window).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: cy, pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
    const p0 = PT.drawings.find((d) => d.id === 9203).pts[0].price;
    ev('pointerdown', r.top + y, h);
    for (let i = 1; i <= 8; i++) { ev('pointermove', r.top + y + i * 5, h); await w(16); }
    ev('pointerup', r.top + y + 40, h); await w(150);
    const p1 = PT.drawings.find((d) => d.id === 9203).pts[0].price, st = (PT.store.get('drawings:${sym}') || []).find((d) => d.id === 9203);
    return JSON.stringify({ p0, p1, stored: st && st.pts[0].price, y15, y15b: ${lineY(m15)}, sel: PT.WDRAW.find((l) => l.id === '${h1}').selected }); })()`));
  check('drawings on widgets: dragging the hline on the 1H widget moves it on the main chart, in the store and on the 15m widget',
    b.p1 < b.p0 && b.stored === b.p1 && b.y15 != null && b.y15b != null && b.y15b > b.y15 && b.sel === 9203, b);
  // (c) a click tool from the left toolbar adds a drawing on the widget → the main chart has it
  const c = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
    const n0 = PT.drawings.length, h = ${host(m15)}, r = h.getBoundingClientRect();
    PT.setTool('hline'); await w(30);
    h.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.left + r.width * 0.3, clientY: r.top + r.height * 0.3 })); await w(120);
    const n1 = PT.drawings.length, m = ${drawn(m15)}, o = ${drawn(h1)}; PT.setTool('cursor'); await w(30);
    return JSON.stringify({ n0, n1, m15: m, h1: o, type: PT.drawings.at(-1).type }); })()`));
  check('drawings on widgets: hline tool + click on the 15m widget adds the line (main chart + other widget)', c.n1 === c.n0 + 1 && c.type === 'hline' && c.m15 === 4 && c.h1 === 4, c);
  // (d) hide the rect from the main chart's object tree → both widgets drop it
  const d = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
    const before = [${drawn(h1)}, ${drawn(m15)}], pop = document.getElementById('layers-pop');
    if (pop.classList.contains('hidden')) document.getElementById('t-layers').click();
    const i = PT.drawings.findIndex((x) => x.id === 9201), b = pop.querySelector('[data-vis="' + i + '"]'); if (b) b.click(); await w(120);
    if (!pop.classList.contains('hidden')) document.getElementById('t-layers').click();
    return JSON.stringify({ btn: !!b, before, after: [${drawn(h1)}, ${drawn(m15)}], rect: !!${host(h1)}.querySelector('rect[fill="#12345626"]') }); })()`));
  check('drawings on widgets: hiding one drawing in the object tree hides it on both widgets', d.btn && d.after[0] === d.before[0] - 1 && d.after[1] === d.before[1] - 1 && !d.rect, d);
  await shot('drawing-hidden');
  // (e) the dashboard's hide / show all button: every chart, the badge on the widgets, the main toolbar eye
  const e = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
    const btn = document.querySelector('#dashboard .dash-drawvis'), t0 = btn.title, l0 = btn.textContent.trim();
    btn.click(); await w(150);
    const on = { drawn: [${drawn(h1)}, ${drawn(m15)}, ${drawn(eu)}], badges: document.querySelectorAll('#dashboard .wd-dh').length, eye: document.getElementById('t-hide').classList.contains('on'),
      S: PT.S.hidden, pressed: btn.getAttribute('aria-pressed'), cls: btn.classList.contains('on'), label: btn.textContent.trim() };
    btn.click(); await w(150);
    const off = { drawn: [${drawn(h1)}, ${drawn(m15)}], badges: document.querySelectorAll('#dashboard .wd-dh').length, eye: document.getElementById('t-hide').classList.contains('on'), label: btn.textContent.trim() };
    return JSON.stringify({ t0, l0, on, off }); })()`));
  check('drawings on widgets: "ซ่อนรูปวาด" hides drawings on every chart, badge on the widgets, main eye on; again shows them',
    /ทุกกราฟ/.test(e.t0) && e.l0 === 'ซ่อนรูปวาด' && e.on.S && e.on.drawn.every((n) => n === 0) && e.on.badges === 2 && e.on.eye && e.on.pressed === 'true' && e.on.cls && e.on.label === 'แสดงรูปวาด'
    && e.off.drawn[0] >= 3 && e.off.drawn[1] >= 3 && e.off.badges === 0 && !e.off.eye && e.off.label === 'ซ่อนรูปวาด', e);
  // (f) locked: a drag does not move the drawing, the widget bar can still hide it, delete is blocked
  const f = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
    PT.S.locked = true; await w(30);
    const h = ${host(m15)}, r = h.getBoundingClientRect(), y = ${lineY(m15)}, x = r.left + r.width * 0.4;
    const ev = (type, cy, el) => (el || window).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: cy, pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
    const p0 = PT.drawings.find((d) => d.id === 9203).pts[0].price;
    ev('pointerdown', r.top + y, h);
    for (let i = 1; i <= 6; i++) { ev('pointermove', r.top + y + i * 6, h); await w(16); }
    ev('pointerup', r.top + y + 36, h); await w(120);
    const p1 = PT.drawings.find((d) => d.id === 9203).pts[0].price;
    const bar = h.querySelector('.wdd-bar'), shown = !!bar && !bar.classList.contains('hidden'), del = bar && bar.querySelector('[data-b=del]');
    const delLocked = !!del && del.classList.contains('is-locked') && /ล็อก/.test(del.title);
    const n0 = PT.drawings.length; if (del) del.click(); await w(60); const delBlocked = PT.drawings.length === n0;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })); await w(60); const keyBlocked = PT.drawings.length === n0;
    const hide = bar && bar.querySelector('[data-b=hide]'); if (hide) hide.click(); await w(120);
    const st = (PT.store.get('drawings:${sym}') || []).find((d) => d.id === 9203);
    PT.S.locked = false;
    return JSON.stringify({ p0, p1, shown, delLocked, delBlocked, keyBlocked, hidden: !!st && st.hidden === true, main: PT.drawings.find((d) => d.id === 9203).hidden === true, line: ${lineY(m15)} }); })()`));
  check('drawings on widgets: locked → drag leaves the price, delete blocked (bar + Delete key), "ซ่อน" on the widget bar still hides',
    f.p1 === f.p0 && f.shown && f.delLocked && f.delBlocked && f.keyBlocked && f.hidden && f.main && f.line == null, f);
  // (i) "แสดงที่ซ่อนไว้ (N)" on a widget: the rect (object tree) and the hline (widget bar) are hidden now → one click
  // shows both again on every chart and in the store; the button is gone afterwards and absent on the other symbol
  const sh = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
    const btn = (id) => document.querySelector('#dashboard .wd[data-id="' + id + '"] .wdd-unhide'), vis = (b) => !!b && !b.classList.contains('hidden') && b.offsetParent !== null;
    const before = { label: btn('${m15}') && btn('${m15}').textContent.trim(), m15: vis(btn('${m15}')), h1: vis(btn('${h1}')), eu: vis(btn('${eu}')), drawn: [${drawn(h1)}, ${drawn(m15)}] };
    btn('${m15}').click(); await w(150);
    const stored = PT.store.get('drawings:${sym}') || [];
    const after = { m15: vis(btn('${m15}')), h1: vis(btn('${h1}')), drawn: [${drawn(h1)}, ${drawn(m15)}],
      stored: stored.filter((d) => d.hidden).length, main: PT.drawings.filter((d) => d.hidden).length, n: stored.length };
    return JSON.stringify({ before, after }); })()`));
  check('drawings on widgets: "แสดงที่ซ่อนไว้ (2)" on the widget shows the hidden drawings again on every chart and in the store',
    sh.before.label === 'แสดงที่ซ่อนไว้ (2)' && sh.before.m15 && sh.before.h1 && !sh.before.eu && !sh.after.m15 && !sh.after.h1
    && sh.after.stored === 0 && sh.after.main === 0 && sh.after.drawn[0] === sh.before.drawn[0] + 2 && sh.after.drawn[1] === sh.before.drawn[1] + 2, sh);
  // (h) Ctrl/⌘+Z on the dashboard: after an EURUSD widget edit it must not revert the main symbol; after a main-symbol
  // widget edit it undoes that edit
  const u = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
    const z = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
    const add = async (id) => { const h = document.querySelector('#dashboard .wd[data-id="' + id + '"] .wd-cv'), r = h.getBoundingClientRect();
      PT.setTool('hline'); await w(30);
      h.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: r.left + r.width * 0.3, clientY: r.top + r.height * 0.6 })); await w(120);
      PT.setTool('cursor'); await w(30); };
    const main0 = JSON.stringify(PT.drawings), eu0 = (PT.loadDrawingsFor('EURUSD') || []).length;
    await add('${eu}'); const eu1 = PT.loadDrawingsFor('EURUSD').length;
    z(); await w(120);
    const mainKept = JSON.stringify(PT.drawings) === main0 && JSON.stringify(PT.store.get('drawings:${sym}')) === main0, eu2 = PT.loadDrawingsFor('EURUSD').length;
    const n0 = PT.drawings.length; await add('${m15}'); const n1 = PT.drawings.length;
    z(); await w(120); const n2 = PT.drawings.length;
    PT.saveDrawingsFor('EURUSD', PT.loadDrawingsFor('EURUSD').slice(0, eu0), 'test');
    return JSON.stringify({ eu0, eu1, eu2, mainKept, n0, n1, n2 }); })()`));
  check('drawings on widgets: Ctrl+Z on the dashboard never reverts the main symbol after an EURUSD edit; undoes a main-symbol widget edit',
    u.eu1 === u.eu0 + 1 && u.eu2 === u.eu1 && u.mainKept && u.n1 === u.n0 + 1 && u.n2 === u.n0, u);
  // (j) labels on the EURUSD widget use EURUSD's digits (not the main symbol's), and its Long label has no lot (the
  // planner's lot is for the main symbol); a save from another chart keeps the main chart's selection on the same drawing
  const lb = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
    const t = PT.S.candles.at(-1).time, H = 3600, eu0 = PT.loadDrawingsFor('EURUSD') || [];
    PT.saveDrawingsFor('EURUSD', [...eu0, { id: 9301, type: 'hline', pts: [{ time: 0, price: 1.08612 }], color: '#fedcba' },
      { id: 9302, type: 'long', pts: [{ time: t - 8 * H, price: 1.0855 }, { time: t - 2 * H, price: 1.0825 }], rr: 2, color: '#2962ff' }], 'test');
    await w(200);
    const texts = [...document.querySelectorAll('#dashboard .wd[data-id="${eu}"] .wd-cv svg.wdd-svg text')].map((x) => x.textContent);
    PT.saveDrawingsFor('EURUSD', eu0, 'test');
    const list = PT.drawings.map((d) => ({ ...d })), i = list.findIndex((d) => d.id === 9203);
    PT.S.selected = i; PT.saveDrawingsFor('${sym}', list.filter((d) => d.id !== 9201), 'test'); await w(60);
    const kept = PT.S.selected != null && PT.drawings[PT.S.selected] && PT.drawings[PT.S.selected].id === 9203;
    PT.S.selected = null; PT.saveDrawingsFor('${sym}', list, 'test'); await w(60);
    return JSON.stringify({ texts, mainDigits: PT.S.digits['${sym}'] ?? 2, i, kept }); })()`));
  check('drawings on widgets: EURUSD widget labels use EURUSD digits (hline 1.08612, Long 1.08550 without lot); main selection stays on the same drawing after another chart\'s delete',
    lb.mainDigits !== 5 && lb.texts.includes('1.08612') && lb.texts.includes('Long 1.08550') && !lb.texts.some((x) => / lot$/.test(x)) && lb.i > 0 && lb.kept, lb);
  // (g) layout edit mode: hint + tooltip, resize from the corner (saved), a widget mid-drag for the screenshot
  const g = JSON.parse(await js(`(async () => { const w = (ms) => new Promise((r) => setTimeout(r, ms));
    PT.DASH.setEdit(true); await w(150);
    const hint = document.querySelector('#dashboard .dash-hint'), edit = document.querySelector('#dashboard .dash-edit');
    const first = document.querySelector('#dashboard .wd'), id = first.dataset.id, w0 = PT.DASH.layout()[0].w;
    const rs = first.querySelector('.wd-rs'), rr = rs.getBoundingClientRect(), col = document.querySelector('#dashboard .dash-grid').clientWidth / 12;
    const ev = (type, x, y, el) => (el || window).dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, isPrimary: true }));
    ev('pointerdown', rr.x + 6, rr.y + 6, rs);
    for (let i = 1; i <= 6; i++) { ev('pointermove', rr.x + 6 - (2 * col) * i / 6, rr.y + 6); await w(16); }
    ev('pointerup', rr.x + 6 - 2 * col, rr.y + 6); await w(150);
    const w1 = PT.DASH.layout()[0].w, saved = JSON.parse(localStorage.getItem('dash.layout')).layouts[PT.DASH.cfg().cur].find((x) => x.id === id);
    // start dragging the second widget by its grip and leave it mid-drag (the screenshot is taken now, the drop after)
    const els = [...document.querySelectorAll('#dashboard .wd')], grip = els[1].querySelector('.wd-drag'), gr = grip.getBoundingClientRect(), t = els[2].getBoundingClientRect();
    ev('pointerdown', gr.x + 5, gr.y + 5, grip);
    for (let i = 1; i <= 4; i++) { ev('pointermove', gr.x + (t.x + t.width * 0.5 - gr.x) * i / 8, gr.y + (t.y + t.height * 0.5 - gr.y) * i / 8); await w(16); }
    window.__wdDrop = [t.x + t.width * 0.5, t.y + t.height * 0.5];
    return JSON.stringify({ hint: !!hint && hint.offsetParent !== null ? hint.textContent : null, role: hint && hint.getAttribute('role'), title: edit.title, w0, w1, saved: saved && saved.w, dragging: !!document.querySelector('#dashboard.is-dragging') }); })()`));
  await sleep(100); await shot('widget-drag');
  await js(`(async () => { const [x, y] = window.__wdDrop; window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0, isPrimary: true })); await new Promise((r) => setTimeout(r, 100)); PT.DASH.setEdit(false); await new Promise((r) => setTimeout(r, 100)); return 1; })()`);
  const gOff = await js(`!document.querySelector('#dashboard .dash-hint')`);
  check('dashboard layout: edit mode shows the hint (drag ⠿ / corner / เสร็จ) and "แก้ไขเลย์เอาต์" has a tooltip; hint gone after เสร็จ',
    !!g.hint && /ลาก/.test(g.hint) && /มุมขวาล่าง/.test(g.hint) && /เสร็จ/.test(g.hint) && g.role === 'status' && /ลากมุมขวาล่าง/.test(g.title) && gOff, { ...g, gOff });
  check('dashboard layout: dragging the corner resizes the widget and saves dash.layout', g.w1 !== g.w0 && g.w1 < g.w0 && g.saved === g.w1, g);
  check('dashboard layout: a widget being dragged is lifted (screenshot widget-drag)', g.dragging, { dragging: g.dragging });
  for (const n of ['drawings-widget', 'drawing-hidden', 'widget-drag']) {
    try { fs.copyFileSync(path.join(__dirname, 'out', n + '.png'), path.join(TASK_DIR, n + '.png')); } catch (err) { console.log('copy ' + n + ': ' + err.message); }
  }
  // restore the drawings and the dashboard layout
  await js(`(() => { PT.S.locked = false; PT.setAllHidden(false); PT.setTool('cursor'); for (const x of [...PT.DASH.layout()]) PT.DASH.remove(x.id);
    const sel = document.querySelector('#dashboard .dash-layout'); sel.value = '__p:ทองคำ'; sel.dispatchEvent(new Event('change')); PT.DASH.close();
    PT.S.selected = null; PT.drawings = window.__wdSave.drawings; PT.saveDrawings(); PT.dirty = true; return 1; })()`);
  await sleep(300);
}
module.exports = { main, dashboard };
