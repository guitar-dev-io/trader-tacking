// Cloudflare Pages Function: POST /api/send
// Env: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, DISCORD_WEBHOOK_URL, ACCESS_PASSCODE
// Request may also carry body.destinations {telegramToken, telegramChatId, discordWebhook}; these override env per field.
// ACCESS_PASSCODE is required only when a value used for sending comes from env (decided server-side from the resolved destinations).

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
// Template (Telegram and Discord share the same text). Every line except the date is optional:
// 🟢 BUY XAUUSD / 📅 dd/mm/yyyy HH:mm / จุดเข้า / จุดเติม 1..n / SL / TP / Note
const headerLine = (p) =>
  [p.side ? (p.side === 'BUY' ? '🟢 BUY' : '🔴 SELL') : '', p.symbol || ''].filter(Boolean).join(' ')
// lines = already formatted body lines. Header is omitted when neither side nor symbol is known.
const frame = (p, datetime, lines) =>
  [headerLine(p), `📅 ${datetime}`, ...lines].filter(Boolean).join('\n')
export function buildMessage(p) {
  const lines = []
  if (p.entry !== null && p.entry !== undefined) lines.push(`จุดเข้า: ${p.entry}`)
  ;(p.add || []).forEach((a, i) => lines.push(`จุดเติม ${i + 1}: ${a}`))
  if (p.sl !== null && p.sl !== undefined) lines.push(`SL: ${p.sl}`)
  if (p.tp !== null && p.tp !== undefined) lines.push(`TP: ${p.tp}`)
  if (p.note) lines.push(`Note: ${p.note}`)
  return frame(p, p.datetime, lines)
}

