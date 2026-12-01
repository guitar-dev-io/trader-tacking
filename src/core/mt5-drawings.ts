// Phase 1 of drawing sync (app → MT5, one direction): turns the app's chart drawings into the chart-object lines the
// EA understands (mt5/PriceTrackerBridge.mq5, EA ≥ 1.07). Pure: no Electron, no sockets.
//
// Wire format (app → EA, one line each, fields split by "|"; text fields are %-escaped by `enc`):
//   OBJ|sym|key|KIND|t1|p1|t2|p2|t3|p3|color|width|style|size|text   create / update one object (times: UTC seconds, 0 = none)
//   OBJSYNC|id|sym|key1,key2,…                                         delete this app's objects of `sym` that are not in the list
//   OBJCLR|id|sym                                                      delete everything this app created (sym "*" = every chart)
// EA → app: {"t":"objs","id":…,"s":sym,"charts":N,"del":N} answers OBJSYNC / OBJCLR (charts = open charts of that symbol).
// `key` is the app's drawing id and the EA names the object PTD_<key>. A later MT5 → app direction can use the same keys
// (and another prefix for objects that start in MT5) without changing these messages.
// The EA only ever creates / changes / deletes objects named PTD_*; it never touches the user's own objects or any order.
export const OBJ_PREFIX = 'PTD_'
/** EA hello capability: the EA can draw chart objects (build ≥ 107) */
export const DRAW_CAP = 'draw'
export const MAX_OBJECTS = 300
export type ObjKind =
  | 'HLINE'
  | 'VLINE'
  | 'TREND'
  | 'RAY'
  | 'RECT'
  | 'CHANNEL'
  | 'TEXT'
  | 'ARROW_UP'
  | 'ARROW_DOWN'
/** app tool → MT5 object (only tools with a direct OBJ_* equivalent) */
export const KIND_MAP: Readonly<Record<string, ObjKind>> = {
  hline: 'HLINE',
  vline: 'VLINE',
  trend: 'TREND',
  ray: 'RAY',
  rect: 'RECT',
  channel: 'CHANNEL',
  text: 'TEXT',
  arrowUp: 'ARROW_UP',
  arrowDown: 'ARROW_DOWN',
}
/** points each kind needs */
export const KIND_POINTS: Readonly<Record<ObjKind, number>> = {
  HLINE: 1,
  VLINE: 1,
  TREND: 2,
  RAY: 2,
  RECT: 2,
  CHANNEL: 3,
  TEXT: 1,
  ARROW_UP: 1,
  ARROW_DOWN: 1,
}
/** a drawing as the chart stores it (times already converted to UTC by the caller or by `tz` below) */
export interface DrawingIn {
  id: number | string
  type: string
  pts: { time: number; price: number }[]
  color?: string
  text?: string
  label?: string
  size?: number
  claude?: boolean
  by?: string
  [extra: string]: unknown
}
export interface WireObj {
  key: string
  kind: ObjKind
  /** always 3 slots; unused slots are { time: 0, price: 0 }; time in UTC seconds (0 = none) */
  pts: { time: number; price: number }[]
  /** MT5 colour value (0x00BBGGRR) */
  color: number
  width: number
  style: number
  size: number
  text: string
}
export type SkipReason = 'unsupported' | 'auto' | 'invalid'
export interface Skipped {
  id: number | string
  type: string
  reason: SkipReason
}
export interface MapResult {
  objs: WireObj[]
  skipped: Skipped[]
}
const DEFAULT_COLOR: Record<string, string> = {
  hline: '#f5a623',
  vline: '#9598a1',
  trend: '#2962ff',
  ray: '#2962ff',
  rect: '#2962ff',
  channel: '#2962ff',
  text: '#d1d4dc',
  arrowUp: '#26a69a',
  arrowDown: '#ef5350',
}
/** "#rrggbb" (extra alpha digits ignored) → MT5 colour integer (blue and red swapped); white when neither value is a colour */
export function mt5Color(hex: string | undefined, fallback: string): number {
  for (const c of [hex, fallback]) {
    const m =
      typeof c === 'string'
        ? c.trim().match(/^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i)
        : null
    if (m) {
      const v = parseInt(m[1] as string, 16)
      return ((v & 0xff) << 16) | (v & 0xff00) | (v >> 16)
    }
  }
  return 0xffffff
}
/** drawing id → object key: letters, digits, "_" and "-" only, at most 40 chars (MT5 object names are 63 chars max) */
export const objKey = (id: number | string): string =>
  String(id)
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 40)
/** %-escape the characters the line format uses ("%" first so the decoder can undo it last) */
export const enc = (s: string): string =>
  s
    .replace(/%/g, '%25')
    .replace(/\|/g, '%7C')
    .replace(/\n/g, '%0A')
    .replace(/\r/g, '%0D')
