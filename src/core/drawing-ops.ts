// Drawing visibility and lock rules (pure, no DOM), shared by the main chart and the dashboard charts.
//  • a drawing is shown unless the session-wide "hide all" is on or the user hid that one drawing (d.hidden)
//  • hiding is stored on the drawing itself (drawings:<symbol>), so every chart of that symbol agrees
//  • the drawing lock (S.locked) guards against accidental changes: selecting and hiding stay allowed,
//    moving / editing / deleting do not
/** the part of a drawing these helpers read */
export interface Hideable { id: number | string; hidden?: boolean }
export type DrawingOp = 'select' | 'hide' | 'move' | 'edit' | 'delete';

export function isShown(d: Hideable, allHidden: boolean): boolean { return !allHidden && !d.hidden; }

/** a new list where drawing `id` is hidden (on) or shown (off: the key is removed so stored drawings stay clean) */
export function setHidden<T extends Hideable>(list: T[], id: number | string, on: boolean): T[] {
  return list.map((d) => {
    if (d.id !== id) return d;
    const c = { ...d };
    if (on) c.hidden = true; else delete c.hidden;
    return c;
  });
}

export function hiddenCount(list: Hideable[]): number { return list.reduce((n, d) => n + (d.hidden ? 1 : 0), 0); }

/** may `op` run while the drawings are locked? */
export function allowed(op: DrawingOp, locked: boolean): boolean { return locked ? op === 'select' || op === 'hide' : true; }
