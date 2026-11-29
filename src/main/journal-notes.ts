// Trade journal v2 storage (main process, this computer only): per-trade annotations, the plan (SL/TP) recorded
// while each position was open, and chart screenshots at entry/exit.
//   <dir>/<account>.notes.json             { v, notes, plans }
//   <dir>/shots/<account>/<pos>-entry.png  (and -exit.png)
//   <dir>/notes-config.json                { tags, shotsOn }   (app-wide: the setup tag list, screenshots on/off)
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as I from '../core/journal-insights';
import type { Annotation, Notes, PlanInfo, Plans } from '../core/journal-insights';
import type { PositionsSnapshot } from './ipc';
import type { Logger } from './logger';

export interface NotesView { key: string | null; notes: Notes; plans: Plans; tags: string[]; shotsOn: boolean; shots: Record<string, { entry?: boolean; exit?: boolean }> }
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
  shot(key: string, pos: number, kind: 'entry' | 'exit'): string | null;
  flush(): void;
}

const noLog: Logger = { info() { /* no log */ }, warn() { /* no log */ } };
const safe = (k: string): string => String(k).replace(/[^\w.-]+/g, '_').slice(0, 80);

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
      for (const f of fs.readdirSync(path.join(dir, 'shots', safe(k)))) {
        const m = /^(\d+)-(entry|exit)\.png$/.exec(f); if (!m) continue;
        (shots[m[1]!] = shots[m[1]!] || {})[m[2] as 'entry' | 'exit'] = true;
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
  function shot(k: string, pos: number, kind: 'entry' | 'exit'): string | null {
    try { return 'data:image/png;base64,' + fs.readFileSync(shotFile(k, pos, kind)).toString('base64'); } catch (_) { return null; }
  }
  return {
    view, annotate, onPositions, saveShot, shot,
    setTags: (tags) => { const t = [...new Set((tags || []).map((x) => String(x).trim().slice(0, 40)).filter(Boolean))].slice(0, 40); cfg.tags = t.length ? t : I.SETUPS.slice(); saveCfg(); return cfg.tags; },
    setShotsOn: (on) => { cfg.shotsOn = !!on; saveCfg(); return cfg.shotsOn; },
    shotsOn: () => cfg.shotsOn,
    reset: () => { open = null; openKey = null; },
    flush: writeNow,
  };
}