export const dec = (s: string): string =>
  s
    .replace(/%0A/g, '\n')
    .replace(/%0D/g, '\r')
    .replace(/%7C/g, '|')
    .replace(/%25/g, '%')
const num = (n: number): string =>
  Number.isInteger(n)
    ? String(n)
    : n.toFixed(8).replace(/0+$/, '').replace(/\.$/, '')
const field = (s: string): string => s.replace(/[|\r\n]/g, '').trim()
const finite = (n: unknown): n is number =>
  typeof n === 'number' && Number.isFinite(n)
/**
 * App drawings → wire objects. `tz` = the chart's display offset in seconds: the chart stores "chart time"
 * (UTC + tz) and the wire carries plain UTC; time 0 ("any time", e.g. a horizontal line) is never shifted.
 * Drawings placed by other features (Claude, journal markers) are not sent. Everything without a direct MT5 object
 * (fib, fibext, long, short, brush, callout) is reported in `skipped`.
 */
export function mapDrawings(
  list: DrawingIn[],
  { tz = 0 }: { tz?: number } = {},
): MapResult {
  const objs: WireObj[] = [],
    skipped: Skipped[] = [],
    seen = new Set<string>()
  for (const d of Array.isArray(list) ? list : []) {
    if (!d || typeof d !== 'object') continue
    const skip = (reason: SkipReason): void => {
      skipped.push({ id: d.id, type: String(d.type), reason })
    }
    if (d.claude || d.by) {
      skip('auto')
      continue
    }
    // `hidden` (object tree / ซ่อน) is deliberately ignored: hiding is a view setting in the app, so a hidden drawing
    // stays on MT5 and hiding never deletes anything there

    const kind = KIND_MAP[d.type]
    if (!kind) {
      skip('unsupported')
      continue
    }
    const need = KIND_POINTS[kind],
      pts = Array.isArray(d.pts) ? d.pts : []
    if (objs.length >= MAX_OBJECTS) {
      skip('invalid')
      continue
    }
    const key = objKey(d.id)
    if (
      !key ||
      seen.has(key) ||
      pts.length < need ||
      pts
        .slice(0, need)
        .some(
          (p) =>
            !p ||
            !finite(p.price) ||
            !finite(p.time) ||
            (kind !== 'HLINE' && p.time <= 0),
        )
    ) {
      skip('invalid')
      continue
    }
    seen.add(key)
    const slots = [0, 1, 2].map((i) => {
      const p = i < need ? pts[i] : undefined
      return p
        ? { time: p.time > 0 ? Math.round(p.time - tz) : 0, price: p.price }
        : { time: 0, price: 0 }
    })
    const text =
      kind === 'TEXT'
        ? String(d.text ?? d.label ?? '')
            .replace(/\s*[\r\n]+\s*/g, ' ')
            .slice(0, 250)
        : ''
    if (kind === 'TEXT' && !text) {
      skip('invalid')
      continue
    }
    objs.push({
      key,
      kind,
      pts: slots,
      color: mt5Color(d.color, DEFAULT_COLOR[d.type] || '#2962ff'),
      width: 1,
      style: kind === 'VLINE' ? 1 : 0,
      size:
        kind === 'TEXT'
          ? Math.max(6, Math.min(40, Math.round(+(d.size as number) || 12)))
          : 0,
      text,
    })
  }
  return { objs, skipped }
}
/** Objects received over IPC → only well-formed ones (known kind, finite numbers, safe key), at most MAX_OBJECTS. */
export function sanitizeObjs(raw: unknown): WireObj[] {
  const out: WireObj[] = [],
    seen = new Set<string>()
  for (const r of Array.isArray(raw) ? raw : []) {
    const o = r as Partial<WireObj> | null
    if (
      !o ||
      typeof o !== 'object' ||
      typeof o.kind !== 'string' ||
      !(o.kind in KIND_POINTS) ||
      !Array.isArray(o.pts) ||
      o.pts.length !== 3
    )
      continue
    const key = objKey(
      typeof o.key === 'string' || typeof o.key === 'number' ? o.key : '',
    )
    if (!key || seen.has(key) || out.length >= MAX_OBJECTS) continue
    if (
      o.pts.some((p) => !p || !finite(p.time) || !finite(p.price)) ||
      ![o.color, o.width, o.style, o.size].every(finite)
    )
      continue
    seen.add(key)
    out.push({
      key,
      kind: o.kind,
      pts: o.pts.map((p) => ({ time: Math.round(p.time), price: p.price })),
      color: Math.round(o.color as number) & 0xffffff,
      width: Math.max(1, Math.min(5, Math.round(o.width as number))),
      style: Math.max(0, Math.min(4, Math.round(o.style as number))),
      size: Math.max(0, Math.min(60, Math.round(o.size as number))),
      text: String(o.text ?? '').slice(0, 250),
    })
  }
  return out
}
/** One OBJ line for the EA. `sym` is the symbol name as MT5 knows it (already resolved to the broker's name). */
export function objLine(sym: string, o: WireObj): string {
  const p = o.pts
  return [
    'OBJ',
    field(sym),
    o.key,
    o.kind,
    ...p.flatMap((x) => [String(x.time), num(x.price)]),
    String(o.color),
    String(o.width),
    String(o.style),
    String(o.size),
    enc(o.text),
  ].join('|')
}
/** OBJSYNC: after the OBJ lines of one symbol — the EA deletes its objects of `sym` whose key is not listed. */
export const syncLine = (reqId: number, sym: string, keys: string[]): string =>
  `OBJSYNC|${Math.floor(reqId)}|${field(sym)}|${keys.join(',')}`
