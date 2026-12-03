import assert from 'node:assert/strict';
import { onRequestPost, parseQuick, parsePiece, normToken, normChat, normHook } from '../functions/api/send.js';

const env = { ACCESS_PASSCODE: 'pw', TELEGRAM_BOT_TOKEN: 'TOK', TELEGRAM_CHAT_ID: '123', DISCORD_WEBHOOK_URL: 'https://discord.test/hook' };
const calls = [];
globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response('{}', { status: 200 }); };
const NOW = new Date('2025-05-15T07:30:00Z'); // 14:30 Asia/Bangkok
const req = (b) => ({ request: new Request('http://x/api/send', { method: 'POST', body: JSON.stringify(b) }), env, now: NOW });
const good = { passcode: 'pw', symbol: 'xauusd', side: 'BUY', entry: '2300.5', sl: '2295', tp: '2310', note: 'test' };

let r = await onRequestPost(req(good));
assert.equal(r.status, 200);
assert.deepEqual(calls.map((c) => c.url), ['https://api.telegram.org/botTOK/sendMessage', 'https://discord.test/hook']);
assert.match(calls[0].body.text, /^🟢 BUY XAUUSD\n📅 15\/05\/2025 14:30\nจุดเข้า: 2300.5\nSL: 2295\nTP: 2310\nNote: test$/);
assert.equal(calls[0].body.chat_id, '123');
console.log(calls[0].body.text);

calls.length = 0;
assert.equal((await onRequestPost(req({ ...good, passcode: 'bad' }))).status, 401);
assert.equal((await onRequestPost(req({ ...good, sl: '2400' }))).status, 400);
assert.equal((await onRequestPost({ ...req(good), env: { ...env, ACCESS_PASSCODE: undefined } })).status, 500); // env room but no ACCESS_PASSCODE => fail closed
assert.equal(calls.length, 0);

globalThis.fetch = async (url) => new Response('', { status: url.includes('telegram') ? 500 : 200 });
r = await onRequestPost(req(good));
assert.equal(r.status, 502);
let j = await r.json();
assert.equal(j.telegram.ok, false); assert.equal(j.discord.ok, true);

// --- new coverage ---
const hook = 'https://discord.com/api/webhooks/123456/abc_DEF-1';
const tok = '123456789:' + 'A'.repeat(35);
globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response('{}', { status: 200 }); };
const st = async (b, e = env) => (await onRequestPost({ request: new Request('http://x/api/send', { method: 'POST', body: typeof b === 'string' ? b : JSON.stringify(b) }), env: e })).status;
calls.length = 0;
// SELL validation
assert.equal(await st({ ...good, side: 'SELL', entry: '100', sl: '99', tp: '' }), 400);
assert.equal(await st({ ...good, side: 'SELL', entry: '100', sl: '101', tp: '90' }), 200);
// TP validation
assert.equal(await st({ ...good, tp: '2200' }), 400);
assert.equal(await st({ ...good, side: 'SELL', entry: '100', sl: '101', tp: '110' }), 400);
assert.equal(await st({ ...good, tp: 'abc' }), 400);
// malformed body
assert.equal(await st('not json'), 400);
assert.equal(await st('null'), 400);
assert.equal(await st('[]'), 400);
// unconfigured channel
calls.length = 0;
r = await onRequestPost({ request: req(good).request, env: { ACCESS_PASSCODE: 'pw', DISCORD_WEBHOOK_URL: 'https://discord.test/hook' } });
assert.equal(r.status, 200); // unconfigured room is skipped, not an error
j = await r.json();
assert.deepEqual(j.telegram, { skipped: true }); assert.equal(j.discord.ok, true);
// browser-supplied destinations override env, and work without env
calls.length = 0;
r = await onRequestPost({ request: req({ ...good, destinations: { telegramToken: tok, telegramChatId: '@mychannel', discordWebhook: hook + '?x=1' } }).request, env: { ACCESS_PASSCODE: 'pw' } });
assert.equal(r.status, 200);
assert.deepEqual(calls.map((c) => c.url), [`https://api.telegram.org/bot${tok}/sendMessage`, hook]);
assert.equal(calls[0].body.chat_id, '@mychannel');
// empty destinations fall back to env
calls.length = 0;
assert.equal(await st({ ...good, destinations: { telegramToken: '', telegramChatId: ' ', discordWebhook: '' } }), 200);
assert.equal(calls[0].url, 'https://api.telegram.org/botTOK/sendMessage');
// bad destinations rejected before any fetch
calls.length = 0;
for (const bad of [
  { discordWebhook: 'https://evil.example/api/webhooks/1/a' },
  { discordWebhook: 'https://discord.com.evil.example/api/webhooks/1/a' },
  { discordWebhook: 'http://discord.com/api/webhooks/1/a' },
  { discordWebhook: 'https://discord.com@evil.example/api/webhooks/1/a' },
  { discordWebhook: 'https://discord.com/other' },
  { discordWebhook: 'https://discord.com:8443/api/webhooks/1/a' },
  { telegramToken: 'nope' },
  { telegramChatId: '12;drop' },
  'str',
]) assert.equal(await st({ ...good, destinations: bad }), 400);
// wrong passcode with destinations never fetches
assert.equal(await st({ ...good, passcode: 'bad', destinations: { discordWebhook: hook } }), 401);
assert.equal(calls.length, 0);

// --- quick single-line parser: every part optional, null = not a trade line (=> plain text) ---
assert.deepEqual(parseQuick('XAUUSD buy 2350 sl 2340 tp 2370').value, { symbol: 'XAUUSD', side: 'BUY', entry: 2350, add: [], sl: 2340, tp: 2370 });
assert.deepEqual(parseQuick('SL: 1.0900 sell eurusd @1.0850').value, { symbol: 'EURUSD', side: 'SELL', entry: 1.085, add: [], sl: 1.09, tp: null });
assert.deepEqual(parseQuick('ซื้อ btcusd เข้า 60000 sl59000').value, { symbol: 'BTCUSD', side: 'BUY', entry: 60000, add: [], sl: 59000, tp: null });
assert.deepEqual(parseQuick('b 47 sl 40').value, { symbol: null, side: 'BUY', entry: 47, add: [], sl: 40, tp: null });
assert.deepEqual(parseQuick('s47 tp 30').value, { symbol: null, side: 'SELL', entry: 47, add: [], sl: null, tp: 30 });
assert.deepEqual(parseQuick('sl 40 tp 60').value, { symbol: null, side: null, entry: null, add: [], sl: 40, tp: 60 });
assert.equal(parseQuick('xauusd 2350 sl 2340').value.side, null);
assert.equal(parseQuick('xauusd buy 2350').value.sl, null); // SL is optional
assert.equal(parseQuick('xauusd 2350').strong, false); // bare symbol + number: only a trade when a button gives the side
assert.equal(parseQuick('xauusd buy').strong, true);
for (const t of ['hello world !!!', '', 'hello', 'ok 5', 'xauusd buy sell 2350 sl 2340', 'ปิดครึ่งที่ 55', 'เลื่อน sl มาที่ 45', 'sl', 'xauusd buy 2,350 sl 2340', '🔥🔥', 'sl 40 sl 38'])
  assert.equal(parseQuick(t), null, t);