const SIDE_KW = {
  buy: 'BUY',
  long: 'BUY',
  ซื้อ: 'BUY',
  b: 'BUY',
  sell: 'SELL',
  short: 'SELL',
  ขาย: 'SELL',
  s: 'SELL',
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
const SYMBOL_RE = /^[A-Z0-9._\/-]{1,20}$/
// a symbol word inside free text must look like a ticker (starts with a letter, 3+ chars) so that short words are not taken as one
const WORD_SYMBOL_RE = /^[a-z][a-z0-9._\/-]{2,19}$/
// Parses one line like "XAUUSD buy 2350 sl 2340 tp 2370" (order-tolerant, case-insensitive). Every part is optional.
// Returns null when the line is not a trade line (=> plain text), else { value: {symbol|null, side|null, entry|null, add[], sl|null, tp|null},
// strong } where strong = the line contains a side/sl/tp/add/entry keyword (a bare "word 5" is not strong).
export function parseQuick(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 200) return null
  const toks = text
    .toLowerCase()
    .replace(/[:=,]/g, ' ')
    .replace(/@/g, ' @ ')
    .split(/\s+/)
    .filter(Boolean)
  const out = { symbol: null, side: null, entry: null, add: [], sl: null, tp: null }
  let strong = false
  for (let i = 0; i < toks.length; i++) {
    let t = toks[i]
    // keyword glued to number, e.g. sl2340, b47
    const m = /^([a-z]+)(\d+(?:\.\d+)?)$/.exec(t)
    if (m && (FIELD_KW[m[1]] || ADD_KW.has(m[1]) || SIDE_KW[m[1]])) {
      toks.splice(i, 1, m[1], m[2])
      t = m[1]
    }
    if (SIDE_KW[t]) {
      if (out.side && out.side !== SIDE_KW[t]) return null
      out.side = SIDE_KW[t]
      strong = true
      continue
    }
    const f = FIELD_KW[t]
    if (ADD_KW.has(t)) {
      strong = true
      let n = 0
      while (toks[i + 1] !== undefined && NUM_RE.test(toks[i + 1])) {
        out.add.push(Number(toks[++i]))
        n++
      }
      if (!n || out.add.length > MAX_ADD) return null
    } else if (f) {
      strong = true
      const v = toks[i + 1]
      if (v === undefined || !NUM_RE.test(v) || out[f] !== null) return null
      out[f] = Number(v)
      i++
    } else if (NUM_RE.test(t)) {
      if (out.entry !== null) return null
      out.entry = Number(t)
    } else if (out.symbol === null && WORD_SYMBOL_RE.test(t)) {
      out.symbol = t.toUpperCase()
    } else return null
  }
  // a lone symbol word ("hello") carries no trade information
  if (out.side === null && out.entry === null && out.sl === null && out.tp === null && !out.add.length) return null
  return { value: out, strong }
}
// ---- short single-piece messages: "b 47", "b", "เติม 45", "sl 40", "tp 60" ----
// The server is stateless: the client sends the current order as body.context and gets the updated one back.
// Every part of an order is optional (symbol, side, entry, add, sl, tp).
const PIECE_SIDE = { b: 'BUY', buy: 'BUY', ซื้อ: 'BUY', s: 'SELL', sell: 'SELL', ขาย: 'SELL' }
const PIECE_FIELD = { sl: 'sl', สต็อป: 'sl', สตอป: 'sl', tp: 'tp', ทีพี: 'tp' }
const PIECE_ADD = new Set(['add', 'เติม', 'จุดเติม'])
const blankCtx = () => ({ symbol: null, side: null, entry: null, add: [], sl: null, tp: null })
// Returns null when text is not a short piece, else { kind: 'entry'|'side'|'add'|'sl'|'tp', side?, symbol?, prices[] }
export function parsePiece(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 200) return null
  const toks = text
    .toLowerCase()
    .replace(/[:=,]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  const g = /^([\p{L}\p{M}]+)(\d+(?:\.\d+)?)$/u.exec(toks[0] || '')
  if (g && (PIECE_SIDE[g[1]] || PIECE_FIELD[g[1]] || PIECE_ADD.has(g[1]))) toks.splice(0, 1, g[1], g[2])
  const [kw, ...rest] = toks
  const nums = (a) => a.length > 0 && a.every((x) => NUM_RE.test(x))
  if (PIECE_SIDE[kw]) {
    if (rest.length === 0) return { kind: 'side', side: PIECE_SIDE[kw], symbol: null, prices: [] }
    if (rest.length === 1 && nums(rest))
      return { kind: 'entry', side: PIECE_SIDE[kw], symbol: null, prices: [Number(rest[0])] }
    if (rest.length === 2 && nums(rest.slice(1)) && /^[a-z][a-z0-9._\/-]{0,19}$/.test(rest[0]))
      return { kind: 'entry', side: PIECE_SIDE[kw], symbol: rest[0].toUpperCase(), prices: [Number(rest[1])] }
    return null
  }
  if (PIECE_ADD.has(kw) && nums(rest)) return { kind: 'add', prices: rest.map(Number) }
  if (PIECE_FIELD[kw] && rest.length === 1 && nums(rest))
    return { kind: PIECE_FIELD[kw], prices: [Number(rest[0])] }
  return null
}
// Validates the order context sent by the client (untrusted). null/undefined => no order. Missing symbol/side/entry are fine.
export function validateContext(c) {
  if (c === undefined || c === null) return { value: null }
  const bad = { error: 'context ไม่ถูกต้อง (กด "ออเดอร์ใหม่" แล้วส่งใหม่อีกครั้ง)' }
  if (typeof c !== 'object' || Array.isArray(c)) return bad
  const empty = (v) => v === undefined || v === null || v === ''
  const side = empty(c.side) ? null : String(c.side).toUpperCase()
  const symbol = empty(c.symbol) ? null : String(c.symbol).toUpperCase()
  const entry = num(c.entry)
  const sl = num(c.sl),
    tp = num(c.tp)
  const addRaw = c.add === undefined || c.add === null ? [] : c.add
  if (!Array.isArray(addRaw) || addRaw.length > MAX_ADD) return bad
  const add = addRaw.map((x) => num(x))
  if (
    (side !== null && side !== 'BUY' && side !== 'SELL') ||
    (symbol !== null && !SYMBOL_RE.test(symbol)) ||
    add.some((x) => !x) ||
    Number.isNaN(entry) ||
    Number.isNaN(sl) ||
    Number.isNaN(tp)
  )
    return bad
  return { value: { symbol, side, entry, add, sl, tp } }
}
// ctx: validated context or null. Returns { error } or { context, lines[] } (lines = message body after the header/date lines).
// A side rule is checked only when both values it compares are known (earlier pieces count through ctx).
export function applyPiece(piece, ctx) {
  if (piece.kind === 'entry') {
    const entry = piece.prices[0]
    if (!(entry > 0)) return { error: 'ราคาต้องมากกว่า 0' }
    return {
      context: { ...blankCtx(), symbol: piece.symbol || null, side: piece.side, entry },
      lines: [`จุดเข้า: ${entry}`],
    }
  }
  if (piece.kind === 'side') return { context: { ...blankCtx(), side: piece.side }, lines: [] }
  const base = ctx || blankCtx()
  const side = base.side
  const buy = side === 'BUY'
  const known = (v) => v !== null && v !== undefined
  const next = { ...base, add: [...base.add] }
  const lines = []
  for (const p of piece.prices) {
    if (!(p > 0)) return { error: 'ราคาต้องมากกว่า 0' }
    if (piece.kind === 'add') {
      if (side && known(base.entry) && !(buy ? p < base.entry : p > base.entry))
        return { error: `${side}: จุดเติมต้อง${buy ? 'ต่ำกว่า' : 'สูงกว่า'} Entry (${base.entry})` }
      if (side && known(next.sl) && !(buy ? p > next.sl : p < next.sl))
        return { error: `จุดเติมต้องอยู่ก่อนถึง SL (${next.sl}) และอยู่ถัดจาก Entry` }
      if (next.add.includes(p)) return { error: 'จุดเติมซ้ำกัน' }
      if (next.add.length >= MAX_ADD) return { error: 'จุดเติมได้สูงสุด 5 จุด' }
      next.add.push(p)
      lines.push(`จุดเติม ${next.add.length}: ${p}`)
    } else if (piece.kind === 'sl') {
      if (side && known(base.entry) && (buy ? p >= base.entry : p <= base.entry))
        return { error: `${side}: SL ต้อง${buy ? 'ต่ำกว่า' : 'สูงกว่า'} Entry (${base.entry})` }
      if (side && next.add.some((a) => (buy ? a <= p : a >= p)))
        return { error: 'SL ต้องอยู่เลยจุดเติมทุกจุด' }
      lines.push(`${known(base.sl) ? 'SL ใหม่' : 'SL'}: ${p}`)
      next.sl = p
    } else {
      if (side && known(base.entry) && (buy ? p <= base.entry : p >= base.entry))
        return { error: `${side}: TP ต้อง${buy ? 'สูงกว่า' : 'ต่ำกว่า'} Entry (${base.entry})` }
      lines.push(`${known(base.tp) ? 'TP ใหม่' : 'TP'}: ${p}`)
      next.tp = p
    }
  }
  return { context: next, lines }
}
// Multi-line text, one piece per line. Returns { plain: true } when any line is not a piece (the whole text is then free text),
// { error } for a rule violation, or { context } (all lines applied in order).
export function applyLines(lines) {
  const pieces = lines.map(parsePiece)
  if (pieces.some((p) => !p)) return { plain: true }
  let ctx = null
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i]
    if (i > 0 && (piece.kind === 'entry' || piece.kind === 'side'))
      return { error: `บรรทัดที่ ${i + 1}: จุดเข้า/ทิศทาง (b, s) มีได้เฉพาะบรรทัดแรก` }
    const a = applyPiece(piece, ctx)
    if (a.error) return { error: `บรรทัดที่ ${i + 1}: ${a.error}` }
    ctx = a.context
  }
  if (ctx.side) ctx.add.sort((x, y) => (ctx.side === 'BUY' ? y - x : x - y)) // nearest to entry first, as in the full template
  return { context: ctx }
}
// Full-form / full-line validation. Everything except side (when given) is optional; side rules apply only to known values.
export function validate(b) {
  const symbol = String(b.symbol || '')
    .trim()
    .toUpperCase()
  const sideRaw = String(b.side || '').toUpperCase()
  const side = sideRaw === '' ? null : sideRaw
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
  if (symbol && !SYMBOL_RE.test(symbol))
    return { error: 'symbol ไม่ถูกต้อง' }
  if (side !== null && side !== 'BUY' && side !== 'SELL')
    return { error: 'side ต้องเป็น BUY หรือ SELL' }
  if (Number.isNaN(entry)) return { error: 'entry ไม่ถูกต้อง' }
  if (Number.isNaN(sl)) return { error: 'sl ไม่ถูกต้อง' }
  if (Number.isNaN(tp)) return { error: 'tp ไม่ถูกต้อง' }
  if (side && entry !== null) {
    if (sl !== null && side === 'BUY' && sl >= entry)
      return { error: 'BUY: SL ต้องต่ำกว่า Entry' }
    if (sl !== null && side === 'SELL' && sl <= entry)
      return { error: 'SELL: SL ต้องสูงกว่า Entry' }
    if (tp !== null && ((side === 'BUY' && tp <= entry) || (side === 'SELL' && tp >= entry)))
      return { error: 'TP อยู่ผิดฝั่งของ Entry' }
  }
  if (side) {
    for (const a of add) {
      if (entry !== null && (side === 'BUY' ? a >= entry : a <= entry))
        return { error: `${side}: จุดเติมต้อง${side === 'BUY' ? 'ต่ำกว่า' : 'สูงกว่า'} Entry` }
      if (sl !== null && (side === 'BUY' ? a <= sl : a >= sl))
        return { error: 'จุดเติมต้องอยู่ก่อนถึง SL' }
    }
  }
  if (new Set(add).size !== add.length) return { error: 'จุดเติมซ้ำกัน' }
  // nearest to entry first
  if (side) add.sort((x, y) => (side === 'BUY' ? y - x : x - y))
  if (dt && !/^(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])\/\d{4} ([01]\d|2[0-3]):[0-5]\d$/.test(dt))
    return { error: 'วันเวลาต้องเป็นรูปแบบ dd/mm/yyyy HH:mm' }
  return { value: { symbol: symbol || null, side, entry, add, sl, tp, note, datetime: dt } }
}

