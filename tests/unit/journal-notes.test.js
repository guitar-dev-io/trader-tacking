const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createJournalNotes, positionsHook, sameSymbol, imageExt, fromDataUrl } = require('../../gen/main/journal-notes.js');
const snap = (positions) => ({ at: 0, acct: { balance: 1000 }, positions, orders: [] });
const P = (ticket, sl = 3570, extra = {}) => ({ ticket, s: 'XAUUSDbrex.', side: 'sell', vol: 0.02, open: 3575.35, sl, tp: 0, price: 3575, profit: 0, swap: 0, time: 0, ...extra });

test('annotations persist per account and survive a restart; empty annotation deletes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jn-'));
  const a = createJournalNotes({ dir, now: () => 500 });
  const n = a.annotate('acc-1', 42, { setups: ['OB'], mistakes: ['early'], followed: false, emoBefore: 'fomo', rating: 2, reason: 'ราคาแตะ OB', lesson: 'รอแท่งยืนยัน' });
  assert.equal(n.updated, 500);
  a.flush();
  const b = createJournalNotes({ dir });
  const v = b.view('acc-1');
  assert.deepEqual(v.notes['42'].setups, ['OB']); assert.equal(v.notes['42'].lesson, 'รอแท่งยืนยัน');
  assert.deepEqual(b.view('acc-2').notes, {}, 'other account is separate');
  b.annotate('acc-1', 42, { setups: [], mistakes: [] });
  assert.equal(createJournalNotes({ dir }).view('acc-1').notes['42'], undefined);
});

test('positions: plan recorded; first push after connect is a baseline; open/close reported; shots saved and listed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jn-'));
  let t = 1000;
  const j = createJournalNotes({ dir, now: () => t });
  assert.deepEqual(j.onPositions('acc', snap([P(1)])), { opened: [], closed: [] }, 'already open when the app starts');
  assert.equal(j.view('acc').plans['1'].sl, 3570);
  t = 1100; const e1 = j.onPositions('acc', snap([P(1), P(2, 0)]));
  assert.deepEqual(e1.opened.map((x) => x.pos), [2]);
  t = 1200; const e2 = j.onPositions('acc', snap([P(2, 3580)]));
  assert.deepEqual(e2.closed.map((x) => x.pos), [1]);
  assert.equal(j.view('acc').plans['2'].sl, 3580, 'SL added later becomes the plan');
  j.reset();
  assert.deepEqual(j.onPositions('acc', snap([])), { opened: [], closed: [] }, 'after a reconnect: baseline again');
  j.saveShot('acc', 2, 'entry', Buffer.from([137, 80, 78, 71]));
  assert.deepEqual(j.view('acc').shots['2'], { entry: true });
  assert.match(j.shot('acc', 2, 'entry'), /^data:image\/png;base64,/);
  assert.equal(j.shot('acc', 2, 'exit'), null);
});

test('config: tag list and screenshots switch persist (app-wide)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jn-'));
  const j = createJournalNotes({ dir });
  assert.equal(j.shotsOn(), true);
  j.setShotsOn(false); j.setTags(['OB', ' OB ', 'My setup', '']);
  const k = createJournalNotes({ dir });
  assert.equal(k.shotsOn(), false); assert.deepEqual(k.view(null).tags, ['OB', 'My setup']);
  k.setTags([]); assert.ok(k.view(null).tags.includes('FVG'), 'empty list → defaults');
});

test('positionsHook: screenshot at entry and exit only when allowed; closed callback', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jn-'));
  const j = createJournalNotes({ dir });
  const calls = [], closed = []; let allow = true;
  const d = { capture: async () => { calls.push(1); return Buffer.from([137, 80, 78, 71]); }, canShoot: (s) => allow && sameSymbol('XAUUSD', s), onClosed: (c) => closed.push(c.pos) };
  await positionsHook(j, 'acc', snap([]), d);                  // baseline
  await positionsHook(j, 'acc', snap([P(7)]), d);              // opened → entry shot
  assert.equal(calls.length, 1); assert.deepEqual(j.view('acc').shots['7'], { entry: true });
  await positionsHook(j, 'acc', snap([]), d);                  // closed → exit shot + callback
  assert.equal(calls.length, 2); assert.deepEqual(closed, [7]); assert.deepEqual(j.view('acc').shots['7'], { entry: true, exit: true });
  allow = false; await positionsHook(j, 'acc', snap([P(8)]), d);
  assert.equal(calls.length, 2, 'not allowed (window hidden / other symbol) → no capture');
  allow = true; j.setShotsOn(false); await positionsHook(j, 'acc', snap([]), d);
  assert.equal(calls.length, 2, 'switched off → no capture'); assert.deepEqual(closed, [7, 8]);
  assert.ok(sameSymbol('XAUUSD.m', 'xauusd') && !sameSymbol('EURUSD', 'XAUUSD') && !sameSymbol('', 'X'));
});

test('my own pictures (paste / drop / capture): typed by their bytes, listed, survive a restart, deletable', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jn-'));
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]), jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
  assert.equal(imageExt(png), 'png'); assert.equal(imageExt(jpg), 'jpg'); assert.equal(imageExt(Buffer.from('<svg/>')), null);
  assert.deepEqual(fromDataUrl('data:image/png;base64,' + png.toString('base64')), png);
  assert.equal(fromDataUrl('data:text/html;base64,AAAA'), null); assert.equal(fromDataUrl('file:///etc/passwd'), null);
  const j = createJournalNotes({ dir });
  const a = j.addShot('acc', 5, png), b = j.addShot('acc', 5, jpg);
  assert.match(a, /^u\d+$/); assert.notEqual(a, b);
  assert.throws(() => j.addShot('acc', 5, Buffer.from('not an image')), /ไม่ใช่รูปภาพ/);
  const k = createJournalNotes({ dir });              // restart
  assert.deepEqual(k.view('acc').shots['5'], { extra: [a, b] });
  assert.match(k.shot('acc', 5, a), /^data:image\/png;base64,/); assert.match(k.shot('acc', 5, b), /^data:image\/jpeg;base64,/);
  assert.equal(k.shot('acc', 5, '../../x'), null, 'ids are checked');
  assert.equal(k.delShot('acc', 5, a), true); assert.equal(k.delShot('acc', 5, a), false);
  assert.deepEqual(k.view('acc').shots['5'], { extra: [b] });
});