const qs = async (b) => { calls.length = 0; const x = await onRequestPost(req({ passcode: 'pw', ...b })); return [x.status, (await x.json())]; };
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2340 tp 2370' }))[0], 200);
assert.equal(calls[0].body.text, '🟢 BUY XAUUSD\n📅 15/05/2025 14:30\nจุดเข้า: 2350\nSL: 2340\nTP: 2370');
assert.equal((await qs({ text: 'xauusd 2350 sl 2360', side: 'SELL' }))[0], 200);
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2360' }))[0], 400); // SL on the wrong side is still rejected
assert.equal((await qs({ text: 'xauusd sell 2350 sl 2340' }))[0], 400);
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2340 tp 2300' }))[0], 400); // wrong-side TP
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2340', side: 'SELL' }))[0], 400); // text/button side conflict
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2340', side: 'BUY' }))[0], 200);
// SL optional on a full line; side and symbol optional too
assert.equal((await qs({ text: 'xauusd buy 2350' }))[0], 200);
assert.equal(calls[0].body.text, '🟢 BUY XAUUSD\n📅 15/05/2025 14:30\nจุดเข้า: 2350');
let [stt, jj] = await qs({ text: 'xauusd 2350 sl 2340' }); // no side anywhere: still sent, no side check possible
assert.equal(stt, 200); assert.equal(calls[0].body.text, 'XAUUSD\n📅 15/05/2025 14:30\nจุดเข้า: 2350\nSL: 2340');
[stt, jj] = await qs({ text: 'sl 40 tp 60' }); // full line with no symbol, no side, no entry
assert.equal(stt, 200); assert.equal(calls[0].body.text, '📅 15/05/2025 14:30\nSL: 40\nTP: 60');
assert.deepEqual(jj.context, { symbol: null, side: null, entry: null, add: [], sl: 40, tp: 60 });
[stt, jj] = await qs({ text: 'b sl 40 tp 60' }); // side + sl/tp, no entry: compared values unknown, so no side check
assert.equal(stt, 200); assert.equal(calls[0].body.text, '🟢 BUY\n📅 15/05/2025 14:30\nSL: 40\nTP: 60');
[stt, jj] = await qs({ text: 'xauusd 2350', side: 'BUY' }); // button supplies the side for a bare symbol + number
assert.equal(stt, 200); assert.equal(calls[0].body.text, '🟢 BUY XAUUSD\n📅 15/05/2025 14:30\nจุดเข้า: 2350');
// text + browser destinations
calls.length = 0;
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2340', destinations: { discordWebhook: hook } }))[0], 200);
assert.ok(calls.some((c) => c.url === hook));
calls.length = 0;
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2340', destinations: { discordWebhook: 'https://evil.example/api/webhooks/1/a' } }))[0], 400);
assert.equal(calls.length, 0);
console.log('quick parser ok');

// --- add points, date/time, template ---
assert.deepEqual(parseQuick('xauusd buy 2350 add 2345 2340 sl 2330').value.add, [2345, 2340]);
assert.deepEqual(parseQuick('ซื้อ xauusd จุดเข้า 2350 เติม 2345 2340 sl2330 tp 2370').value, { symbol: 'XAUUSD', side: 'BUY', entry: 2350, add: [2345, 2340], sl: 2330, tp: 2370 });
assert.deepEqual(parseQuick('xauusd sell 2350 add2355 sl 2360').value.add, [2355]);
assert.equal(parseQuick('xauusd buy 2350 add sl 2330'), null); // add without number
assert.equal(parseQuick('xauusd buy 2350 add 1 2 3 4 5 6 sl 2330'), null); // too many
calls.length = 0;
assert.equal((await qs({ text: 'xauusd buy 2350 add 2340 2345 sl 2330 tp 2370' }))[0], 200);
const full = '🟢 BUY XAUUSD\n📅 15/05/2025 14:30\nจุดเข้า: 2350\nจุดเติม 1: 2345\nจุดเติม 2: 2340\nSL: 2330\nTP: 2370';
assert.equal(calls[0].body.text, full); // sorted nearest-first
assert.equal(calls[1].body.content, '```\n' + full + '\n```'); // Discord uses same template
assert.equal((await qs({ text: 'xauusd sell 100 add 102 101 sl 103' }))[0], 200);
assert.match(calls[0].body.text, /🔴 SELL XAUUSD\n📅 .*\nจุดเข้า: 100\nจุดเติม 1: 101\nจุดเติม 2: 102\nSL: 103$/);
// form fields: add as string, manual datetime override
calls.length = 0;
assert.equal(await st({ ...good, add: '2299, 2297', datetime: '01/02/2025 09:05' }), 200);
assert.match(calls[0].body.text, /📅 01\/02\/2025 09:05\nจุดเข้า: 2300.5\nจุดเติม 1: 2299\nจุดเติม 2: 2297\nSL: 2295/);
// validation: add must be between entry and SL, numeric, unique; datetime format
calls.length = 0;
for (const bad of [{ add: '2301' }, { add: '2295' }, { add: '2290' }, { add: '2300.5' }, { add: 'x' }, { add: '2299 2299' }, { add: '2299 2298 2297 2296.5 2296 2295.5' }, { add: '-1' }, { datetime: '2025-05-15 14:30' }, { datetime: '32/01/2025 10:00' }])
  assert.equal(await st({ ...good, ...bad }), 400, JSON.stringify(bad));
assert.equal(await st({ ...good, side: 'SELL', entry: '100', sl: '101', add: '99' }), 400);
assert.equal(calls.length, 0);
// date wraps to next day in Bangkok (UTC 18:05 -> 01:05 next day)
const late = await onRequestPost({ ...req(good), now: new Date('2025-12-31T18:05:00Z') });
assert.equal(late.status, 200);
assert.match(calls[0].body.text, /📅 01\/01\/2026 01:05/);

// --- short single-piece messages (stateless; client sends context, server returns the updated one) ---
assert.deepEqual(parsePiece('b 47'), { kind: 'entry', side: 'BUY', symbol: null, prices: [47] });
assert.deepEqual(parsePiece('S 1.085'), { kind: 'entry', side: 'SELL', symbol: null, prices: [1.085] });
assert.deepEqual(parsePiece('b xauusd 47'), { kind: 'entry', side: 'BUY', symbol: 'XAUUSD', prices: [47] });
assert.deepEqual(parsePiece('b47').prices, [47]);
assert.deepEqual(parsePiece('b'), { kind: 'side', side: 'BUY', symbol: null, prices: [] }); // bare side is a piece, not plain text
assert.equal(parsePiece('sell').side, 'SELL');
assert.deepEqual(parsePiece('เติม 45'), { kind: 'add', prices: [45] });
assert.deepEqual(parsePiece('add 45 40').prices, [45, 40]);
assert.deepEqual(parsePiece('sl: 30'), { kind: 'sl', prices: [30] });
assert.deepEqual(parsePiece('sl30'), { kind: 'sl', prices: [30] });
assert.deepEqual(parsePiece('tp 60'), { kind: 'tp', prices: [60] });
for (const t of ['xauusd buy 2350 sl 2340', 'sl', 'sl abc', 'b 47 sl 40', 'tp 1 2', 'hello', '', 'b c d']) assert.equal(parsePiece(t), null, t);

