// Journal v2 state (Svelte runes): my notes per trade, the SL/TP plan recorded when the position opened,
// my setup tags and which trades have entry/exit screenshots. Desktop: stored by the main process
// (src/main/journal-notes.ts). Sample mode: generated notes kept in localStorage so the form still works.
import { store } from '../../state';
import { toast } from '../../ui/toast';
import * as JI from '../../core/journal-insights';
import type { Annotation, Notes, Plans } from '../../core/journal-insights';
import type { Trade } from '../../core/journal';
import { jr, compute } from './model.svelte';

export interface NotesState {
  notes: Notes; plans: Plans; tags: string[]; shotsOn: boolean; shots: Record<string, { entry?: boolean; exit?: boolean; extra?: string[] }>; key: string | null;
}
export const nt = $state({
  v: null as NotesState | null,
  /** the trade open in the drawer */
  sel: null as number | null,
  /** journal page view: the overview or the insights tab */
  tab: 'overview' as 'overview' | 'insights',
  /** loaded screenshots (data URLs) by "pos:kind" */
  img: {} as Record<string, string | null>,
});

const vcg = (): any => (window as any).vcg;
const desktop = (): boolean => !!vcg().journalNotesGet && !jr.sampleMode;

export async function loadNotes(): Promise<void> {
  if (desktop()) {
    try { nt.v = await vcg().journalNotesGet(); } catch (e) { nt.v = { notes: {}, plans: {}, tags: JI.SETUPS.slice(), shotsOn: true, shots: {}, key: null }; toast('โหลดบันทึกไม่สำเร็จ: ' + (e as Error).message, 'warn'); }
    nt.img = {};
    return;
  }
  // sample / web: deterministic sample notes, my edits on top (localStorage)
  const all: Trade[] = jr.raw ? compute().all : [];
  const gen = JI.sampleNotes(all);
  const mine = store.get<Notes>('jr.sampleNotes', {}) || {};
  const notes: Notes = { ...gen.notes };
  for (const [k, a] of Object.entries(mine)) { if (a) notes[k] = a; else delete notes[k]; }
  nt.v = { notes, plans: gen.plans, tags: store.get<string[]>('jr.tags', JI.SETUPS.slice()) || JI.SETUPS.slice(), shotsOn: true, shots: {}, key: 'sample' };
  nt.img = {};
}

export async function annotate(pos: number, a: Partial<Annotation> | null): Promise<Annotation | null> {
  if (!nt.v) await loadNotes();
  const k = String(pos);
  let saved: Annotation | null;
  if (desktop()) saved = await vcg().journalAnnotate(pos, a);
  else {
    saved = JI.normalize(a, Math.floor(Date.now() / 1000));
    const mine = store.get<Record<string, Annotation | null>>('jr.sampleNotes', {}) || {};
    mine[k] = saved; store.set('jr.sampleNotes', mine);
  }
  const notes = { ...nt.v!.notes };
  if (saved) notes[k] = saved; else delete notes[k];
  nt.v = { ...nt.v!, notes };
  return saved;
}

export async function setTags(tags: string[]): Promise<void> {
  const t = desktop() ? await vcg().journalTags(tags) : (store.set('jr.tags', tags), tags);
  if (nt.v) nt.v = { ...nt.v, tags: t };
}
export async function setShotsOn(on: boolean): Promise<void> {
  const v = desktop() ? await vcg().journalShotsOn(on) : on;
  if (nt.v) nt.v = { ...nt.v, shotsOn: v };
}
/** fetch a screenshot once (desktop only): 'entry' / 'exit' or the id of one of my own pictures */
export async function shot(pos: number, kind: string): Promise<string | null> {
  const k = pos + ':' + kind;
  if (k in nt.img) return nt.img[k] ?? null;
  const set = nt.v && nt.v.shots[String(pos)];
  const has = !!set && (kind === 'entry' || kind === 'exit' ? !!set[kind] : !!(set.extra && set.extra.includes(kind)));
  const url = has && desktop() ? await vcg().journalShot(pos, kind).catch(() => null) : null;
  nt.img = { ...nt.img, [k]: url };
  return url;
}

export const noteOf = (pos: number): Annotation | null => (nt.v && nt.v.notes[String(pos)]) || null;
export const planOf = (pos: number) => (nt.v && nt.v.plans[String(pos)]) || null;

// ------------------------------------------------------------ my own pictures (paste / drop / pick a file / capture the chart)
export const MAX_IMG = 8 * 1024 * 1024;
const setExtra = (pos: number, f: (list: string[]) => string[]): void => {
  if (!nt.v) return;
  const k = String(pos), cur = nt.v.shots[k] || {};
  nt.v = { ...nt.v, shots: { ...nt.v.shots, [k]: { ...cur, extra: f(cur.extra || []) } } };
};
/** add a picture to a trade: an image data URL, or null = capture the chart now (desktop). Desktop: saved on this
 *  computer by the main process; sample mode: kept in memory only. */
export async function addShot(pos: number, img: string | null): Promise<string> {
  if (!nt.v) await loadNotes();
  let id: string;
  if (desktop() && vcg().journalShotAdd) id = await vcg().journalShotAdd(pos, img);
  else {
    if (img == null) throw new Error('จับภาพกราฟได้ในแอปบนคอมเท่านั้น');
    id = 'u' + Date.now();
  }
  if (img != null) nt.img = { ...nt.img, [pos + ':' + id]: img };
  setExtra(pos, (l) => (l.includes(id) ? l : [...l, id]));
  return id;
}
export async function delShot(pos: number, id: string): Promise<void> {
  if (desktop() && vcg().journalShotDel) await vcg().journalShotDel(pos, id);
  setExtra(pos, (l) => l.filter((x) => x !== id));
  const img = { ...nt.img }; delete img[pos + ':' + id]; nt.img = img;
}
/** a File / Blob from paste / drop / file picker → data URL (images only, ≤ 8 MB) */
export function readImage(f: Blob): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return Promise.reject(new Error('รองรับเฉพาะรูป PNG / JPEG / WebP'));
  if (f.size > MAX_IMG) return Promise.reject(new Error('รูปใหญ่เกิน 8 MB'));
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error || new Error('อ่านไฟล์ไม่ได้')); r.readAsDataURL(f); });
}
export const canCapture = (): boolean => desktop() && !!vcg().journalShotAdd;
