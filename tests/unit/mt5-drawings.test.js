// Drawings app → MT5 (phase 1): the pure mapping, the line format the EA parses, the protocol additions and the bridge
// against a fake EA. The EA itself (MQL5) cannot be compiled here; see .agents/tasks/drawings-to-mt5/report.md for the manual test.
const test = require('node:test'), assert = require('node:assert'), net = require('node:net'), fs = require('node:fs'), path = require('node:path');
process.env.PT_LOG_DIR = require('node:os').tmpdir();
const D = require('../../gen/mt5-drawings.js'), P = require('../../gen/mt5-protocol.js'), V = require('../../gen/ea-version.js');
const mt5 = require('../../gen/main/mt5.js');
const pt = (time, price) => ({ time, price });
test('mapping: direct tools map, others are reported as skipped, auto drawings are not sent', () => {
  const list = [
    { id: 1, type: 'hline', pts: [pt(0, 3300.5)], color: '#f5a623' },
    { id: 2, type: 'vline', pts: [pt(1700025200, 0)], color: '#9598a1' },
    { id: 3, type: 'trend', pts: [pt(1700025200, 10), pt(1700028800, 12)], color: '#2962ff' },
    { id: 4, type: 'ray', pts: [pt(1700025200, 10), pt(1700028800, 12)] },
    { id: 5, type: 'rect', pts: [pt(1700025200, 10), pt(1700028800, 12)] },
    { id: 6, type: 'channel', pts: [pt(1700025200, 10), pt(1700028800, 12), pt(1700027000, 9)] },
    { id: 7, type: 'text', pts: [pt(1700025200, 11)], text: 'hello\nworld | 50%', size: 14 },
    { id: 8, type: 'arrowUp', pts: [pt(1700025200, 11)] }, { id: 9, type: 'arrowDown', pts: [pt(1700025200, 11)] },
    { id: 10, type: 'fib', pts: [pt(1, 1), pt(2, 2)] }, { id: 11, type: 'fibext', pts: [] }, { id: 12, type: 'long', pts: [] },
    { id: 13, type: 'brush', pts: [] }, { id: 14, type: 'callout', pts: [pt(1, 1)] },
    { id: 'jr-1', type: 'arrowUp', pts: [pt(1700025200, 1)], by: 'journal' }, { id: 15, type: 'trend', pts: [pt(1, 1), pt(2, 2)], claude: true },
  ];
  const m = D.mapDrawings(list, { tz: 0 });
  assert.deepEqual(m.objs.map((o) => o.kind), ['HLINE', 'VLINE', 'TREND', 'RAY', 'RECT', 'CHANNEL', 'TEXT', 'ARROW_UP', 'ARROW_DOWN']);
  assert.deepEqual(m.skipped.filter((s) => s.reason === 'unsupported').map((s) => s.type), ['fib', 'fibext', 'long', 'brush', 'callout']);
  assert.deepEqual(m.skipped.filter((s) => s.reason === 'auto').map((s) => s.id), ['jr-1', 15]);
  assert.equal(D.skippedText(m.skipped), 'fib ×1, fibext ×1, long ×1, brush ×1, callout ×1');
  assert.equal(m.objs[0].pts[0].time, 0, 'hline keeps "any time"');
  assert.equal(m.objs[6].text, 'hello world | 50%', 'newline flattened');
  assert.equal(m.objs[6].size, 14);
});
test('mapping: hidden drawings are still sent (hiding in the app never deletes on MT5)', () => {
  const list = [
    { id: 1, type: 'hline', pts: [pt(0, 3300.5)], color: '#f5a623' },
    { id: 2, type: 'rect', pts: [pt(1700025200, 10), pt(1700028800, 12)] },
  ];
  const plain = D.mapDrawings(list, { tz: 0 }), hid = D.mapDrawings(list.map((d) => ({ ...d, hidden: true })), { tz: 0 });
  assert.deepEqual(hid.objs, plain.objs);
  assert.deepEqual(hid.skipped, []);
  assert.equal(D.signature('XAUUSD', hid.objs), D.signature('XAUUSD', plain.objs));
});
test('mapping: chart time (UTC + tz) is converted back to UTC; time 0 stays 0', () => {
  const tz = 7 * 3600, t = 1700025200;
  const m = D.mapDrawings([{ id: 1, type: 'trend', pts: [pt(t + tz, 1), pt(t + tz + 60, 2)] }, { id: 2, type: 'hline', pts: [pt(0, 5)] }], { tz });
  assert.deepEqual(m.objs[0].pts.map((p) => p.time), [t, t + 60, 0]);
  assert.equal(m.objs[1].pts[0].time, 0);
});
test('mapping: invalid drawings are skipped, colors become MT5 BGR, ids become safe keys', () => {
  const m = D.mapDrawings([
    { id: 1, type: 'trend', pts: [pt(5, 1)] }, { id: 2, type: 'hline', pts: [pt(0, NaN)] }, { id: 3, type: 'text', pts: [pt(5, 1)], text: '' },
    { id: 4, type: 'vline', pts: [pt(0, 0)] }, { id: 'a b|c\n', type: 'hline', pts: [pt(0, 1)], color: 'red' }, null,
  ]);
  assert.deepEqual(m.skipped.map((s) => s.reason), ['invalid', 'invalid', 'invalid', 'invalid']);
  assert.equal(m.objs.length, 1); assert.equal(m.objs[0].key, 'a_b_c_');
  assert.equal(D.mt5Color('#ff0000', '#000000'), 0x0000ff, 'red → 0x0000FF in MT5');
  assert.equal(D.mt5Color('#2962ff80', '#000000'), 0xff6229, 'alpha digits ignored');
  assert.equal(D.mt5Color('nope', '#00ff00'), 0x00ff00, 'fallback');
  assert.equal(D.objKey(123), '123'); assert.equal(D.objKey('x'.repeat(80)).length, 40);
});
test('mapping: at most MAX_OBJECTS per symbol', () => {
  const list = Array.from({ length: D.MAX_OBJECTS + 5 }, (_, i) => ({ id: i + 1, type: 'hline', pts: [pt(0, i + 1)] }));
  const m = D.mapDrawings(list);
  assert.equal(m.objs.length, D.MAX_OBJECTS); assert.equal(m.skipped.length, 5);
});
test('line format: one OBJ line per object, %-escaped text, OBJSYNC / OBJCLR', () => {
  const m = D.mapDrawings([{ id: 7, type: 'text', pts: [pt(1700025200, 1234.5)], text: 'a|b%0A\u0e01', size: 12, color: '#ff0000' }, { id: 8, type: 'hline', pts: [pt(0, 3300.123456789)] }]);
  const lines = D.syncLines(41, 'XAUUSD.m', m.objs);
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'OBJ|XAUUSD.m|7|TEXT|1700025200|1234.5|0|0|0|0|255|1|0|12|a%7Cb%250A\u0e01');
  assert.equal(lines[1].split('|').length, 15); assert.match(lines[1], /^OBJ\|XAUUSD\.m\|8\|HLINE\|0\|3300\.12345679\|/);
  assert.equal(lines[2], 'OBJSYNC|41|XAUUSD.m|7,8');
  assert.equal(D.syncLine(1, 'EURUSD', []), 'OBJSYNC|1|EURUSD|');
  assert.equal(D.clearLine(2), 'OBJCLR|2|*'); assert.equal(D.clearLine(3, 'A|B'), 'OBJCLR|3|AB');
  for (const l of [...lines, D.clearLine(2)]) assert.ok(P.isReadOnlyCommand(l), 'known non-trading command: ' + l.slice(0, 12));
  for (const s of ['a|b', '50%', '%7C', '%250A', 'x\r\ny', '']) assert.equal(D.dec(D.enc(s)), s);
});
test('line format: same input → same signature; a change → another', () => {
  const a = D.mapDrawings([{ id: 1, type: 'hline', pts: [pt(0, 1)] }]).objs, b = D.mapDrawings([{ id: 1, type: 'hline', pts: [pt(0, 2)] }]).objs;
  assert.equal(D.signature('X', a), D.signature('X', a)); assert.notEqual(D.signature('X', a), D.signature('X', b)); assert.notEqual(D.signature('X', a), D.signature('Y', a));
});
test('sanitizeObjs: keeps good objects, drops unknown kinds / bad numbers / duplicates, clamps', () => {
  const good = D.mapDrawings([{ id: 1, type: 'hline', pts: [pt(0, 1)] }]).objs[0];
  const out = D.sanitizeObjs([good, good, { ...good, key: 'k2', kind: 'BUY' }, { ...good, key: 'k3', color: NaN }, { ...good, key: 'k4', pts: [] }, { ...good, key: 'k5|x', width: 99, text: 'x'.repeat(999) }, null, 'x']);
  assert.deepEqual(out.map((o) => o.key), ['1', 'k5_x']); assert.equal(out[1].width, 5); assert.equal(out[1].text.length, 250);
  assert.deepEqual(D.sanitizeObjs('nope'), []);
});
test('prefs: off by default, normalized', () => {
  assert.deepEqual(D.normalizeDrawPrefs(undefined), { on: false, acc: '' });
  assert.deepEqual(D.normalizeDrawPrefs({ on: 'yes', acc: 'a2;rm' }), { on: false, acc: 'a2rm' });
  assert.deepEqual(D.normalizeDrawPrefs({ on: true, acc: 'a2' }), { on: true, acc: 'a2' });
  assert.equal(D.supportsDraw(['pos', 'draw']), true); assert.equal(D.supportsDraw(['pos']), false); assert.equal(D.supportsDraw(undefined), false);
});
test('protocol: objs reply parses; the EA build bundled with the app has the draw and trade capabilities; trading is off by default and every order is checked first', () => {
  assert.equal(P.parseEAMessage('{"t":"objs","id":4,"s":"X","charts":1,"del":0}').t, 'objs');
  const src = fs.readFileSync(path.join(__dirname, '../../mt5/PriceTrackerBridge.mq5'), 'utf8');
  assert.equal(V.bundledBuild(src), 110); assert.match(src, /\\"build\\":110/); assert.match(src, /\\"draw\\"/); assert.match(src, /\\"syms\\"/);
  assert.match(src, /\\"trade\\"/);
  assert.match(src, /input bool\s+InpAllowTrading\s*=\s*false;/, 'trading off by default'); assert.match(src, /input bool\s+InpAllowLive\s*=\s*false;/, 'real accounts off by default');
  assert.ok(!/\b(OrderSendAsync|CTrade|OrderModify)\b/.test(src), 'only the checked OrderSend path');
  assert.equal(src.match(/\bOrderSend\(/g).length, 1, 'a single place sends orders'); assert.ok(src.indexOf('OrderCheck(rq') < src.indexOf('OrderSend(rq'), 'every order is checked before it is sent');
  for (const c of ['OBJ|', 'OBJSYNC|', 'OBJCLR|']) assert.ok(src.includes(`f[0] == "${c.slice(0, -1)}"`), c);
  assert.ok(src.includes('#define  PT_PREFIX "PTD_"') && D.OBJ_PREFIX === 'PTD_', 'prefix agrees on both sides');
  assert.ok(V.shouldUpdate({ info: { v: 3, build: 105 }, bundled: 107 }).ok, 'an EA 1.05 gets redeployed');
});
async function fakeEA(port, { caps }) {
  const lines = []; const sock = net.connect(port, '127.0.0.1');
  await new Promise((r) => sock.on('connect', r));
  let buf = '';
  sock.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); lines.push(l);
    const f = l.split('|'); if (f[0] === 'OBJSYNC') sock.write(JSON.stringify({ t: 'objs', id: +f[1], s: f[2], charts: 2, del: 1 }) + '\n');
    if (f[0] === 'OBJCLR') sock.write(JSON.stringify({ t: 'objs', id: +f[1], s: f[2], charts: 3, del: 5 }) + '\n'); } });
  sock.write(JSON.stringify({ t: 'hello', v: 3, build: caps.includes('draw') ? 107 : 105, caps, broker: 'T', server: 'T-1', offset: 7200, symbols: ['XAUUSD.m', 'EURUSD'] }) + '\n');
  await new Promise((r) => setTimeout(r, 120));
  return { lines, sock };
}
test('bridge: sync resolves the broker symbol, waits for the EA answer, skips an unchanged resend, clear removes', async () => {
  const b = mt5.createBridge('t1'), port = 19000 + Math.floor(Math.random() * 900);
  b.start(port, { symbols: () => ['XAUUSD'], quote() {}, chart() {}, status() {} });
  await new Promise((r) => setTimeout(r, 80));
  const ea = await fakeEA(port, { caps: ['pos', 'draw'] });
  const objs = D.mapDrawings([{ id: 1, type: 'hline', pts: [pt(0, 3300)] }, { id: 2, type: 'trend', pts: [pt(1700025200, 1), pt(1700028800, 2)] }]).objs;
  const a = await b.drawSync('XAUUSD', objs);
  assert.deepEqual(a, { symbol: 'XAUUSD.m', sent: 2, charts: 2, del: 1 });
  const got = ea.lines.filter((l) => /^OBJ/.test(l));
  assert.equal(got.length, 3); assert.ok(got[0].startsWith('OBJ|XAUUSD.m|1|HLINE|')); assert.ok(/^OBJSYNC\|\d+\|XAUUSD\.m\|1,2$/.test(got[2]));
  const again = await b.drawSync('XAUUSD', objs);
  assert.equal(again.unchanged, true); assert.equal(ea.lines.filter((l) => /^OBJ/.test(l)).length, 3, 'nothing sent the second time');
  const forced = await b.drawSync('XAUUSD', objs, true); assert.equal(forced.unchanged, undefined);
  const c = await b.drawClear(); assert.equal(c.del, 5);
  assert.ok(ea.lines.some((l) => /^OBJCLR\|\d+\|\*$/.test(l)));
  const c2 = await b.drawClear('XAUUSD'); assert.ok(ea.lines.some((l) => /^OBJCLR\|\d+\|XAUUSD\.m$/.test(l))); assert.equal(c2.symbol, 'XAUUSD.m');
  ea.sock.end(); b.stop();
});
test('bridge: an EA without the draw capability (1.05) is refused with a clear message and nothing is sent', async () => {
  const b = mt5.createBridge('t2'), port = 19950 + Math.floor(Math.random() * 900);
  b.start(port, { symbols: () => ['XAUUSD'], quote() {}, chart() {}, status() {} });
  await assert.rejects(b.drawSync('XAUUSD', []), /ยังไม่ได้เชื่อมต่อ/);
  await new Promise((r) => setTimeout(r, 80));
  const ea = await fakeEA(port, { caps: ['pos', 'deals'] });
  await assert.rejects(b.drawSync('XAUUSD', []), /EA รุ่นเก่า/);
  await assert.rejects(b.drawClear(), /EA รุ่นเก่า/);
  assert.equal(ea.lines.filter((l) => /^OBJ/.test(l)).length, 0);
  ea.sock.end(); b.stop();
});