const pc = async (b) => { calls.length = 0; const x = await onRequestPost(req({ passcode: 'pw', ...b })); return [x.status, await x.json()]; };
let ctx;
[stt, jj] = await pc({ text: 'b 47' }); // no SL, no symbol
assert.equal(stt, 200);
assert.equal(calls[0].body.text, '🟢 BUY\n📅 15/05/2025 14:30\nจุดเข้า: 47');
assert.equal(calls[1].body.content, '```\n🟢 BUY\n📅 15/05/2025 14:30\nจุดเข้า: 47\n```');
assert.deepEqual(calls[1].body.allowed_mentions, { parse: [] });
ctx = jj.context;
assert.deepEqual(ctx, { symbol: null, side: 'BUY', entry: 47, add: [], sl: null, tp: null });
[stt, jj] = await pc({ text: 'b 47', symbol: 'XAUUSD' }); // the symbol field is no longer used by quick mode
assert.equal(calls[0].body.text, '🟢 BUY\n📅 15/05/2025 14:30\nจุดเข้า: 47');
[stt, jj] = await pc({ text: 'b xauusd 47' }); // a typed symbol is shown
assert.equal(calls[0].body.text, '🟢 BUY XAUUSD\n📅 15/05/2025 14:30\nจุดเข้า: 47');
ctx = jj.context;
[stt, jj] = await pc({ text: 'เติม 45', context: ctx });
assert.equal(stt, 200);
assert.equal(calls[0].body.text, '🟢 BUY XAUUSD\n📅 15/05/2025 14:30\nจุดเติม 1: 45');
ctx = jj.context;
[stt, jj] = await pc({ text: 'เติม 40', context: ctx });
assert.equal(calls[0].body.text, '🟢 BUY XAUUSD\n📅 15/05/2025 14:30\nจุดเติม 2: 40');
ctx = jj.context;
[stt, jj] = await pc({ text: 'sl 35', context: ctx });
assert.equal(stt, 200);
assert.equal(calls[0].body.text, '🟢 BUY XAUUSD\n📅 15/05/2025 14:30\nSL: 35');
ctx = jj.context;
assert.deepEqual(ctx, { symbol: 'XAUUSD', side: 'BUY', entry: 47, add: [45, 40], sl: 35, tp: null });
[stt, jj] = await pc({ text: 'tp 60', context: ctx });
assert.equal(calls[0].body.text, '🟢 BUY XAUUSD\n📅 15/05/2025 14:30\nTP: 60');
assert.equal(jj.context.tp, 60);
[stt, jj] = await pc({ text: 'sl 36', context: ctx }); // SL moved
assert.match(calls[0].body.text, /SL ใหม่: 36$/);
// SELL + inline symbol; multiple adds in one piece
[stt, jj] = await pc({ text: 's eurusd 1.085' });
assert.match(calls[0].body.text, /^🔴 SELL EURUSD\n📅 .*\nจุดเข้า: 1.085$/);
[stt, jj] = await pc({ text: 'add 1.086 1.087', context: jj.context });
assert.match(calls[0].body.text, /จุดเติม 1: 1.086\nจุดเติม 2: 1.087$/);
// a full one-line message still works and returns context; piece after it uses that context
[stt, jj] = await pc({ text: 'xauusd buy 2350 add 2345 sl 2330' });
assert.equal(stt, 200);
assert.deepEqual(jj.context, { symbol: 'XAUUSD', side: 'BUY', entry: 2350, add: [2345], sl: 2330, tp: null });
[stt, jj] = await pc({ text: 'tp 2400', context: jj.context });
assert.equal(stt, 200);

// every piece may be sent alone, without an order, entry, side or symbol
[stt, jj] = await pc({ text: 'sl 40' });
assert.equal(stt, 200); assert.equal(calls[0].body.text, '📅 15/05/2025 14:30\nSL: 40'); // no header when side and symbol are unknown
assert.deepEqual(jj.context, { symbol: null, side: null, entry: null, add: [], sl: 40, tp: null });
[stt, jj] = await pc({ text: 'เติม 45' });
assert.equal(stt, 200); assert.equal(calls[0].body.text, '📅 15/05/2025 14:30\nจุดเติม 1: 45');
[stt, jj] = await pc({ text: 'tp 60' });
assert.equal(stt, 200); assert.equal(calls[0].body.text, '📅 15/05/2025 14:30\nTP: 60');
[stt, jj] = await pc({ text: 'b' });
assert.equal(stt, 200); assert.equal(calls[0].body.text, '🟢 BUY\n📅 15/05/2025 14:30');
assert.deepEqual(jj.context, { symbol: null, side: 'BUY', entry: null, add: [], sl: null, tp: null });
ctx = jj.context;
[stt, jj] = await pc({ text: 'sl 40', context: ctx }); // side known, entry unknown: sl accepted
assert.equal(stt, 200); assert.equal(calls[0].body.text, '🟢 BUY\n📅 15/05/2025 14:30\nSL: 40');
[stt, jj] = await pc({ text: 'เติม 45', context: jj.context }); // add must still be before the SL (BUY: above it)
assert.equal(stt, 200);
[stt, jj] = await pc({ text: 'เติม 39', context: { ...ctx, sl: 40 } });
assert.equal(stt, 400); assert.match(jj.error, /ก่อนถึง SL/); assert.equal(calls.length, 0);
[stt, jj] = await pc({ text: 'เติม 30', context: { symbol: null, side: null, entry: null, add: [], sl: 40, tp: null } }); // side unknown: cannot compare
assert.equal(stt, 200);
[stt, jj] = await pc({ text: 'sl 50', context: { ...ctx, add: [45] } }); // side + add known: SL must be beyond it
assert.equal(stt, 400); assert.match(jj.error, /เลยจุดเติม/);
[stt, jj] = await pc({ text: 'b 47', side: 'SELL' }); // button vs text conflict
assert.equal(stt, 400); assert.match(jj.error, /กดปุ่ม/);
[stt, jj] = await pc({ text: 'b', side: 'SELL' });
assert.equal(stt, 400);

