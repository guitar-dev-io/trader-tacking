// Trade journal v2 storage (main process, this computer only): per-trade annotations, the plan (SL/TP) recorded
// while each position was open, and chart screenshots at entry/exit.
//   <dir>/<account>.notes.json             { v, notes, plans }
//   <dir>/shots/<account>/<pos>-entry.png  (and -exit.png; taken automatically)
//   <dir>/shots/<account>/<pos>-u<id>.<png|jpg|webp>  (my own: pasted / dropped / "capture the chart now")
//   <dir>/notes-config.json                { tags, shotsOn }   (app-wide: the setup tag list, screenshots on/off)
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as I from '../core/journal-insights';
import type { Annotation, Notes, PlanInfo, Plans } from '../core/journal-insights';
import type { PositionsSnapshot } from './ipc';
import type { Logger } from './logger';

/** entry / exit = automatic shots; extra = ids of my own pictures (oldest first) */
export interface ShotSet { entry?: boolean; exit?: boolean; extra?: string[] }
export interface NotesView { key: string | null; notes: Notes; plans: Plans; tags: string[]; shotsOn: boolean; shots: Record<string, ShotSet> }
export type ShotKind = 'entry' | 'exit' | `u${string}`;
export const MAX_SHOT_BYTES = 8 * 1024 * 1024;
export interface PositionEvents { opened: PlanInfo[]; closed: PlanInfo[] }
interface Stored { v: 1; notes: Notes; plans: Plans }
interface Config { tags: string[]; shotsOn: boolean }

export interface JournalNotes {
  view(key: string | null): NotesView;
  annotate(key: string, pos: number, a: Partial<Annotation> | null): Annotation | null;
  setTags(tags: string[]): string[];
  setShotsOn(on: boolean): boolean;
  shotsOn(): boolean;
  /** positions push for account `key` → the positions opened / closed since the last push (none on the first push) */
  onPositions(key: string, p: PositionsSnapshot | null): PositionEvents;
  /** the connection dropped: the next push is a fresh baseline, not "everything opened" */
  reset(): void;
  saveShot(key: string, pos: number, kind: 'entry' | 'exit', png: Buffer): string;
  /** a screenshot as a data URL: 'entry' / 'exit' or the id of one of my own pictures */
  shot(key: string, pos: number, kind: string): string | null;
  /** add my own picture (PNG / JPEG / WebP bytes) to a trade → its id ("u…") */
  addShot(key: string, pos: number, img: Buffer): string;
  /** delete one of my own pictures */
  delShot(key: string, pos: number, id: string): boolean;
  flush(): void;
}

const noLog: Logger = { info() { /* no log */ }, warn() { /* no log */ } };
const safe = (k: string): string => String(k).replace(/[^\w.-]+/g, '_').slice(0, 80);
const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
/** image type from the first bytes (never trust a name / mime from the renderer) */
export function imageExt(b: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}
/** "data:image/png;base64,…" → bytes (null when it is not a base64 image) */
export function fromDataUrl(u: unknown): Buffer | null {
  const m = /^data:image\/[\w.+-]+;base64,([A-Za-z0-9+/=\s]+)$/.exec(String(u || ''));
  return m ? Buffer.from(m[1]!, 'base64') : null;
}

