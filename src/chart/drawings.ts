// The drawing store of the open symbol (Phase 5a): one module owns the array; everyone imports the live binding
// and replaces it through setDrawings() (undo/redo, clear, symbol switch, lesson packs, Claude, journal).
// Stored under drawingsKey() as exactly these objects (old {type,p1,p2} / {type:'hline',price} are upgraded by
// normalize() in draw.ts when loaded).
// Every write to drawings:<symbol> goes through saveDrawingsFor() so the other charts showing that symbol
// (main chart, dashboard widgets) hear about it through onDrawingsChange() and reload.
import type { Drawing } from './types'
import { S, store } from '../state'
import { def } from '../pt'
export let drawings: Drawing[] = []
export function setDrawings(list: Drawing[]): void {
  drawings = list
}
export const drawingsKey = (): string => 'drawings:' + S.symbol

type ChangeListener = (sym: string, from: string) => void
const changeListeners = new Set<ChangeListener>()
export function loadDrawingsFor(sym: string): Drawing[] {
  return store.get<Drawing[]>('drawings:' + sym, [])
}
/** store the drawings of `sym` and tell every listener (synchronously); `from` names the writer so it can skip its own echo */
export function saveDrawingsFor(
  sym: string,
  list: Drawing[],
  from = 'main',
): void {
  store.set('drawings:' + sym, list)
  for (const cb of [...changeListeners]) {
    try {
      cb(sym, from)
    } catch (e: any) {
      console.error('drawings listener', e)
    }
  }
}
/** called after every save of any symbol's drawings → returns an unsubscribe function */
export function onDrawingsChange(cb: ChangeListener): () => void {
  changeListeners.add(cb)
  return () => {
    changeListeners.delete(cb)
  }
}
export const saveDrawings = (): void =>
  saveDrawingsFor(S.symbol, drawings, 'main')

// "hide all drawings" is one session-wide switch (S.hidden, not stored) shared by every chart
const visListeners = new Set<(hidden: boolean) => void>()
export const allHidden = (): boolean => !!S.hidden
export function setAllHidden(v: boolean): void {
  S.hidden = !!v
  for (const cb of [...visListeners]) {
    try {
      cb(S.hidden)
    } catch (e: any) {
      console.error('visibility listener', e)
    }
  }
}
export function onVisibilityChange(cb: (hidden: boolean) => void): () => void {
  visListeners.add(cb)
  return () => {
    visListeners.delete(cb)
  }
}

// tests / devtools / not-yet-migrated modules: PT.drawings (get + set), PT.saveDrawings
def({
  drawings: [() => drawings, (v) => setDrawings(v as Drawing[])],
  saveDrawings: [() => saveDrawings],
  saveDrawingsFor: [() => saveDrawingsFor],
  loadDrawingsFor: [() => loadDrawingsFor],
  setAllHidden: [() => setAllHidden],
})