// errors (rule violations on known values): nothing is sent
const badCtx = { symbol: 'XAUUSD', side: 'BUY', entry: 47, add: [45], sl: null, tp: null };
const withSl = { ...badCtx, sl: 40 };
for (const [t, c, re] of [
  ['เติม 48', badCtx, /ต่ำกว่า Entry/],
  ['เติม 45', badCtx, /ซ้ำ/],
  ['เติม 39', withSl, /ก่อนถึง SL/],
  ['sl 48', badCtx, /ต่ำกว่า Entry/],
  ['sl 45', badCtx, /เลยจุดเติม/],
  ['tp 46', badCtx, /สูงกว่า Entry/],
  ['b 0', undefined, /มากกว่า 0/],
  ['sl 0', undefined, /มากกว่า 0/],
  ['เติม 44', { ...badCtx, add: [46, 45.5, 45.4, 45.3, 45.2] }, /สูงสุด 5/],
  ['sl 40', { ...badCtx, side: 'HOLD' }, /context/],
  ['sl 40', { ...badCtx, entry: 'x' }, /context/],
  ['sl 40', 'str', /context/],
]) {
  [stt, jj] = await pc({ text: t, context: c });
  assert.equal(stt, 400, t);
  assert.match(jj.error, re, t);
  assert.equal(calls.length, 0);
}
[stt, jj] = await pc({ text: 'sell 100 ', context: undefined, side: 'BUY' }); // button vs text conflict
assert.equal(stt, 400);
// SELL side checks
const sellCtx = { symbol: 'XAUUSD', side: 'SELL', entry: 100, add: [], sl: null, tp: null };
assert.equal((await pc({ text: 'เติม 99', context: sellCtx }))[0], 400);
assert.equal((await pc({ text: 'sl 99', context: sellCtx }))[0], 400);
assert.equal((await pc({ text: 'tp 101', context: sellCtx }))[0], 400);
assert.equal((await pc({ text: 'sl 105', context: sellCtx }))[0], 200);
// passcode and destinations still enforced for pieces
assert.equal((await pc({ text: 'b 47', passcode: 'bad' }))[0], 401);
assert.equal((await pc({ text: 'b 47', destinations: { discordWebhook: 'https://evil.example/api/webhooks/1/a' } }))[0], 400);
assert.equal(calls.length, 0);
assert.equal((await pc({ text: 'b 47', destinations: { discordWebhook: hook } }))[0], 200);
assert.ok(calls.some((c) => c.url === hook));

// --- multi-line: one piece per line => ONE combined message ---
[stt, jj] = await pc({ text: 'b 47\nเติม 45\nเติม 40\nsl 35' });
assert.equal(stt, 200);
assert.equal(calls.length, 2);
const comb = '🟢 BUY\n📅 15/05/2025 14:30\nจุดเข้า: 47\nจุดเติม 1: 45\nจุดเติม 2: 40\nSL: 35';
assert.equal(calls[0].body.text, comb);
assert.equal(calls[1].body.content, '```\n' + comb + '\n```');
assert.deepEqual(jj.context, { symbol: null, side: 'BUY', entry: 47, add: [45, 40], sl: 35, tp: null });
// without SL
[stt, jj] = await pc({ text: 'b 47\nเติม 45' });
assert.equal(stt, 200); assert.equal(calls[0].body.text, '🟢 BUY\n📅 15/05/2025 14:30\nจุดเข้า: 47\nจุดเติม 1: 45');
assert.equal(jj.context.sl, null);
// no entry / no side: lines are still sent, side rules only where both values are known
[stt, jj] = await pc({ text: 'เติม 45\nsl 35' });
assert.equal(stt, 200); assert.equal(calls[0].body.text, '📅 15/05/2025 14:30\nจุดเติม 1: 45\nSL: 35');
[stt, jj] = await pc({ text: 'b\nsl 35\ntp 60' });
assert.equal(stt, 200); assert.equal(calls[0].body.text, '🟢 BUY\n📅 15/05/2025 14:30\nSL: 35\nTP: 60');
// CRLF, blank lines, tp, inline symbol, out-of-order lines, SELL
[stt, jj] = await pc({ text: 's eurusd 100\r\n\r\nsl 105\r\nเติม 102 101\r\ntp 90' });
assert.equal(stt, 200);
assert.equal(calls[0].body.text, '🔴 SELL EURUSD\n📅 15/05/2025 14:30\nจุดเข้า: 100\nจุดเติม 1: 101\nจุดเติม 2: 102\nSL: 105\nTP: 90');
assert.equal(jj.context.symbol, 'EURUSD');
// rule violations send nothing
for (const [t, re] of [
  ['b 47\nเติม 48\nsl 35', /บรรทัดที่ 2.*ต่ำกว่า Entry/],
  ['b 47\nเติม 45\nsl 46', /บรรทัดที่ 3/],
  ['b 47\nsl 35\nเติม 30', /บรรทัดที่ 3.*ก่อนถึง SL/],
  ['b 47\nsl 48', /บรรทัดที่ 2/],
  ['b 47\nsl 50', /บรรทัดที่ 2.*ต่ำกว่า Entry/],
  ['b 47\nb 46\nsl 40', /บรรทัดที่ 2.*เฉพาะบรรทัดแรก/],
  ['sl 40\nb 47', /บรรทัดที่ 2/],
  ['b 47\ntp 40\nsl 35', /บรรทัดที่ 2/],
]) {
  [stt, jj] = await pc({ text: t });
  assert.equal(stt, 400, t); assert.match(jj.error, re, t); assert.equal(calls.length, 0);
}
assert.equal((await pc({ text: 'b 47\nsl 35', side: 'SELL' }))[0], 400);
assert.equal((await pc({ text: 'b 47\nsl 35', passcode: 'bad' }))[0], 401);
assert.equal(calls.length, 0);
// a multi-line text where any line is not a piece is plain text, sent as typed
for (const t of ['b 47\nhello\nsl 40', 'b 47\nxauusd buy 2350 sl 2340']) {
  [stt, jj] = await pc({ text: t });
  assert.equal(stt, 200, t); assert.equal(calls[0].body.text, t); assert.equal(jj.plain, true); assert.equal(jj.context, undefined);
}