export function createJournalNotes({ dir, log = noLog, now = () => Math.floor(Date.now() / 1000) }: { dir: string; log?: Logger; now?: () => number }): JournalNotes {
  const cache = new Map<string, Stored>();
  const dirty = new Set<string>();
  let saveT: ReturnType<typeof setTimeout> | undefined;
  let open: Plans | null = null, openKey: string | null = null;
  const cfgFile = path.join(dir, 'notes-config.json');
  let cfg: Config = { tags: I.SETUPS.slice(), shotsOn: true };
  try { const c = JSON.parse(fs.readFileSync(cfgFile, 'utf8')) as Partial<Config>; cfg = { tags: Array.isArray(c.tags) && c.tags.length ? c.tags : cfg.tags, shotsOn: c.shotsOn !== false }; } catch (_) { /* defaults */ }

  const file = (k: string): string => path.join(dir, safe(k) + '.notes.json');
  const shotFile = (k: string, pos: number, kind: string): string => path.join(dir, 'shots', safe(k), `${Math.floor(pos)}-${kind}.png`);
  function load(k: string): Stored {
    let s = cache.get(k);
    if (!s) {
      try { s = JSON.parse(fs.readFileSync(file(k), 'utf8')) as Stored; } catch (_) { s = { v: 1, notes: {}, plans: {} }; }
      s.notes = s.notes || {}; s.plans = s.plans || {};
      cache.set(k, s);
    }
    return s;
  }
  function writeNow(): void {
    for (const k of dirty) {
      const s = cache.get(k); if (!s) continue;
      try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file(k) + '.tmp', JSON.stringify(s)); fs.renameSync(file(k) + '.tmp', file(k)); }
      catch (e) { log.warn('journal', 'บันทึกโน้ตการเทรดไม่ได้: ' + (e as Error).message); }
    }
    dirty.clear();
  }
  function save(k: string, immediate = false): void { dirty.add(k); clearTimeout(saveT); if (immediate) writeNow(); else saveT = setTimeout(writeNow, 800); }
  function saveCfg(): void { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(cfgFile, JSON.stringify(cfg)); } catch (e) { log.warn('journal', 'บันทึกการตั้งค่าโน้ตไม่ได้: ' + (e as Error).message); } }

  function view(k: string | null): NotesView {
    if (!k) return { key: null, notes: {}, plans: {}, tags: cfg.tags, shotsOn: cfg.shotsOn, shots: {} };
    const s = load(k), shots: NotesView['shots'] = {};
    try {
      for (const f of fs.readdirSync(path.join(dir, 'shots', safe(k))).sort()) {
        const m = /^(\d+)-(entry|exit)\.png$/.exec(f), u = /^(\d+)-(u\d+)\.(png|jpg|webp)$/.exec(f);
        if (m) (shots[m[1]!] = shots[m[1]!] || {})[m[2] as 'entry' | 'exit'] = true;
        else if (u) { const set = (shots[u[1]!] = shots[u[1]!] || {}); (set.extra = set.extra || []).push(u[2]!); }
      }
    } catch (_) { /* no shots yet */ }
    return { key: k, notes: s.notes, plans: s.plans, tags: cfg.tags, shotsOn: cfg.shotsOn, shots };
  }
  function annotate(k: string, pos: number, a: Partial<Annotation> | null): Annotation | null {
    const s = load(k), id = String(Math.floor(pos)), n = I.normalize(a, now());
    if (n) s.notes[id] = n; else delete s.notes[id];
    save(k, true);
    return n;
  }
  function onPositions(k: string, p: PositionsSnapshot | null): PositionEvents {
    if (!p) return { opened: [], closed: [] };
    const s = load(k);
    const first = open == null || openKey !== k;
    const prev: Plans = first ? {} : open!;
    // positions already recorded (app restarted with them open) keep their plan
    if (first) for (const pos of p.positions || []) { const was = s.plans[String(pos.ticket)]; if (was) prev[String(pos.ticket)] = was; }
    const r = I.trackPositions(prev, (p.positions || []).map((x) => ({ ticket: x.ticket, s: x.s, side: x.side, vol: x.vol, open: x.open, sl: x.sl, tp: x.tp })), now(), first);
    for (const info of r.updated) s.plans[String(info.pos)] = info;
    if (r.updated.length) save(k);
    open = r.open; openKey = k;
    return { opened: r.opened, closed: first ? [] : r.closed };
  }
  function saveShot(k: string, pos: number, kind: 'entry' | 'exit', png: Buffer): string {
    const f = shotFile(k, pos, kind);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, png);
    return f;
  }
  /** my own picture `id` → its file (any of the allowed extensions), or null */
  function userFile(k: string, pos: number, id: string): string | null {
    if (!/^u\d{1,16}$/.test(id)) return null;
    const base = path.join(dir, 'shots', safe(k), `${Math.floor(pos)}-${id}.`);
    for (const ext of Object.keys(MIME)) if (fs.existsSync(base + ext)) return base + ext;
    return null;
  }
  function shot(k: string, pos: number, kind: string): string | null {
    const f = kind === 'entry' || kind === 'exit' ? shotFile(k, pos, kind) : userFile(k, pos, kind);
    if (!f) return null;
    try { return `data:${MIME[path.extname(f).slice(1)] || 'image/png'};base64,` + fs.readFileSync(f).toString('base64'); } catch (_) { return null; }
  }
  let lastId = 0;
  function addShot(k: string, pos: number, img: Buffer): string {
    const ext = imageExt(img);
    if (!ext) throw new Error('ไฟล์นี้ไม่ใช่รูปภาพ (PNG / JPEG / WebP)');
    if (img.length > MAX_SHOT_BYTES) throw new Error('รูปใหญ่เกิน 8 MB');
    lastId = Math.max(lastId + 1, Date.now());
    const id = 'u' + lastId, f = path.join(dir, 'shots', safe(k), `${Math.floor(pos)}-${id}.${ext}`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, img);
    return id;
  }
  function delShot(k: string, pos: number, id: string): boolean {
    const f = userFile(k, pos, id); if (!f) return false;
    try { fs.unlinkSync(f); return true; } catch (_) { return false; }
  }
  return {
    view, annotate, onPositions, saveShot, shot, addShot, delShot,
    setTags: (tags) => { const t = [...new Set((tags || []).map((x) => String(x).trim().slice(0, 40)).filter(Boolean))].slice(0, 40); cfg.tags = t.length ? t : I.SETUPS.slice(); saveCfg(); return cfg.tags; },
    setShotsOn: (on) => { cfg.shotsOn = !!on; saveCfg(); return cfg.shotsOn; },
    shotsOn: () => cfg.shotsOn,
    reset: () => { open = null; openKey = null; },
    flush: writeNow,
  };
}