/** OBJCLR: remove everything this app created on the chart(s) of `sym` ('*' = every chart). */
export const clearLine = (reqId: number, sym = '*'): string =>
  `OBJCLR|${Math.floor(reqId)}|${field(sym) || '*'}`
/** All lines for "make the MT5 charts of `sym` look like this list" (upserts first, then the prune). */
export const syncLines = (
  reqId: number,
  sym: string,
  objs: WireObj[],
): string[] => [
  ...objs.map((o) => objLine(sym, o)),
  syncLine(
    reqId,
    sym,
    objs.map((o) => o.key),
  ),
]
/** Can this EA draw? (hello caps; an older EA just ignores the lines, but then nothing would appear) */
export const supportsDraw = (caps: readonly string[] | undefined): boolean =>
  !!caps && caps.includes(DRAW_CAP)
/** Stable text of what is on the wire — used to skip a send when nothing changed. */
export const signature = (sym: string, objs: WireObj[]): string =>
  sym + '\n' + objs.map((o) => objLine(sym, o)).join('\n')
/** User-visible one-liner for the skipped tools, e.g. "fib ×2, long ×1" */
export function skippedText(skipped: Skipped[]): string {
  const c = new Map<string, number>()
  for (const s of skipped)
    if (s.reason === 'unsupported') c.set(s.type, (c.get(s.type) || 0) + 1)
  return [...c].map(([t, n]) => `${t} ×${n}`).join(', ')
}
/** The user's choice (Settings): off by default; `acc` = one account id, '' = every connected account. */
export interface DrawPrefs {
  on: boolean
  acc: string
}
export const DEFAULT_DRAW_PREFS: DrawPrefs = { on: false, acc: '' }
export function normalizeDrawPrefs(raw: unknown): DrawPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<
    string,
    unknown
  >
  return {
    on: r.on === true,
    acc:
      typeof r.acc === 'string'
        ? r.acc.replace(/[^\w-]/g, '').slice(0, 20)
        : '',
  }
}
