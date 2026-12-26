import type { Project } from '../generated/contracts.ts';

/** What the rack and the panel are both looking at. Of several cables, the one chosen last is last. */
export type Selection =
  | { kind: 'nothing' }
  | { kind: 'modules'; ids: readonly string[]; primary: string }
  | { kind: 'cables'; ids: readonly string[] };

/** The selection and those it was reached from by following a link, oldest first. */
export type Trail = { current: Selection; earlier: readonly Selection[] };

export const NOTHING: Selection = { kind: 'nothing' };
export const START: Trail = { current: NOTHING, earlier: [] };

export const oneModule = (id: string): Selection => ({ kind: 'modules', ids: [id], primary: id });

export function moduleIds(selection: Selection): readonly string[] {
  return selection.kind === 'modules' ? selection.ids : [];
}

export const oneCable = (id: string): Selection => ({ kind: 'cables', ids: [id] });

export function cableIds(selection: Selection): readonly string[] {
  return selection.kind === 'cables' ? selection.ids : [];
}

/** Adds a cable to the selected ones, or takes it out again. */
export function toggleCable(selection: Selection, id: string): Selection {
  const known = cableIds(selection),
    ids = known.includes(id) ? known.filter(item => item !== id) : [...known, id];
  return ids.length ? { kind: 'cables', ids } : NOTHING;
}

/** Adds a module to the selected ones, or takes it out again. Selected cables stay: a module hit while collecting them was a miss. */
export function toggleModule(selection: Selection, id: string): Selection {
  if (selection.kind === 'cables') return selection;
  const known = moduleIds(selection);
  if (!known.includes(id)) return { kind: 'modules', ids: [...known, id], primary: id };
  const ids = known.filter(item => item !== id);
  return ids.length ? { kind: 'modules', ids, primary: ids[0]! } : NOTHING;
}

/** The part of a selection the project still has. Keeps its identity when that is all of it. */
export function existing(project: Project, selection: Selection): Selection {
  switch (selection.kind) {
    case 'nothing':
      return selection;
    case 'cables': {
      const ids = selection.ids.filter(id => project.patch.connections.some(cable => cable.id === id));
      if (ids.length === selection.ids.length) return selection;
      return ids.length ? { kind: 'cables', ids } : NOTHING;
    }
    case 'modules': {
      const known = new Set(project.instances.map(({ id }) => id));
      const ids = selection.ids.filter(id => known.has(id));
      if (ids.length === selection.ids.length) return selection;
      return ids.length
        ? { kind: 'modules', ids, primary: ids.includes(selection.primary) ? selection.primary : ids[0]! }
        : NOTHING;
    }
  }
}

/** A fresh pick, for example in the rack. There is nothing to go back to. */
export const choose = (selection: Selection): Trail => ({ current: selection, earlier: [] });

/** A jump from the current selection to something it mentions. */
export function follow({ current, earlier }: Trail, selection: Selection): Trail {
  return { current: selection, earlier: [...earlier, current] };
}

/** Returns to where the last jump started, skipping what has been removed since. */
export function back(project: Project, { earlier }: Trail): Trail {
  const current = earlier.at(-1),
    rest = earlier.slice(0, -1);
  if (!current) return START;
  return current.kind === 'nothing' || existing(project, current).kind !== 'nothing'
    ? { current, earlier: rest }
    : back(project, { current, earlier: rest });
}

/**
 * Where to go once the selected cable is removed: back, but never to another cable. Otherwise a second press of Delete
 * would remove one the user didn't pick.
 */
export function leaveCable(project: Project, trail: Trail): Trail {
  const before = back(project, trail);
  return before.current.kind === 'cables' ? leaveCable(project, before) : before;
}

/**
 * The cables that stand out while all others are dimmed, or null while nothing is dimmed. Only cables dim the rest;
 * selected modules never do.
 */
export function highlightedCables(
  selection: Selection,
  pointedCableId: string | null = null,
): ReadonlySet<string> | null {
  if (pointedCableId) return new Set([pointedCableId]);
  return selection.kind === 'cables' ? new Set(selection.ids) : null;
}