// --- full form: SL, entry and symbol are optional ---
[stt, jj] = await pc({ ...good, sl: '' });
assert.equal(stt, 200);
assert.equal(calls[0].body.text, '🟢 BUY XAUUSD\n📅 15/05/2025 14:30\nจุดเข้า: 2300.5\nTP: 2310\nNote: test');
[stt, jj] = await pc({ side: 'BUY', sl: '40' }); // no symbol, no entry
assert.equal(stt, 200); assert.equal(calls[0].body.text, '🟢 BUY\n📅 15/05/2025 14:30\nSL: 40');
[stt, jj] = await pc({ side: 'SELL', symbol: 'xauusd' }); // symbol only
assert.equal(stt, 200); assert.equal(calls[0].body.text, '🔴 SELL XAUUSD\n📅 15/05/2025 14:30');
assert.equal((await pc({ side: 'BUY' }))[0], 400); // nothing filled in
assert.equal((await pc({ side: 'BUY', entry: '47', sl: '50' }))[0], 400); // a given SL must still be on the right side
assert.equal((await pc({ side: 'BUY', sl: '40', add: '45' }))[0], 200);
assert.equal((await pc({ side: 'BUY', sl: '40', add: '39' }))[0], 400);
assert.equal(calls.length, 0);
console.log('pieces ok');
// --- optional rooms: unconfigured room is skipped; only configured rooms are sent ---
const TG = { telegramToken: tok, telegramChatId: '555' };
const send = async (b, e) => { calls.length = 0; const x = await onRequestPost({ request: req({ passcode: 'pw', symbol: 'XAUUSD', ...b }).request, env: { ACCESS_PASSCODE: 'pw', ...e }, now: NOW }); return [x.status, await x.json()]; };
const DC = { DISCORD_WEBHOOK_URL: 'https://discord.test/hook' };
const TGENV = { TELEGRAM_BOT_TOKEN: 'TOK', TELEGRAM_CHAT_ID: '123' };
// only Discord (env, then browser-set), all paths
for (const b of [good, { text: 'xauusd buy 2350 sl 2340' }, { text: 'b 47' }, { text: 'b 47\nsl 35' }]) {
  [stt, jj] = await send(b, DC);
  assert.equal(stt, 200, JSON.stringify(b));
  assert.deepEqual(jj.telegram, { skipped: true }); assert.equal(jj.discord.ok, true);
  assert.deepEqual(calls.map((c) => c.url), ['https://discord.test/hook']);
  assert.ok(jj.context);
}
[stt, jj] = await send({ ...good, destinations: { discordWebhook: hook } }, {});
assert.equal(stt, 200); assert.deepEqual(calls.map((c) => c.url), [hook]);
// only Telegram (env, then browser-set), all paths
for (const b of [good, { text: 'xauusd buy 2350 sl 2340' }, { text: 'b 47' }, { text: 'b 47\nsl 35' }]) {
  [stt, jj] = await send(b, TGENV);
  assert.equal(stt, 200, JSON.stringify(b));
  assert.deepEqual(jj.discord, { skipped: true }); assert.equal(jj.telegram.ok, true);
  assert.deepEqual(calls.map((c) => c.url), ['https://api.telegram.org/botTOK/sendMessage']);
}
[stt, jj] = await send({ ...good, destinations: TG }, {});
assert.equal(stt, 200); assert.deepEqual(calls.map((c) => c.url), [`https://api.telegram.org/bot${tok}/sendMessage`]);
// per-field priority: browser chat id + env token => half from each is fine
[stt, jj] = await send({ ...good, destinations: { telegramChatId: '999' } }, TGENV);
assert.equal(stt, 200); assert.equal(calls[0].body.chat_id, '999'); assert.equal(calls[0].url, 'https://api.telegram.org/botTOK/sendMessage');
// short-piece context advances when the only configured room succeeds
[stt, jj] = await send({ text: 'b 47' }, DC);
[stt, jj] = await send({ text: 'เติม 45', context: jj.context }, DC);
assert.equal(stt, 200); assert.deepEqual(jj.context.add, [45]);
// none configured: clear error, nothing sent
for (const b of [good, { text: 'xauusd buy 2350 sl 2340' }, { text: 'b 47' }, { text: 'b 47\nsl 35' }, { ...good, destinations: {} }]) {
  [stt, jj] = await send(b, {});
  assert.equal(stt, 400, JSON.stringify(b)); assert.match(jj.error, /อย่างน้อย 1 ห้อง/);
  assert.equal(jj.telegram, undefined); assert.equal(calls.length, 0);
}
// half-filled Telegram: validation error naming the missing field, nothing sent (even if Discord is set)
[stt, jj] = await send({ ...good, destinations: { telegramToken: tok } }, DC);
assert.equal(stt, 400); assert.match(jj.error, /chat id/); assert.equal(calls.length, 0);
[stt, jj] = await send({ ...good, destinations: { telegramChatId: '555' } }, DC);
assert.equal(stt, 400); assert.match(jj.error, /bot token/); assert.equal(calls.length, 0);
[stt, jj] = await send(good, { TELEGRAM_BOT_TOKEN: 'TOK', ...DC }); // env half-filled
assert.equal(stt, 400); assert.match(jj.error, /chat id/); assert.equal(calls.length, 0);
// a configured room that fails is still a failure (502); the other configured room is still sent
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response('', { status: url.includes('telegram') ? 500 : 200 }); };
[stt, jj] = await send(good, { ...TGENV, ...DC });
assert.equal(stt, 502); assert.equal(jj.telegram.ok, false); assert.equal(jj.discord.ok, true);
[stt, jj] = await send(good, TGENV); // only Telegram configured and it fails => 502, Discord skipped
assert.equal(stt, 502); assert.equal(jj.telegram.ok, false); assert.deepEqual(jj.discord, { skipped: true });
globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response('', { status: url.includes('discord') ? 500 : 200 }); };
[stt, jj] = await send({ text: 'b 47' }, { ...TGENV, ...DC });
assert.equal(stt, 502); assert.equal(jj.discord.ok, false); assert.equal(jj.telegram.ok, true);
globalThis.fetch = realFetch;