// ---- pasted-value normalization (shared rules with public/index.html) ----
// zero-width / bidi / BOM chars are invisible after copy-paste and break URLs and regexes
const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF\u00AD\u202A-\u202E\u2066-\u2069]/g
const LEAD = /^[\s"'`“”‘’‹›«»<>()[\]]+/
const TRAIL = /[\s"'`“”‘’‹›«»<>()[\].,;]+$/
// removes invisible chars and surrounding whitespace/newlines/quotes/brackets/trailing punctuation
export const cleanPaste = (v) =>
  typeof v === 'string'
    ? v.replace(INVISIBLE, '').replace(LEAD, '').replace(TRAIL, '')
    : ''
// Accepts: "123:AAA", "bot123:AAA", "https://api.telegram.org/bot123:AAA/getMe". Returns the token candidate.
export function normToken(v) {
  let s = cleanPaste(v)
  const m = /api\.telegram\.org\/bot([^/\s?#]+)/i.exec(s)
  if (m) s = cleanPaste(m[1])
  return s.replace(/^bot(?=\d)/i, '')
}
// Accepts: "-100123", "- 100 123", "@name", "name", "https://t.me/name", "https://t.me/c/123/45" (=> -100123).
export function normChat(v) {
  let s = cleanPaste(v).replace(/[\u2212\u2012-\u2015]/g, '-')
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:t|telegram)\.me\/(.+)$/i.exec(s)
  if (m) {
    const path = m[1].split(/[?#]/)[0]
    const c = /^c\/(\d+)(?:\/.*)?$/.exec(path)
    const u = /^([A-Za-z][A-Za-z0-9_]{4,31})\/?(?:\d+\/?)?$/.exec(path)
    if (c) return '-100' + c[1]
    if (u && !/^(joinchat|addlist|share|socks|proxy)$/i.test(u[1])) return '@' + u[1]
    return s // invite links etc. cannot be used as chat id: fails validation
  }
  if (/^-?[\d\s]+$/.test(s)) return s.replace(/\s+/g, '')
  if (/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(s)) return '@' + s
  return s
}
// Webhook URLs never contain whitespace, so a line-wrapped paste is joined; scheme is added when omitted.
export function normHook(v) {
  let s = cleanPaste(v).replace(/\s+/g, '').replace(/\/+$/, '')
  if (/^(?:ptb\.|canary\.)?discord(?:app)?\.com\//i.test(s)) s = 'https://' + s
  return s
}

// Validates destinations supplied by the browser (untrusted). Empty fields are skipped (fall back to env).
// Error texts name the field and never echo the submitted value.
export function validateDestinations(d) {
  if (d === undefined || d === null) return { value: {} }
  if (typeof d !== 'object' || Array.isArray(d))
    return { error: 'destinations ไม่ถูกต้อง' }
  const out = {}
  const token = normToken(d.telegramToken),
    chat = normChat(d.telegramChatId),
    hook = normHook(d.discordWebhook)
  if (token) {
    if (/[\s,;]/.test(token))
      return {
        error:
          'Telegram bot token ไม่ถูกต้อง: มีข้อความอื่นปนอยู่ (เว้นวรรค/ขึ้นบรรทัดใหม่/ลูกน้ำ) ใส่เฉพาะ token ในช่องนี้ และใส่ chat id ในช่อง chat id',
      }
    if (!/^\d{5,15}:[A-Za-z0-9_-]{30,50}$/.test(token))
      return {
        error:
          'Telegram bot token ไม่ถูกต้อง: ต้องเป็นรูปแบบ 123456789:AAxxxx คัดลอกจาก @BotFather (ไม่ต้องมีคำว่า bot นำหน้า)',
      }
    out.telegramToken = token
  }
  if (chat) {
    if (!/^(-?\d{1,20}|@[A-Za-z][A-Za-z0-9_]{4,31})$/.test(chat))
      return {
        error:
          'Telegram chat id ไม่ถูกต้อง: ต้องเป็นตัวเลข (เช่น 123456789 หรือ -1001234567890) หรือ @ชื่อchannel',
      }
    out.telegramChatId = chat
  }
  if (hook) {
    const bad = {
      error:
        'Discord webhook ไม่ถูกต้อง: ต้องเป็น https://discord.com/api/webhooks/<id>/<token>',
    }
    let u
    try {
      u = new URL(hook)
    } catch {
      return bad
    }
    const path = u.pathname.replace(/\/+$/, '')
    const okHost =
      /^(discord|discordapp)\.com$/.test(u.hostname) ||
      /^(ptb|canary)\.discord\.com$/.test(u.hostname)
    if (
      u.protocol !== 'https:' ||
      !okHost ||
      u.port ||
      u.username ||
      u.password ||
      !/^\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(path)
    )
      return bad
    out.discordWebhook = u.origin + path
  }
  return { value: out }
}

// ---- sending + diagnostics ----
// Never put a token, webhook URL or request URL in a result: scrub anything coming from a remote reply.
const scrub = (text, secrets) => {
  let t = String(text ?? '').replace(/\s+/g, ' ').slice(0, 200)
  for (const x of secrets) if (x && x.length >= 3) t = t.split(x).join('***')
  return t
    .replace(/\d{5,15}:[A-Za-z0-9_-]{20,}/g, '***')
    .replace(/https?:\/\/\S*/gi, '***')
    .replace(/(?:api\.telegram\.org|discord(?:app)?\.com)\S*/gi, '***')
    .trim()
}
const has = (t, ...needles) => needles.some((n) => t.includes(n))
function telegramHint(status, desc) {
  const t = desc.toLowerCase()
  if (status === 401 || has(t, 'unauthorized'))
    return 'bot token ไม่ถูกต้องหรือถูกยกเลิก: คัดลอก token จาก @BotFather ใหม่ (ไม่ต้องมีคำว่า bot นำหน้า)'
  if (status === 404 && has(t, 'not found') && !has(t, 'chat'))
    return 'ไม่พบบอทนี้: ตรวจ bot token ว่าครบและถูกต้อง'
  if (has(t, 'chat not found'))
    return 'ไม่พบห้อง: chat id ผิด หรือบอทยังไม่ได้ถูกเพิ่มเข้าห้อง (ถ้าเป็นแชทส่วนตัว ต้องกด Start กับบอทก่อน)'
  if (has(t, 'bot was blocked'))
    return 'ผู้ใช้บล็อกบอทอยู่: เลิกบล็อกแล้วกด Start กับบอทใหม่'
  if (has(t, "can't initiate conversation", 'cannot initiate conversation'))
    return 'บอทส่งหาผู้ใช้ที่ยังไม่เคยกด Start ไม่ได้: เปิดแชทกับบอทแล้วกด Start ก่อน'
  if (has(t, 'bot was kicked', 'bot is not a member', 'bot is not a participant'))
    return 'บอทไม่ได้อยู่ในห้องนี้แล้ว: เพิ่มบอทเข้าห้องอีกครั้ง'
  if (has(t, 'not enough rights', 'have no rights', 'administrator rights', 'need to be an administrator', 'chat_write_forbidden'))
    return 'บอทไม่มีสิทธิ์ส่งข้อความในห้อง: ตั้งบอทเป็นแอดมินที่มีสิทธิ์โพสต์ (ถ้าเป็น channel) หรืออนุญาตให้ส่งข้อความ'
  if (has(t, 'upgraded to a supergroup'))
    return 'กลุ่มถูกอัปเกรดเป็น supergroup แล้ว: chat id เปลี่ยนเป็นเลขใหม่ขึ้นต้น -100 (ดูจาก getUpdates)'
  if (has(t, 'user is deactivated'))
    return 'บัญชีผู้รับถูกปิดใช้งาน'
  if (has(t, 'chat_id is empty'))
    return 'chat id ว่าง: ใส่ chat id'
  if (status === 429 || has(t, 'too many requests'))
    return 'ส่งถี่เกินไป: รอสักครู่แล้วลองใหม่'
  if (status >= 500) return 'Telegram ขัดข้องชั่วคราว: ลองใหม่อีกครั้ง'
  return ''
}
function discordHint(status, desc) {
  const t = desc.toLowerCase()
  if (status === 404 || has(t, 'unknown webhook'))
    return 'ไม่พบ webhook: ถูกลบไปแล้วหรือ URL ผิด สร้าง/คัดลอก Webhook URL ใหม่จาก Integrations → Webhooks'
  if (status === 401 || has(t, 'invalid webhook token'))
    return 'webhook token ไม่ถูกต้อง: คัดลอก Webhook URL ใหม่ทั้งเส้น'
  if (status === 403)
    return 'webhook ไม่มีสิทธิ์ส่งในห้องนี้: ตรวจสิทธิ์ของห้อง/สร้าง webhook ใหม่'
  if (status === 429 || has(t, 'rate limit'))
    return 'ส่งถี่เกินไป: รอสักครู่แล้วลองใหม่'
  if (status === 400)
    return 'Discord ไม่รับข้อความนี้: ดูรายละเอียดด้านบน'
  if (status >= 500) return 'Discord ขัดข้องชั่วคราว: ลองใหม่อีกครั้ง'
  return ''
}
const NET_HINT = {
  timeout: 'ติดต่อปลายทางนานเกินไป (timeout): ลองใหม่อีกครั้ง',
  TypeError: 'server ติดต่อปลายทางไม่ได้ (TypeError): ลองใหม่ ถ้ายังเป็นเหมือนเดิมแจ้งผู้ดูแล',
}
// kind: 'telegram' | 'discord'. Result: {ok:true} | {ok:false, error, description?, hint?}
async function post(url, body, kind, secrets = []) {
  let r
  try {
    r = await fetch(url, {
      method: 'POST',
      // Workers does not implement redirect:'error' (throws TypeError before any request); 'manual' + status check
      redirect: 'manual',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal:
        typeof AbortSignal !== 'undefined' && AbortSignal.timeout
          ? AbortSignal.timeout(10000)
          : undefined,
    })
  } catch (e) {
    // only the error class name is reported: messages can contain the URL
    const n = e && typeof e.name === 'string' ? e.name : ''
    const detail =
      n === 'TimeoutError' || n === 'AbortError'
        ? 'timeout'
        : /^[A-Za-z]{1,30}$/.test(n)
          ? n
          : 'Error'
    const out = { ok: false, error: 'network', detail }
    out.hint = NET_HINT[detail] || `ติดต่อปลายทางไม่ได้ (${detail})`
    return out
  }
  if (r.ok) return { ok: true }
  let desc = ''
  try {
    const j = JSON.parse(await r.text())
    desc = scrub(kind === 'telegram' ? j.description : j.message, secrets)
  } catch {}
  const out = { ok: false, error: `HTTP ${r.status}` }
  if (desc) out.description = desc
  const hint =
    r.status >= 300 && r.status < 400
      ? 'ปลายทางตอบ redirect (ไม่ตามไปให้): ตรวจ URL/token'
      : kind === 'telegram'
        ? telegramHint(r.status, desc)
        : discordHint(r.status, desc)
  if (hint) out.hint = hint
  return out
}
// Lenient clean-up for env-provided values (not format-validated, they come from the owner)
const envTok = (v) => normToken(typeof v === 'string' ? v : '')
const envChat = (v) => cleanPaste(typeof v === 'string' ? v : '')
const envHook = (v) => normHook(typeof v === 'string' ? v : '')
// token has ':' and [A-Za-z0-9_-] only after validation; encode anything else so it cannot alter the URL path
const tgUrl = (token) =>
  `https://api.telegram.org/bot${encodeURIComponent(token).replace(/%3A/gi, ':')}/sendMessage`

// `now` is an optional clock override (used by tests)
export async function onRequestPost({ request, env, now }) {
  let body
  try {
    body = await request.json()
  } catch {
    return json({ error: 'JSON ไม่ถูกต้อง' }, 400)
  }
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return json({ error: 'JSON ไม่ถูกต้อง' }, 400)
  // Resolve destinations first (browser value wins per field, else env). Passcode is needed only if any
  // resolved value comes from env; a room with no config at all is skipped and never forces it.
  const d = validateDestinations(body.destinations)
  if (d.error) return json({ error: d.error }, 400)
  const pick = (own, fromEnv) => ({ v: own || fromEnv, env: !own && !!fromEnv })
  const tokenR = pick(d.value.telegramToken, envTok(env.TELEGRAM_BOT_TOKEN))
  const chatR = pick(d.value.telegramChatId, envChat(env.TELEGRAM_CHAT_ID))
  const hookR = pick(d.value.discordWebhook, envHook(env.DISCORD_WEBHOOK_URL))
  if (tokenR.env || chatR.env || hookR.env) {
    if (!env.ACCESS_PASSCODE)
      return json({ error: 'server ยังไม่ได้ตั้ง ACCESS_PASSCODE' }, 500)
    if (!(await safeEqual(body.passcode ?? '', env.ACCESS_PASSCODE)))
      return json({ error: 'passcode ไม่ถูกต้อง' }, 401)
  }
  const dt = formatBangkok(now ?? new Date())
  // Plain text length cap (rejected, never truncated). Discord wraps the text in a ``` code block (8 chars) and allows 2000; Telegram allows 4096.
  const LIMIT = hookR.v ? 1992 : 4096
  let text,
    context,
    plain = false
  if (typeof body.text === 'string') {
    const raw = body.text.trim()
    if (!raw) return json({ error: 'ข้อความว่าง: พิมพ์ข้อความก่อนส่ง' }, 400)
    if (raw.length > LIMIT)
      return json(
        {
          error: `ข้อความยาวเกินไป (${raw.length} ตัวอักษร) ส่งได้สูงสุด ${LIMIT} ตัวอักษร${hookR.v ? ' (Discord จำกัด 2000 รวมกรอบ code block)' : ' (Telegram จำกัด 4096)'}. ไม่ได้ส่งอะไร ตัดให้สั้นลงแล้วส่งใหม่`,
        },
        400,
      )
    const btn = String(body.side || '').toUpperCase()
    const btnSide = btn === 'BUY' || btn === 'SELL' ? btn : null
    const conflict = (side) => json({ error: `ข้อความระบุ ${side} แต่กดปุ่ม ${btn} กรุณาตรวจสอบ` }, 400)
    const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    if (lines.length > 1) {
      const a = applyLines(lines)
      if (a.error) return json({ error: a.error }, 400)
      if (a.context) {
        if (btnSide && a.context.side && btnSide !== a.context.side) return conflict(a.context.side)
        context = a.context
        text = buildMessage({ ...context, datetime: dt })
      } else plain = true
    } else {
      const piece = parsePiece(lines[0])
      if (piece) {
        const c = validateContext(body.context)
        if (c.error) return json({ error: c.error }, 400)
        if ((piece.kind === 'entry' || piece.kind === 'side') && btnSide && btnSide !== piece.side)
          return conflict(piece.side)
        const a = applyPiece(piece, c.value)
        if (a.error) return json({ error: a.error }, 400)
        context = a.context
        text = frame(context, dt, a.lines)
      } else {
        const q = parseQuick(lines[0])
        if (q && (q.strong || btnSide)) {
          if (q.value.side && btnSide && q.value.side !== btnSide) return conflict(q.value.side)
          const v = validate({ ...q.value, side: q.value.side || btnSide })
          if (v.error) return json({ error: v.error }, 400)
          const { symbol, side, entry, add, sl, tp } = v.value
          context = { symbol, side, entry, add, sl, tp }
          text = buildMessage({ ...v.value, datetime: dt })
        } else plain = true
      }
    }
    // not a trade message: send exactly what was typed (no header, no date), context is left untouched
    if (plain) text = raw
  } else {
    const v = validate(body)
    if (v.error) return json({ error: v.error }, 400)
    const { symbol, side, entry, add, sl, tp, note } = v.value
    if (!symbol && entry === null && sl === null && tp === null && !add.length && !note)
      return json({ error: 'กรอกอย่างน้อย 1 ช่อง (Symbol, ราคาเข้า, SL, TP, จุดเติม หรือ Note)' }, 400)
    context = { symbol, side, entry, add, sl, tp }
    text = buildMessage({ ...v.value, datetime: v.value.datetime || dt })
  }
  const token = tokenR.v
  const chat = chatR.v
  const hook = hookR.v

  // A room is optional: no config => skipped. Half-filled Telegram (token xor chat id) is an error, not a skip.
  if (token && !chat)
    return json({ error: 'Telegram: ใส่ bot token แล้ว แต่ยังไม่มี chat id (ใส่ chat id หรือลบ token ออกถ้าไม่ใช้ห้องนี้)' }, 400)
  if (chat && !token)
    return json({ error: 'Telegram: ใส่ chat id แล้ว แต่ยังไม่มี bot token (ใส่ token หรือลบ chat id ออกถ้าไม่ใช้ห้องนี้)' }, 400)
  if (!token && !hook)
    return json({ error: 'ยังไม่ได้ตั้งค่าห้องปลายทางเลย ตั้งค่า Telegram หรือ Discord อย่างน้อย 1 ห้องใน "ตั้งค่าห้องปลายทาง"' }, 400)

  const SKIPPED = { skipped: true }
  const hookId = hook ? hook.split('/').pop() : ''
  const secrets = [token, hook, hookId]
  const [telegram, discord] = await Promise.all([
    token
      ? post(tgUrl(token), { chat_id: chat, text }, 'telegram', secrets)
      : SKIPPED,
    hook
      ? post(
          hook,
          {
            content: '```\n' + text.replace(/```/g, "'''") + '\n```',
            allowed_mentions: { parse: [] },
          },
          'discord',
          secrets,
        )
      : SKIPPED,
  ])
  const failed = [telegram, discord].some((x) => !x.skipped && !x.ok)
  return json(plain ? { telegram, discord, plain: true } : { telegram, discord, context }, failed ? 502 : 200)
}
