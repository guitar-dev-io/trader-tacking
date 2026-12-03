import assert from 'node:assert/strict';
import { onRequestPost, parseQuick } from '../functions/api/send.js';

const env = { ACCESS_PASSCODE: 'pw', TELEGRAM_BOT_TOKEN: 'TOK', TELEGRAM_CHAT_ID: '123', DISCORD_WEBHOOK_URL: 'https://discord.test/hook' };
const calls = [];
globalThis.fetch = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return new Response('{}', { status: 200 }); };
const req = (b) => ({ request: new Request('http://x/api/send', { method: 'POST', body: JSON.stringify(b) }), env });
const good = { passcode: 'pw', symbol: 'xauusd', side: 'BUY', entry: '2300.5', sl: '2295', tp: '2310', note: 'test' };

let r = await onRequestPost(req(good));
assert.equal(r.status, 200);
assert.deepEqual(calls.map((c) => c.url), ['https://api.telegram.org/botTOK/sendMessage', 'https://discord.test/hook']);
assert.match(calls[0].body.text, /BUY XAUUSD\nEntry: 2300.5\nSL: 2295\nTP: 2310\nNote: test/);
assert.equal(calls[0].body.chat_id, '123');
console.log(calls[0].body.text);

calls.length = 0;
assert.equal((await onRequestPost(req({ ...good, passcode: 'bad' }))).status, 401);
assert.equal((await onRequestPost(req({ ...good, sl: '2400' }))).status, 400);
assert.equal((await onRequestPost({ ...req(good), env: {} })).status, 500);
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
assert.equal(r.status, 502);
j = await r.json();
assert.deepEqual(j.telegram, { ok: false, error: 'not configured' }); assert.equal(j.discord.ok, true);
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

// --- quick single-field parser ---
assert.deepEqual(parseQuick('XAUUSD buy 2350 sl 2340 tp 2370').value, { symbol: 'XAUUSD', side: 'BUY', entry: 2350, sl: 2340, tp: 2370 });
assert.deepEqual(parseQuick('SL: 1.0900 sell eurusd @1.0850').value, { symbol: 'EURUSD', side: 'SELL', entry: 1.085, sl: 1.09, tp: null });
assert.deepEqual(parseQuick('ซื้อ btcusd เข้า 60000 sl59000').value, { symbol: 'BTCUSD', side: 'BUY', entry: 60000, sl: 59000, tp: null });
assert.equal(parseQuick('xauusd 2350 sl 2340').value.side, null);
assert.match(parseQuick('xauusd buy 2350').error, /SL/);
assert.ok(parseQuick('hello world !!!').error);
assert.ok(parseQuick('').error);
assert.ok(parseQuick('xauusd buy sell 2350 sl 2340').error);
const qs = async (b) => { calls.length = 0; const x = await onRequestPost(req({ passcode: 'pw', ...b })); return [x.status, (await x.json())]; };
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2340 tp 2370' }))[0], 200);
assert.match(calls[0].body.text, /BUY XAUUSD\nEntry: 2350\nSL: 2340\nTP: 2370/);
assert.equal((await qs({ text: 'xauusd 2350 sl 2360', side: 'SELL' }))[0], 200);
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2360' }))[0], 400); // wrong-side SL
assert.equal((await qs({ text: 'xauusd sell 2350 sl 2340' }))[0], 400);
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2340 tp 2300' }))[0], 400); // wrong-side TP
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2340', side: 'SELL' }))[0], 400); // text/button side conflict
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2340', side: 'BUY' }))[0], 200);
calls.length = 0;
assert.equal((await qs({ text: 'xauusd 2350 sl 2340' }))[0], 400); // no side anywhere
assert.equal((await qs({ text: 'xauusd buy 2350' }))[0], 400); // missing SL
assert.equal((await qs({ text: 'garbage !!!' }))[0], 400);
assert.equal(calls.length, 0);
// text + browser destinations
calls.length = 0;
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2340', destinations: { discordWebhook: hook } }))[0], 200);
assert.ok(calls.some((c) => c.url === hook));
calls.length = 0;
assert.equal((await qs({ text: 'xauusd buy 2350 sl 2340', destinations: { discordWebhook: 'https://evil.example/api/webhooks/1/a' } }))[0], 400);
assert.equal(calls.length, 0);
assert.ok(parseQuick('xauusd buy 2,350 sl 2340').error); // thousands separator not accepted
console.log('quick parser ok');
console.log('all tests passed');