// --- passcode only when a value used for sending comes from env ---
const DCB = { discordWebhook: hook };
const PC_ALL = [good, { text: 'xauusd buy 2350 sl 2340' }, { text: 'b 47' }, { text: 'b 47\nsl 35' }];
// browser-only destinations, no passcode: succeeds on every send path (env has no room values)
for (const b of PC_ALL) {
  [stt, jj] = await send({ ...b, passcode: undefined, destinations: { ...TG, ...DCB } }, {});
  assert.equal(stt, 200, JSON.stringify(b));
  assert.deepEqual(calls.map((c) => c.url), [`https://api.telegram.org/bot${tok}/sendMessage`, hook]);
}
// browser-only destinations fully supplied even though env has other values for the same fields (browser wins, env unused)
[stt, jj] = await send({ ...good, passcode: undefined, destinations: { ...TG, ...DCB } }, { ...TGENV, ...DC });
assert.equal(stt, 200); assert.equal(calls[0].url, `https://api.telegram.org/bot${tok}/sendMessage`); assert.equal(calls[1].url, hook);
// only one room, from browser, wrong passcode ignored
[stt, jj] = await send({ ...good, passcode: 'bad', destinations: DCB }, {});
assert.equal(stt, 200); assert.deepEqual(calls.map((c) => c.url), [hook]);
// env-resolved room: missing / wrong passcode => 401, nothing sent (all paths)
for (const b of PC_ALL) {
  for (const p of [undefined, '', 'bad']) {
    [stt, jj] = await send({ ...b, passcode: p }, DC);
    assert.equal(stt, 401, JSON.stringify([b, p])); assert.equal(calls.length, 0);
    [stt, jj] = await send({ ...b, passcode: p }, TGENV);
    assert.equal(stt, 401); assert.equal(calls.length, 0);
  }
}
// mixed: Telegram from browser, Discord from env => passcode required
[stt, jj] = await send({ ...good, passcode: undefined, destinations: TG }, DC);
assert.equal(stt, 401); assert.equal(calls.length, 0);
[stt, jj] = await send({ ...good, passcode: 'bad', destinations: TG }, DC);
assert.equal(stt, 401); assert.equal(calls.length, 0);
[stt, jj] = await send({ ...good, destinations: TG }, DC); // correct passcode
assert.equal(stt, 200); assert.deepEqual(calls.map((c) => c.url), [`https://api.telegram.org/bot${tok}/sendMessage`, 'https://discord.test/hook']);
// mixed per field: browser token + env chat id => env value used => passcode required
[stt, jj] = await send({ ...good, passcode: undefined, destinations: { telegramToken: tok } }, { TELEGRAM_CHAT_ID: '123' });
assert.equal(stt, 401); assert.equal(calls.length, 0);
// env-only with correct passcode succeeds
[stt, jj] = await send(good, { ...TGENV, ...DC });
assert.equal(stt, 200); assert.equal(calls.length, 2);
// ACCESS_PASSCODE unset + env room => 500 (fail closed), even if a passcode is sent
[stt, jj] = await send(good, { ...DC, ACCESS_PASSCODE: undefined });
assert.equal(stt, 500); assert.match(jj.error, /ACCESS_PASSCODE/); assert.equal(calls.length, 0);
[stt, jj] = await send({ ...good, destinations: TG }, { ...DC, ACCESS_PASSCODE: undefined });
assert.equal(stt, 500); assert.equal(calls.length, 0);
// ACCESS_PASSCODE unset + browser-only => succeeds
[stt, jj] = await send({ ...good, passcode: undefined, destinations: { ...TG, ...DCB } }, { ACCESS_PASSCODE: undefined });
assert.equal(stt, 200); assert.equal(calls.length, 2);
// a room skipped for no config never forces the passcode: Discord from browser, Telegram has no config anywhere
[stt, jj] = await send({ ...good, passcode: undefined, destinations: DCB }, { ACCESS_PASSCODE: undefined });
assert.equal(stt, 200); assert.deepEqual(jj.telegram, { skipped: true }); assert.deepEqual(calls.map((c) => c.url), [hook]);
// ...while a room resolved from env does force it (Telegram skipped, Discord from env)
[stt, jj] = await send({ ...good, passcode: undefined }, DC);
assert.equal(stt, 401);
// no config at all, no passcode: config error (400), not 401/500
[stt, jj] = await send({ ...good, passcode: undefined }, { ACCESS_PASSCODE: undefined });
assert.equal(stt, 400); assert.match(jj.error, /อย่างน้อย 1 ห้อง/);
// validation of browser destinations still applies without passcode
[stt, jj] = await send({ ...good, passcode: undefined, destinations: { discordWebhook: 'https://evil.example/api/webhooks/1/a' } }, {});
assert.equal(stt, 400); assert.equal(calls.length, 0);

// --- plain text: anything that is not a trade piece/line is sent as typed to every configured room ---
const PLAIN = ['ปิดครึ่งที่ 55', 'เลื่อน sl มาที่ 45', 'move sl to 45', '🔥🚀 ok', 'hello', '47', 'ok 5', 'sl', '@everyone ปิดครึ่ง', 'ปิดครึ่ง\nเดี๋ยวกลับมา'];
for (const t of PLAIN) {
  [stt, jj] = await send({ text: t }, { ...TGENV, ...DC });
  assert.equal(stt, 200, t);
  assert.deepEqual(calls.map((c) => c.url), ['https://api.telegram.org/botTOK/sendMessage', 'https://discord.test/hook'], t);
  assert.equal(calls[0].body.text, t); // unmodified: no header, no date
  assert.equal(calls[1].body.content, '```\n' + t + '\n```');
  assert.deepEqual(calls[1].body.allowed_mentions, { parse: [] });
  assert.equal(jj.plain, true); assert.equal(jj.context, undefined);
  assert.equal(jj.telegram.ok, true); assert.equal(jj.discord.ok, true);
}
// surrounding whitespace is trimmed, code fences are neutralised for Discord only
[stt, jj] = await send({ text: '  ปิดครึ่ง ```x``` \n' }, { ...TGENV, ...DC });
assert.equal(calls[0].body.text, 'ปิดครึ่ง ```x```');
assert.equal(calls[1].body.content, "```\nปิดครึ่ง '''x'''\n```");
// the symbol field and the button do not turn free text into a trade message; a stale/garbage context is ignored
[stt, jj] = await send({ text: 'ปิดครึ่งที่ 55', symbol: 'XAUUSD', side: 'BUY', context: 'garbage' }, { ...TGENV, ...DC });
assert.equal(stt, 200); assert.equal(calls[0].body.text, 'ปิดครึ่งที่ 55'); assert.equal(jj.context, undefined);
// mixed: a trade piece, then free text, then another piece: free text never touches the order context
[stt, jj] = await send({ text: 'b 47' }, DC);
const order = jj.context;
assert.deepEqual(order, { symbol: null, side: 'BUY', entry: 47, add: [], sl: null, tp: null });
[stt, jj] = await send({ text: 'ปิดครึ่งที่ 55', context: order }, DC);
assert.equal(stt, 200); assert.equal(jj.context, undefined); assert.equal(jj.plain, true);
[stt, jj] = await send({ text: 'เติม 45', context: order }, DC); // the client still holds the same order
assert.equal(stt, 200); assert.deepEqual(jj.context, { ...order, add: [45] });
// a rule violation on a trade-looking text sends nothing (likely a typo): buy with SL above entry
[stt, jj] = await send({ text: 'b 47 sl 50' }, { ...TGENV, ...DC });
assert.equal(stt, 400); assert.match(jj.error, /SL/); assert.equal(calls.length, 0);
// empty / whitespace-only
for (const t of ['', '   ', '\n \n\t']) {
  [stt, jj] = await send({ text: t }, { ...TGENV, ...DC });
  assert.equal(stt, 400, JSON.stringify(t)); assert.match(jj.error, /ว่าง/); assert.equal(calls.length, 0);
}
// length cap: 1992 with Discord configured (2000 minus the 8-char code block), 4096 for Telegram only; over the cap is rejected, never truncated
[stt, jj] = await send({ text: 'ก'.repeat(1992) }, { ...TGENV, ...DC });
assert.equal(stt, 200); assert.equal(calls[1].body.content.length, 2000);
[stt, jj] = await send({ text: 'ก'.repeat(1993) }, { ...TGENV, ...DC });
assert.equal(stt, 400); assert.match(jj.error, /ยาวเกินไป/); assert.match(jj.error, /1992/); assert.equal(calls.length, 0);
[stt, jj] = await send({ text: 'ก'.repeat(4096) }, TGENV);
assert.equal(stt, 200); assert.equal(calls[0].body.text.length, 4096);
[stt, jj] = await send({ text: 'ก'.repeat(4097) }, TGENV);
assert.equal(stt, 400); assert.match(jj.error, /4096/); assert.equal(calls.length, 0);
[stt, jj] = await send({ text: 'ก'.repeat(1993), destinations: { telegramToken: tok, telegramChatId: '555' } }, {}); // browser Telegram only
assert.equal(stt, 200);
// passcode rules are unchanged for plain text
for (const p of [undefined, '', 'bad']) {
  [stt, jj] = await send({ text: 'ปิดครึ่ง', passcode: p }, { ...TGENV, ...DC });
  assert.equal(stt, 401); assert.equal(calls.length, 0);
}
[stt, jj] = await send({ text: 'ปิดครึ่ง', passcode: undefined, destinations: { ...TG, ...DCB } }, {}); // browser-only rooms need no passcode
assert.equal(stt, 200); assert.deepEqual(calls.map((c) => c.url), [`https://api.telegram.org/bot${tok}/sendMessage`, hook]);
[stt, jj] = await send({ text: 'ปิดครึ่ง', passcode: undefined }, DC);
assert.equal(stt, 401); assert.equal(calls.length, 0);
[stt, jj] = await send({ text: 'ปิดครึ่ง' }, { ...DC, ACCESS_PASSCODE: undefined });
assert.equal(stt, 500); assert.equal(calls.length, 0);
// optional rooms, no rooms, bad destinations, per-room failures: same behaviour as trade messages
[stt, jj] = await send({ text: 'ปิดครึ่ง' }, DC);
assert.equal(stt, 200); assert.deepEqual(jj.telegram, { skipped: true }); assert.deepEqual(calls.map((c) => c.url), ['https://discord.test/hook']);
[stt, jj] = await send({ text: 'ปิดครึ่ง' }, TGENV);
assert.equal(stt, 200); assert.deepEqual(jj.discord, { skipped: true });
[stt, jj] = await send({ text: 'ปิดครึ่ง' }, {});
assert.equal(stt, 400); assert.match(jj.error, /อย่างน้อย 1 ห้อง/); assert.equal(calls.length, 0);
[stt, jj] = await send({ text: 'ปิดครึ่ง', destinations: { telegramToken: tok } }, DC);
assert.equal(stt, 400); assert.match(jj.error, /chat id/); assert.equal(calls.length, 0);
[stt, jj] = await send({ text: 'ปิดครึ่ง', destinations: { discordWebhook: 'https://evil.example/api/webhooks/1/a' } }, DC);
assert.equal(stt, 400); assert.equal(calls.length, 0);
globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response('', { status: url.includes('telegram') ? 500 : 200 }); };
[stt, jj] = await send({ text: 'ปิดครึ่ง' }, { ...TGENV, ...DC });
assert.equal(stt, 502); assert.equal(jj.telegram.ok, false); assert.equal(jj.discord.ok, true); assert.equal(jj.plain, true);
globalThis.fetch = realFetch;
console.log('plain text ok');

