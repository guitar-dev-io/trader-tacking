const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createJournalNotes } = require('../../gen/main/journal-notes.js');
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
