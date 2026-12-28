/**
 * What was done, where and when: one list for all racks and desks and for the list of racks itself. It says whose turn it
 * is; how a step is taken back stays with the documents it changed.
 */
import { UNDO_STEPS } from '../../model/limits.ts';
import { DESK } from '../inView/inView.ts';

export type Way = 'undo' | 'redo';
export const otherWay = (way: Way): Way => (way === 'undo' ? 'redo' : 'undo');

/** What a document is called here: a rack by its id, a desk with `desk/` before it. */
export type DocumentId = string;
/** The rack that was in view and was deleted, and the one taken instead; none if its desk stayed in view. */
export type Moved = { from: string; to?: string };

/** What one step did to one document: its revision before and after, where they are known. */
export type Part = { id: DocumentId; from: string | undefined; to: string | undefined };

/** The ends of a part: where the document is before it goes that way, and where that leads. */
export const ends = (way: Way) => (way === 'undo' ? (['to', 'from'] as const) : (['from', 'to'] as const));

export type Step = {
  /** When it was done, made again or taken back, whichever was last. 0 for one from before that was kept. */
  at: number;
  title?: string;
  parts: readonly Part[];
  /** The racks it deleted. Set, even if to none, it was done in the list of desks and racks, which counts on every desk. */
  deleted?: readonly string[];
  /** Where a deletion changed what is in view: Undo goes back there. */
  moved?: Moved;
  /** The desk it was made on, or the rack where that stood on none. A deletion is of no single one. */
  on?: DocumentId;
};
export type Steps = Record<Way, readonly Step[]> & {
  /** The desks on which something new was done, so that what their documents still hold to make again is past. */
  anew: ReadonlySet<DocumentId>;
};
export const NO_STEPS: Steps = { undo: [], redo: [], anew: new Set() };

/** The list of racks, as if it were one more document. It is shown on every desk. */
const LIST = ' list of racks';
const touchedBy = ({ parts, deleted }: Step): DocumentId[] => [
  ...parts.map(({ id }) => id),
  ...(deleted ? [LIST, ...deleted] : []),
];
const touches = (step: Step, documents: ReadonlySet<DocumentId>) => touchedBy(step).some(id => documents.has(id));

/** What comes next: a step of the list, or none, and then whether a document may take a step the list does not know. */
export type Next = { step: Step } | { step: null; mayOwn(id: DocumentId): boolean };

/**
 * The latest step that touches what is shown, or the list of racks. One that a later step elsewhere is built on is passed
 * over, with all before it that is built into it, until its turn has come there. A step of one rack alone is passed over
 * while that rack is `away`.
 */
export function next(
  steps: Steps,
  way: Way,
  shown: readonly DocumentId[],
  away: ReadonlySet<DocumentId> = new Set(),
): Next {
  const here = new Set([...shown, LIST]),
    anew = shown.filter(id => steps.anew.has(id)),
    waiting = new Set<DocumentId>();
  for (const step of steps[way].toReversed()) {
    // What was taken back before a rack came to this desk is past with the first new thing here.
    if (way === 'redo' && anew.length && step.on !== undefined && !anew.includes(step.on)) continue;
    const { parts, deleted } = step;
    if (!deleted && parts.length === 1 && away.has(parts[0]!.id)) continue;
    if (touches(step, here) && !touches(step, waiting)) return { step };
    for (const id of touchedBy(step)) waiting.add(id);
  }
  return { step: null, mayOwn: id => !waiting.has(id) && !away.has(id) && !(way === 'redo' && anew.length) };
}

/** The steps that touch nothing of what is shown, the latest first. */
export function elsewhere(steps: Steps, shown: readonly DocumentId[]): readonly Step[] {
  const here = new Set([...shown, LIST]);
  return steps.undo.filter(step => !touches(step, here)).reverse();
}