// --- diagnostics: thrown fetch vs API error replies; pasted-value normalization; no secrets in output ---
const ZW = '\u200B', BOM = '\uFEFF';
const SECRET_TOK = '987654321:' + 'Zz9_-'.repeat(7); // 35 chars after ':'
const SECRET_HOOK = 'https://discord.com/api/webhooks/111222333/SECRETwebhookTOKEN_x-9';
const mockFetch = (fn) => { globalThis.fetch = async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return fn(url, init); }; };
const jsonRes = (status, o) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
const noSecret = (o) => { const t = JSON.stringify(o); for (const x of [SECRET_TOK, '987654321', 'SECRETwebhookTOKEN', '111222333', 'api.telegram.org', 'discord.com']) assert.ok(!t.includes(x), 'leaked ' + x + ' in ' + t); };
const TGD = { telegramToken: SECRET_TOK, telegramChatId: '555' };
const send2 = async (b) => { calls.length = 0; const x = await onRequestPost({ request: new Request('http://x/api/send', { method: 'POST', body: JSON.stringify({ symbol: 'XAUUSD', text: 'b 47', ...b }) }), env: { ACCESS_PASSCODE: 'pw' }, now: NOW }); return [x.status, await x.json()]; };
// the Workers runtime throws on redirect:'error' before any request; never use it
mockFetch(() => new Response('{}'));
await send2({ destinations: TGD });
assert.notEqual(calls[0].init.redirect, 'error');
assert.equal(calls[0].init.redirect, 'manual');
// thrown fetch => distinct label (error name), no URL/token, even when the message contains them
mockFetch(() => { throw new TypeError(`Fetch failed for https://api.telegram.org/bot${SECRET_TOK}/sendMessage`); });
[stt, jj] = await send2({ destinations: TGD });
assert.equal(stt, 502); assert.deepEqual(jj.telegram.ok, false); assert.equal(jj.telegram.error, 'network'); assert.equal(jj.telegram.detail, 'TypeError');
assert.match(jj.telegram.hint, /TypeError/); noSecret(jj);
mockFetch(() => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }); });
[stt, jj] = await send2({ destinations: TGD });
assert.equal(jj.telegram.detail, 'timeout'); assert.match(jj.telegram.hint, /timeout/); noSecret(jj);
mockFetch(() => { throw Object.assign(new Error('x'), { name: 'Bad Name!' }); });
[stt, jj] = await send2({ destinations: TGD });
assert.equal(jj.telegram.detail, 'Error');
// Telegram API errors keep Telegram's description + Thai hint
const tgErr = async (status, description) => { mockFetch(() => jsonRes(status, { ok: false, error_code: status, description })); return (await send2({ destinations: TGD }))[1].telegram; };
let e = await tgErr(401, 'Unauthorized');
assert.equal(e.ok, false); assert.equal(e.error, 'HTTP 401'); assert.equal(e.description, 'Unauthorized'); assert.match(e.hint, /token/);
e = await tgErr(400, 'Bad Request: chat not found');
assert.equal(e.error, 'HTTP 400'); assert.equal(e.description, 'Bad Request: chat not found'); assert.match(e.hint, /chat id/); assert.match(e.hint, /Start/);
e = await tgErr(403, 'Forbidden: bot was blocked by the user'); assert.match(e.hint, /บล็อก/);
e = await tgErr(403, "Forbidden: bot can't initiate conversation with a user"); assert.match(e.hint, /Start/);
e = await tgErr(400, 'Bad Request: have no rights to send a message'); assert.match(e.hint, /สิทธิ์/);
e = await tgErr(400, 'Bad Request: not enough rights to send text messages to the chat'); assert.match(e.hint, /สิทธิ์/);
e = await tgErr(403, 'Forbidden: bot is not a member of the channel chat'); assert.match(e.hint, /เพิ่มบอท/);
e = await tgErr(404, 'Not Found'); assert.match(e.hint, /token/);
e = await tgErr(429, 'Too Many Requests: retry after 5'); assert.match(e.hint, /รอ/);
// a reply that echoes secrets is scrubbed
e = await tgErr(400, `Bad Request: bad ${SECRET_TOK} at https://api.telegram.org/bot${SECRET_TOK}/x`);
noSecret(e); assert.ok(e.description.includes('***'));
// non-JSON error body: status only
mockFetch(() => new Response('<html>oops</html>', { status: 502 }));
[stt, jj] = await send2({ destinations: TGD });
assert.equal(jj.telegram.error, 'HTTP 502'); assert.equal(jj.telegram.description, undefined);
// redirect reply is reported, not followed
mockFetch(() => new Response('', { status: 302, headers: { location: 'https://evil.example/' } }));
[stt, jj] = await send2({ destinations: TGD });
assert.equal(jj.telegram.error, 'HTTP 302'); assert.match(jj.telegram.hint, /redirect/);
// Discord: status + Discord's message
mockFetch(() => jsonRes(404, { message: 'Unknown Webhook', code: 10015 }));
[stt, jj] = await send2({ destinations: { discordWebhook: SECRET_HOOK } });
assert.equal(stt, 502); assert.equal(jj.discord.error, 'HTTP 404'); assert.equal(jj.discord.description, 'Unknown Webhook'); assert.match(jj.discord.hint, /webhook/i);
assert.deepEqual(jj.telegram, { skipped: true }); noSecret(jj);
mockFetch(() => { throw new TypeError(`bad ${SECRET_HOOK}`); });
[stt, jj] = await send2({ destinations: { discordWebhook: SECRET_HOOK } });
assert.equal(jj.discord.error, 'network'); assert.equal(jj.discord.detail, 'TypeError'); noSecret(jj);
mockFetch(() => jsonRes(429, { message: `limited ${SECRET_HOOK}`, retry_after: 1 }));
[stt, jj] = await send2({ destinations: { discordWebhook: SECRET_HOOK } });
assert.equal(jj.discord.error, 'HTTP 429'); noSecret(jj);
// one room failing does not hide the other room's result
mockFetch((url) => (url.includes('telegram') ? jsonRes(401, { ok: false, description: 'Unauthorized' }) : new Response('{}')));
[stt, jj] = await send2({ destinations: { ...TGD, discordWebhook: SECRET_HOOK } });
assert.equal(stt, 502); assert.equal(jj.telegram.description, 'Unauthorized'); assert.equal(jj.discord.ok, true); noSecret(jj);
// validation errors name the field and never echo the value
for (const [d, re] of [
  [{ telegramToken: 'abc' + SECRET_TOK + ' extra words' }, /bot token/],
  [{ telegramToken: SECRET_TOK + ' -1001234567' }, /bot token/],
  [{ telegramToken: '12345:short' }, /bot token/],
  [{ telegramChatId: 'not a chat id!' }, /chat id/],
  [{ telegramChatId: 'https://t.me/+AbCdEfGhIjK' }, /chat id/],
  [{ telegramChatId: 'https://t.me/joinchat/AAAAAAAA' }, /chat id/],
  [{ discordWebhook: 'https://discord.com/api/webhooks/1/' }, /webhook/],
  [{ discordWebhook: 'hello' }, /webhook/],
]) {
  calls.length = 0;
  [stt, jj] = await send2({ destinations: d });
  assert.equal(stt, 400, JSON.stringify(d)); assert.match(jj.error, re); assert.equal(calls.length, 0);
  for (const v of Object.values(d)) assert.ok(!jj.error.includes(v), 'echoed value');
}
// normalization of pasted values (pure functions)
const plain = '123456789:' + 'A'.repeat(35);
for (const v of [plain, `  ${plain}\n`, `\n\t${plain}\r\n`, `"${plain}"`, `'${plain}'`, `“${plain}”`, `\`${plain}\``, `<${plain}>`, ZW + plain + ZW, BOM + plain, plain.slice(0, 6) + ZW + plain.slice(6),
  'bot' + plain, 'BOT' + plain, ` "bot${plain}" `, `https://api.telegram.org/bot${plain}/getMe`, `api.telegram.org/bot${plain}/sendMessage?x=1`, `https://api.telegram.org/bot${plain}/`, plain + ','])
  assert.equal(normToken(v), plain, JSON.stringify(v));
