// Drawing visibility and lock rules shared by the main chart and the dashboard charts (src/core/drawing-ops.ts).
const test = require('node:test'), assert = require('node:assert');
const O = require('../../gen/drawing-ops.js');
test('isShown: hidden by the drawing or by hide-all', () => {
  assert.equal(O.isShown({ id: 1 }, false), true);
  assert.equal(O.isShown({ id: 1, hidden: true }, false), false);
  assert.equal(O.isShown({ id: 1 }, true), false);
  assert.equal(O.isShown({ id: 1, hidden: false }, true), false);
});
test('setHidden: new array, only that drawing changes, showing removes the key', () => {
  const list = [{ id: 1, type: 'hline' }, { id: 2, type: 'rect' }];
  const a = O.setHidden(list, 2, true);
  assert.notEqual(a, list); assert.equal(a[0], list[0], 'other drawings are kept as they are');
  assert.deepEqual(a[1], { id: 2, type: 'rect', hidden: true });
  assert.equal(list[1].hidden, undefined, 'the input is not mutated');
  const b = O.setHidden(a, 2, false);
  assert.ok(!('hidden' in b[1]), 'key deleted, not stored as false');
  assert.deepEqual(O.setHidden(list, 99, true), list, 'unknown id → same content');
});
test('hiddenCount', () => {
  assert.equal(O.hiddenCount([]), 0);
  assert.equal(O.hiddenCount([{ id: 1, hidden: true }, { id: 2 }, { id: 3, hidden: true }, { id: 4, hidden: false }]), 2);
});
test('allowed: while locked only select and hide', () => {
  for (const op of ['select', 'hide', 'move', 'edit', 'delete']) assert.equal(O.allowed(op, false), true, op + ' unlocked');
  assert.equal(O.allowed('select', true), true);
  assert.equal(O.allowed('hide', true), true);
  assert.equal(O.allowed('move', true), false);
  assert.equal(O.allowed('edit', true), false);
  assert.equal(O.allowed('delete', true), false);
});
