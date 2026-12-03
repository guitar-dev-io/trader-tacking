// Cloudflare Pages Function: POST /api/send
// Env: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, DISCORD_WEBHOOK_URL, ACCESS_PASSCODE
// Request may also carry body.destinations {telegramToken, telegramChatId, discordWebhook}; these override env per field.

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const num = (v) => {
  if (v === undefined || v === null || String(v).trim() === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : NaN
}

async function safeEqual(a, b) {
  const enc = new TextEncoder()
  const [x, y] = await Promise.all(
    [a, b].map(
      async (s) =>
        new Uint8Array(
          await crypto.subtle.digest('SHA-256', enc.encode(String(s))),
        ),
    ),
  )
  let d = 0
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i]
  return d === 0
}

// dd/mm/yyyy HH:mm in Asia/Bangkok
export function formatBangkok(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  )
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`
}
// Template (Telegram and Discord share the same text):
// 🟢 BUY XAUUSD / 📅 dd/mm/yyyy HH:mm / จุดเข้า / จุดเติม 1..n / SL / TP / Note
export function buildMessage(p) {
  const lines = [
    `${p.side === 'BUY' ? '🟢' : '🔴'} ${p.side} ${p.symbol}`,
    `📅 ${p.datetime}`,
    `จุดเข้า: ${p.entry}`,
  ]
  const add = p.add || []
  add.forEach((a, i) => lines.push(`จุดเติม ${i + 1}: ${a}`))
  lines.push(`SL: ${p.sl}`)
  if (p.tp !== null) lines.push(`TP: ${p.tp}`)
  if (p.note) lines.push(`Note: ${p.note}`)
  return lines.join('\n')
}

const QUICK_EXAMPLE = 'XAUUSD buy 2350 add 2345 2340 sl 2330 tp 2370'
const SIDE_KW = {
  buy: 'BUY',
  long: 'BUY',
  ซื้อ: 'BUY',
  sell: 'SELL',
  short: 'SELL',
  ขาย: 'SELL',
}
const FIELD_KW = {
  sl: 'sl',
  stop: 'sl',
  stoploss: 'sl',
  สต็อป: 'sl',
  สตอป: 'sl',
  tp: 'tp',
  target: 'tp',
  takeprofit: 'tp',
  ทีพี: 'tp',
  entry: 'entry',
  '@': 'entry',
  เข้า: 'entry',
  ราคาเข้า: 'entry',
  จุดเข้า: 'entry',
}
// add / averaging points: keyword followed by one or more numbers
const ADD_KW = new Set(['add', 'avg', 'averaging', 'เติม', 'จุดเติม'])
const MAX_ADD = 5
const NUM_RE = /^\d+(\.\d+)?$/
// Parses one line like "XAUUSD buy 2350 sl 2340 tp 2370" (order-tolerant, case-insensitive).
// Returns { value: {symbol, side|null, entry, add[], sl, tp|null} } or { error }. Side is optional here (buttons may supply it).
export function parseQuick(text) {
  const bad = { error: `อ่านไม่ออก ลองรูปแบบ: ${QUICK_EXAMPLE}` }
  if (typeof text !== 'string' || !text.trim() || text.length > 200) return bad
  const toks = text
    .toLowerCase()
    .replace(/[:=,]/g, ' ')
    .replace(/@/g, ' @ ')
    .split(/\s+/)
    .filter(Boolean)
  const out = { symbol: null, side: null, entry: null, add: [], sl: null, tp: null }
  for (let i = 0; i < toks.length; i++) {
    let t = toks[i]
    if (SIDE_KW[t]) {
      if (out.side && out.side !== SIDE_KW[t]) return bad
      out.side = SIDE_KW[t]
      continue
    }
    // keyword glued to number, e.g. sl2340
    const m = /^([a-z]+)(\d+(?:\.\d+)?)$/.exec(t)
    if (m && (FIELD_KW[m[1]] || ADD_KW.has(m[1]))) {
      toks.splice(i, 1, m[1], m[2])
      t = m[1]
    }
    const f = FIELD_KW[t]
    if (ADD_KW.has(t)) {
      let n = 0
      while (toks[i + 1] !== undefined && NUM_RE.test(toks[i + 1])) {
        out.add.push(Number(toks[++i]))
        n++
      }
      if (!n || out.add.length > MAX_ADD) return bad
    } else if (f) {
      const v = toks[i + 1]
      if (v === undefined || !NUM_RE.test(v) || out[f] !== null) return bad
      out[f] = Number(v)
      i++
    } else if (NUM_RE.test(t)) {
      if (out.entry !== null) return bad
      out.entry = Number(t)
    } else if (out.symbol === null && /^[a-z0-9._\/-]{1,20}$/.test(t)) {
      out.symbol = t.toUpperCase()
    } else return bad
  }
  if (!out.symbol) return { error: 'ไม่พบ Symbol ในข้อความ' }
  if (out.entry === null) return { error: 'ไม่พบราคาเข้า (Entry) ในข้อความ' }
  if (out.sl === null) return { error: 'ไม่พบ SL ในข้อความ (เช่น sl 2340)' }
  if (!(out.entry > 0) || !(out.sl > 0) || (out.tp !== null && !(out.tp > 0)))
    return bad
  return { value: out }
}
export function validate(b) {
  const symbol = String(b.symbol || '')
    .trim()
    .toUpperCase()
  const side = String(b.side || '').toUpperCase()
  const entry = num(b.entry),
    sl = num(b.sl),
    tp = num(b.tp)
  let addRaw = b.add
  if (addRaw === undefined || addRaw === null || addRaw === '') addRaw = []
  else if (typeof addRaw === 'string') addRaw = addRaw.split(/[\s,]+/).filter(Boolean)
  if (!Array.isArray(addRaw) || addRaw.length > MAX_ADD)
    return { error: 'จุดเติมไม่ถูกต้อง (ได้สูงสุด 5 จุด)' }
  const add = addRaw.map((x) => num(x))
  if (add.some((x) => x === null || Number.isNaN(x)))
    return { error: 'จุดเติมต้องเป็นตัวเลขมากกว่า 0' }
  const dt = String(b.datetime ?? '').trim()
  const note = String(b.note || '')
    .trim()
    .slice(0, 500)
  if (!/^[A-Z0-9._\/-]{1,20}$/.test(symbol))
    return { error: 'symbol ไม่ถูกต้อง' }
  if (side !== 'BUY' && side !== 'SELL')
    return { error: 'side ต้องเป็น BUY หรือ SELL' }
  if (entry === null || Number.isNaN(entry))
    return { error: 'entry ไม่ถูกต้อง' }
  if (sl === null || Number.isNaN(sl)) return { error: 'sl ไม่ถูกต้อง' }
  if (Number.isNaN(tp)) return { error: 'tp ไม่ถูกต้อง' }
  if (side === 'BUY' && sl >= entry)
    return { error: 'BUY: SL ต้องต่ำกว่า Entry' }
  if (side === 'SELL' && sl <= entry)
    return { error: 'SELL: SL ต้องสูงกว่า Entry' }
  if (
    tp !== null &&
    ((side === 'BUY' && tp <= entry) || (side === 'SELL' && tp >= entry))
  )
    return { error: 'TP อยู่ผิดฝั่งของ Entry' }
  for (const a of add) {
    const inside = side === 'BUY' ? a < entry && a > sl : a > entry && a < sl
    if (!inside) return { error: 'จุดเติมต้องอยู่ระหว่าง Entry กับ SL' }
  }
  if (new Set(add).size !== add.length) return { error: 'จุดเติมซ้ำกัน' }
  // nearest to entry first
  add.sort((x, y) => (side === 'BUY' ? y - x : x - y))
  if (dt && !/^(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])\/\d{4} ([01]\d|2[0-3]):[0-5]\d$/.test(dt))
    return { error: 'วันเวลาต้องเป็นรูปแบบ dd/mm/yyyy HH:mm' }
  return { value: { symbol, side, entry, add, sl, tp, note, datetime: dt } }
}

const str = (v) => (typeof v === 'string' ? v.trim() : '')
// Validates destinations supplied by the browser (untrusted). Empty fields are skipped (fall back to env).
export function validateDestinations(d) {
  if (d === undefined || d === null) return { value: {} }
  if (typeof d !== 'object' || Array.isArray(d))
    return { error: 'destinations ไม่ถูกต้อง' }
  const out = {}
  const token = str(d.telegramToken),
    chat = str(d.telegramChatId),
    hook = str(d.discordWebhook)
  if (token) {
    if (!/^\d{5,15}:[A-Za-z0-9_-]{30,50}$/.test(token))
      return { error: 'Telegram bot token ไม่ถูกต้อง' }
    out.telegramToken = token
  }
  if (chat) {
    if (!/^(-?\d{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/.test(chat))
      return { error: 'Telegram chat id ไม่ถูกต้อง' }
    out.telegramChatId = chat
  }
  if (hook) {
    let u
    try {
      u = new URL(hook)
    } catch {
      return { error: 'Discord webhook ไม่ถูกต้อง' }
    }
    const okHost =
      /^(discord|discordapp)\.com$/.test(u.hostname) ||
      /^(ptb|canary)\.discord\.com$/.test(u.hostname)
    if (
      u.protocol !== 'https:' ||
      !okHost ||
      u.port ||
      u.username ||
      u.password ||
      !/^\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(u.pathname)
    )
      return {
        error: 'Discord webhook ต้องเป็น https://discord.com/api/webhooks/...',
      }
    out.discordWebhook = u.origin + u.pathname
  }
  return { value: out }
}
async function post(url, body) {
  try {
    const r = await fetch(url, {
      method: 'POST',
      redirect: 'error',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    return r.ok ? { ok: true } : { ok: false, error: `HTTP ${r.status}` }
  } catch {
    return { ok: false, error: 'network' }
  }
}

// `now` is an optional clock override (used by tests)
export async function onRequestPost({ request, env, now }) {
  if (!env.ACCESS_PASSCODE)
    return json({ error: 'server ยังไม่ได้ตั้ง ACCESS_PASSCODE' }, 500)
  let body
  try {
    body = await request.json()
  } catch {
    return json({ error: 'JSON ไม่ถูกต้อง' }, 400)
  }
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return json({ error: 'JSON ไม่ถูกต้อง' }, 400)
  if (!(await safeEqual(body.passcode ?? '', env.ACCESS_PASSCODE)))
    return json({ error: 'passcode ไม่ถูกต้อง' }, 401)
  if (typeof body.text === 'string') {
    const q = parseQuick(body.text)
    if (q.error) return json({ error: q.error }, 400)
    const btn = String(body.side || '').toUpperCase()
    const btnSide = btn === 'BUY' || btn === 'SELL' ? btn : null
    if (q.value.side && btnSide && q.value.side !== btnSide)
      return json(
        {
          error: `ข้อความระบุ ${q.value.side} แต่กดปุ่ม ${btnSide} กรุณาตรวจสอบ`,
        },
        400,
      )
    const side = q.value.side || btnSide
    if (!side)
      return json(
        {
          error:
            'ไม่พบ BUY/SELL ในข้อความ (พิมพ์ buy/sell หรือกดปุ่ม BUY/SELL)',
        },
        400,
      )
    body = { ...body, ...q.value, side }
  }
  const v = validate(body)
  if (v.error) return json({ error: v.error }, 400)
  const d = validateDestinations(body.destinations)
  if (d.error) return json({ error: d.error }, 400)
  const token = d.value.telegramToken || env.TELEGRAM_BOT_TOKEN
  const chat = d.value.telegramChatId || env.TELEGRAM_CHAT_ID
  const hook = d.value.discordWebhook || env.DISCORD_WEBHOOK_URL
  const text = buildMessage({
    ...v.value,
    datetime: v.value.datetime || formatBangkok(now ?? new Date()),
  })

  const [telegram, discord] = await Promise.all([
    token && chat
      ? post(`https://api.telegram.org/bot${token}/sendMessage`, {
          chat_id: chat,
          text,
        })
      : { ok: false, error: 'not configured' },
    hook
      ? post(hook, {
          content: '```\n' + text.replace(/```/g, "'''") + '\n```',
          allowed_mentions: { parse: [] },
        })
      : { ok: false, error: 'not configured' },
  ])
  return json({ telegram, discord }, telegram.ok && discord.ok ? 200 : 502)
}