/** same instrument? (broker suffixes: "XAUUSD.m" ≈ "XAUUSD") */
export const sameSymbol = (a: unknown, b: unknown): boolean => {
  const x = String(a || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), y = String(b || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return !!x && !!y && (x.startsWith(y) || y.startsWith(x));
};
export interface ShotDeps {
  /** a PNG of the chart, or null to skip */
  capture: () => Promise<Buffer | null>;
  /** may we take a picture for this symbol now? (window on screen, chart shows that symbol) */
  canShoot: (symbol: string) => boolean;
  onClosed?: (p: PlanInfo) => void;
  log?: Logger;
}
/** positions push → record plans, and screenshot the chart at entry / exit (when on and allowed) */
export async function positionsHook(n: JournalNotes, key: string, p: PositionsSnapshot | null, d: ShotDeps): Promise<PositionEvents> {
  const ev = n.onPositions(key, p);
  for (const c of ev.closed) d.onClosed?.(c);
  const todo: [PlanInfo, 'entry' | 'exit'][] = [...ev.opened.map((x) => [x, 'entry'] as [PlanInfo, 'entry']), ...ev.closed.map((x) => [x, 'exit'] as [PlanInfo, 'exit'])];
  for (const [x, kind] of todo) {
    if (!n.shotsOn() || !d.canShoot(x.s)) continue;
    try { const png = await d.capture(); if (png) n.saveShot(key, x.pos, kind, png); }
    catch (e) { (d.log || noLog).warn('journal', 'shot:fail', { pos: x.pos, kind, err: (e as Error).message }); }
  }
  return ev;
}
