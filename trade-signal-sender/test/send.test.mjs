import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/api/send.js';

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
const j = await r.json();
assert.equal(j.telegram.ok, false); assert.equal(j.discord.ok, true);
console.log('all tests passed');
