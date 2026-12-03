// Cloudflare Pages Function: POST /api/send
// Env: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, DISCORD_WEBHOOK_URL, ACCESS_PASSCODE

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });

const num = (v) => {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : NaN;
};

async function safeEqual(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all(
    [a, b].map(async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(String(s)))))
  );
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

export function buildMessage(p) {
  const lines = [
    `${p.side === 'BUY' ? '🟢' : '🔴'} ${p.side} ${p.symbol}`,
    `Entry: ${p.entry}`,
    `SL: ${p.sl}`,
  ];
  if (p.tp !== null) lines.push(`TP: ${p.tp}`);
  if (p.note) lines.push(`Note: ${p.note}`);
  return lines.join('\n');
}

export function validate(b) {
  const symbol = String(b.symbol || '').trim().toUpperCase();
  const side = String(b.side || '').toUpperCase();
  const entry = num(b.entry), sl = num(b.sl), tp = num(b.tp);
  const note = String(b.note || '').trim().slice(0, 500);
  if (!/^[A-Z0-9._\/-]{1,20}$/.test(symbol)) return { error: 'symbol ไม่ถูกต้อง' };
  if (side !== 'BUY' && side !== 'SELL') return { error: 'side ต้องเป็น BUY หรือ SELL' };
  if (entry === null || Number.isNaN(entry)) return { error: 'entry ไม่ถูกต้อง' };
  if (sl === null || Number.isNaN(sl)) return { error: 'sl ไม่ถูกต้อง' };
  if (Number.isNaN(tp)) return { error: 'tp ไม่ถูกต้อง' };
  if (side === 'BUY' && sl >= entry) return { error: 'BUY: SL ต้องต่ำกว่า Entry' };
  if (side === 'SELL' && sl <= entry) return { error: 'SELL: SL ต้องสูงกว่า Entry' };
  if (tp !== null && ((side === 'BUY' && tp <= entry) || (side === 'SELL' && tp >= entry)))
    return { error: 'TP อยู่ผิดฝั่งของ Entry' };
  return { value: { symbol, side, entry, sl, tp, note } };
}

async function post(url, body) {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return r.ok ? { ok: true } : { ok: false, error: `HTTP ${r.status}` };
  } catch {
    return { ok: false, error: 'network' };
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.ACCESS_PASSCODE) return json({ error: 'server ยังไม่ได้ตั้ง ACCESS_PASSCODE' }, 500);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'JSON ไม่ถูกต้อง' }, 400); }
  if (!(await safeEqual(body.passcode ?? '', env.ACCESS_PASSCODE))) return json({ error: 'passcode ไม่ถูกต้อง' }, 401);
  const v = validate(body);
  if (v.error) return json({ error: v.error }, 400);
  const text = buildMessage(v.value);

  const [telegram, discord] = await Promise.all([
    env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID
      ? post(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, { chat_id: env.TELEGRAM_CHAT_ID, text })
      : { ok: false, error: 'not configured' },
    env.DISCORD_WEBHOOK_URL
      ? post(env.DISCORD_WEBHOOK_URL, { content: '```\n' + text.replace(/```/g, "'''") + '\n```', allowed_mentions: { parse: [] } })
      : { ok: false, error: 'not configured' },
  ]);
  return json({ telegram, discord }, telegram.ok && discord.ok ? 200 : 502);
}