/** When something done now is said to be: later than all there is, whatever the clock says. */
const stamp = (steps: Steps, now: number) =>
  Math.max(now, 1 + [...steps.undo, ...steps.redo].reduce((latest, { at }) => Math.max(latest, at), 0));

/** Without those that no document can still hold, as each keeps only so many. */
function held(steps: readonly Step[]): readonly Step[] {
  const later = new Map<DocumentId, number>();
  const kept = steps.toReversed().filter(step => {
    const touched = touchedBy(step),
      reached = touched.some(id => (later.get(id) ?? 0) < UNDO_STEPS);
    for (const id of touched) later.set(id, (later.get(id) ?? 0) + 1);
    return reached;
  });
  return kept.length === steps.length ? steps : kept.reverse();
}

/** Where something is done: on a desk, or on a rack that stands on none, and what shares that desk. */
export type Place = { on: DocumentId; beside: readonly DocumentId[] };

/**
 * Something new was done in these places: nothing of them can be made again, nor can a deletion. Without a step it was
 * taken back at once, and only that is past.
 */
export function withNew(steps: Steps, step: Omit<Step, 'at'> | null, places: readonly Place[], now: number): Steps {
  const ons = places.map(({ on }) => on),
    past = new Set([LIST, ...ons, ...places.flatMap(({ beside }) => beside)]);
  return {
    undo: step ? held([...steps.undo, { ...step, at: stamp(steps, now) }]) : steps.undo,
    redo: steps.redo.filter(old => !touches(old, past) && !(old.on !== undefined && past.has(old.on))),
    // A rack that stands on no desk needs no such mark: its own history says the same.
    anew: new Set([...steps.anew, ...ons.filter(id => id.startsWith(DESK))]),
  };
}

export const without = (steps: Steps, way: Way, step: Step): Steps => ({
  ...steps,
  [way]: steps[way].filter(other => other !== step),
});

/** A step was taken that way, which `did` this to its documents: from now on it is the next one the other way. */
export function taken(steps: Steps, way: Way, step: Step, did: Omit<Step, 'at'>, now: number): Steps {
  const back = otherWay(way),
    rest = without(steps, way, step);
  let after: Steps = { ...rest, [back]: [...rest[back], { ...did, at: stamp(steps, now) }] };
  for (const [index, part] of step.parts.entries()) {
    const is = did.parts[index]!;
    after = renamed(after, part.id, way === 'undo' ? part.from : part.to, way === 'undo' ? is.from : is.to);
  }
  return after;
}

/**
 * The state a document is in was `before` and is stored as `after`: what comes next either way starts there. The same
 * content can be stored as another revision, as when a thing comes back to a desk after the others.
 */
export function renamed(steps: Steps, id: DocumentId, before: string | undefined, after: string | undefined): Steps {
  if (before === undefined || before === after) return steps;
  const starting = (way: Way, end: 'from' | 'to') => {
    const top = steps[way].findLast(({ parts }) => parts.some(part => part.id === id));
    if (!top?.parts.some(part => part.id === id && part[end] === before)) return steps[way];
    const parts = top.parts.map(part => (part.id === id ? { ...part, [end]: after } : part));
    return steps[way].map(step => (step === top ? { ...top, parts } : step));
  };
  return { ...steps, undo: starting('undo', 'to'), redo: starting('redo', 'from') };
}

/**
 * A deletion that a page from before has kept does not say what it did to a desk, and its journal may list that as a step
 * by itself: the one that leads to where the desk is `now`. Without that step.
 */
export function withoutDouble(
  steps: Steps,
  way: Way,
  step: Step,
  { id, from, to }: Part,
  now: string | undefined,
): Steps {
  if (from !== undefined || to !== undefined) return steps;
  const top = steps[way].findLast(other => other !== step && other.parts.some(part => part.id === id));
  const alone = top?.parts.length === 1 && !top.deleted && top.parts[0]![way === 'undo' ? 'to' : 'from'] === now;
  return alone ? without(steps, way, top) : steps;
}