assert.equal(normToken(undefined), ''); assert.equal(normToken(5), ''); assert.equal(normToken('   '), '');
for (const [v, want] of [['-100123456789', '-100123456789'], ['  -1001234567890\n', '-1001234567890'], ['"-100123"', '-100123'], [ZW + '123' + ZW, '123'], ['- 100 123 456', '-100123456'],
  ['\u2212100123', '-100123'], ['−1001234', '-1001234'], ['@mychannel', '@mychannel'], [' @mychannel ', '@mychannel'], ['mychannel', '@mychannel'],
  ['https://t.me/mychannel', '@mychannel'], ['t.me/mychannel/', '@mychannel'], ['https://t.me/mychannel/15', '@mychannel'], ['https://t.me/c/1234567890/5', '-1001234567890'], ['https://telegram.me/mychannel', '@mychannel']])
  assert.equal(normChat(v), want, JSON.stringify(v));
assert.equal(normHook(` "${hook}" `), hook);
assert.equal(normHook(`${hook}/`), hook);
assert.equal(normHook(hook.slice(0, 30) + '\n' + hook.slice(30)), hook);
assert.equal(normHook(ZW + hook + BOM), hook);
assert.equal(normHook('discord.com/api/webhooks/123456/abc_DEF-1'), hook);
// ...and end to end: pasted values are cleaned before sending
mockFetch(() => new Response('{}'));
[stt, jj] = await send2({ destinations: { telegramToken: ` "bot${SECRET_TOK}"\n`, telegramChatId: ' https://t.me/c/1234567890/9 ', discordWebhook: `\n${SECRET_HOOK}/?wait=true ` } });
assert.equal(stt, 200);
assert.equal(calls[0].url, `https://api.telegram.org/bot${SECRET_TOK}/sendMessage`);
assert.equal(calls[0].body.chat_id, '-1001234567890');
assert.equal(calls[1].url, SECRET_HOOK);
// env values are cleaned too, and cannot alter the URL path
calls.length = 0;
await onRequestPost({ request: new Request('http://x/api/send', { method: 'POST', body: JSON.stringify({ passcode: 'pw', symbol: 'XAUUSD', text: 'b 47' }) }), env: { ACCESS_PASSCODE: 'pw', TELEGRAM_BOT_TOKEN: `bot${SECRET_TOK}\n`, TELEGRAM_CHAT_ID: ' 123 \n' }, now: NOW });
assert.equal(calls[0].url, `https://api.telegram.org/bot${SECRET_TOK}/sendMessage`); assert.equal(calls[0].body.chat_id, '123');
calls.length = 0;
await onRequestPost({ request: new Request('http://x/api/send', { method: 'POST', body: JSON.stringify({ passcode: 'pw', symbol: 'XAUUSD', text: 'b 47' }) }), env: { ACCESS_PASSCODE: 'pw', TELEGRAM_BOT_TOKEN: 'a/../b?x#', TELEGRAM_CHAT_ID: '1' }, now: NOW });
assert.equal(calls[0].url, 'https://api.telegram.org/bota%2F..%2Fb%3Fx%23/sendMessage');
console.log('diagnostics ok');
console.log('all tests passed');
