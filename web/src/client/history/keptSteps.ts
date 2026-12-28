/**
 * Reads and keeps the list of steps, in the records there have been from the start: one journal per desk, and one record
 * for deletions. What is new in them stands beside what was there, so that a page from before reads them as ever.
 */
import { DESK } from '../inView/inView.ts';
import { ends, NO_STEPS, type DocumentId, type Part, type Step, type Steps, type Way } from './steps.ts';

/**
 * Time and title of a step stand in its first part: a page from before moves its steps about as they are, and a step it
 * makes or takes itself has none.
 */
export type KeptPart = Part & Partial<Pick<Step, 'at' | 'title'>>;
export type KeptJournal = Record<Way, readonly (readonly KeptPart[])[]> & {
  /** Something new was done here, so what the documents still hold to make again is past. */
  recorded: boolean;
  /** It is that of a rack that stands on no desk. */
  rack?: true;
};
/** What a deletion did to desks stands in their journals, at the same time. */
type KeptDeletion = Pick<Step, 'at' | 'title' | 'moved'> & { deleted: readonly string[]; desks: readonly string[] };
/**
 * The racks of the deletion that is the very next step, and the desks whose last step goes with it: all that a page from
 * before knows. It writes nothing else, so without `steps` the record is one of its own.
 */
export type KeptDeletions = Partial<Record<Way, readonly string[]>> & {
  desks?: Partial<Record<Way, readonly string[]>>;
  steps?: Record<Way, readonly KeptDeletion[]>;
};

/** Where the records are, by the id of the desk or of the rack that stands on none. */
export type StepRecords = {
  /** All of them, or null if they cannot be read: then the list goes on as it is known. */
  journals: {
    read(): Promise<ReadonlyMap<string, KeptJournal> | null>;
    keep(id: string, journal: KeptJournal): Promise<void>;
  };
  deletions: { read(): Promise<KeptDeletions | null>; keep(deletions: KeptDeletions): Promise<void> };
};
export type KeptSteps = { read(): Promise<Steps>; keep(steps: Steps): Promise<void> };

const isDesk = (id: DocumentId) => id.startsWith(DESK);
const plain = ({ id, from, to }: Part): Part => ({ id, from, to });
const titled = (title: string | undefined) => (title === undefined ? {} : { title });
const movedFrom = (moved: Step['moved']) => (moved === undefined ? {} : { moved });

/** All steps that way, the latest last. */
function gathered(journals: ReadonlyMap<string, KeptJournal>, kept: KeptDeletions | null, way: Way): Step[] {
  const steps: Step[] = [],
    ofDeletions = new Map<string, Part>(),
    deletions = kept?.steps?.[way] ?? [];
  const isOfDeletion = new Set(deletions.flatMap(({ at, desks }) => desks.map(desk => `${at} ${desk}`)));
  const [near, far] = ends(way),
    // Those of racks come first: only the journals of desks have steps without a time.
    inOrder = [...journals].sort(([, one], [, other]) => Number(!!other.rack) - Number(!!one.rack));
  /** When the step was made, or taken back, that leads to a state of a rack. */
  const ledTo = new Map<string, number>();
  for (const [id, journal] of inOrder) {
    let at = 0;
    for (const entry of journal[way]) {
      const { at: own = 0, title } = entry[0]!,
        key = `${own} ${id}`;
      // A journal has an order of its own. A step without a time comes right after the one before it, or after what was
      // done to its rack while that stood on no desk.
      at = Math.max(at, own || Math.max(...entry.map(part => ledTo.get(`${part.id} ${part[far]}`) ?? 0)));
      for (const part of entry) ledTo.set(`${part.id} ${part[near]}`, at);
      if (!journal.rack && isOfDeletion.has(key)) ofDeletions.set(key, plain(entry[0]!));
      else steps.push({ at, ...titled(title), parts: entry.map(plain), on: journal.rack ? id : DESK + id });
    }
  }
  const deleting = deletions.map(({ at, title, moved, deleted, desks }): Step => ({
    at,
    ...titled(title),
    ...movedFrom(moved),
    // What a page from before took back of it, or made again, is a step of that desk by now.
    parts: desks.flatMap(desk => ofDeletions.get(`${at} ${desk}`) ?? []),
    deleted,
  }));
  // One that a page from before has kept was the very next step.
  const next = !kept?.steps && kept?.[way];
  if (next)
    deleting.push({
      at: 1 + steps.reduce((latest, { at }) => Math.max(latest, at), 0),
      parts: (kept.desks?.[way] ?? []).map(desk => ({ id: DESK + desk, from: undefined, to: undefined })),
      deleted: next,
    });
  // At the same time the deletion was first: a page from before made the other one on top of it.
  return [...deleting, ...steps].sort((one, other) => one.at - other.at);
}

/** The journals these steps are in: that of the desk, or those of the desks a deletion changed. */
const homesOf = ({ on, parts, deleted }: Step): readonly DocumentId[] =>
  deleted ? parts.map(({ id }) => id) : [on ?? parts[0]!.id];

function journalOf(home: DocumentId, steps: Steps): KeptJournal {
  const listed = (way: Way) =>
    steps[way].flatMap((step): (readonly KeptPart[])[] => {
      if (!homesOf(step).includes(home)) return [];
      const [first, ...others] = step.deleted ? step.parts.filter(({ id }) => id === home) : step.parts;
      return [[{ ...first!, at: step.at, ...titled(step.title) }, ...others]];
    });
  const journal = { undo: listed('undo'), redo: listed('redo'), recorded: steps.anew.has(home) };
  return isDesk(home) ? journal : { ...journal, rack: true };
}

const desksOf = ({ parts }: Step) => parts.map(({ id }) => id.slice(DESK.length));
function deletionsOf(steps: Steps): KeptDeletions {
  const listed = (way: Way) =>
    steps[way].flatMap(step => {
      const { at, title, moved, deleted } = step;
      return deleted ? [{ at, ...titled(title), ...movedFrom(moved), deleted, desks: desksOf(step) }] : [];
    });
  const record: KeptDeletions = { steps: { undo: listed('undo'), redo: listed('redo') } };
  for (const way of ['undo', 'redo'] as const) {
    const next = steps[way].at(-1);
    if (!next?.deleted) continue;
    record[way] = next.deleted;
    if (next.parts.length) record.desks = { ...record.desks, [way]: desksOf(next) };
  }
  return record;
}

/** The journals in which something differs between the two. */
function changedHomes(before: Steps, after: Steps): ReadonlySet<DocumentId> {
  const differing = <Item>(one: Iterable<Item>, other: Iterable<Item>) => {
    const [first, second] = [new Set(one), new Set(other)];
    return [...first].filter(item => !second.has(item)).concat([...second].filter(item => !first.has(item)));
  };
  return new Set([
    ...differing(before.undo, after.undo).flatMap(homesOf),
    ...differing(before.redo, after.redo).flatMap(homesOf),
    ...differing(before.anew, after.anew),
  ]);
}

export function createKeptSteps({ journals, deletions }: StepRecords): KeptSteps {
  let steps = NO_STEPS,
    kept: KeptDeletions | null = null;
  return {
    async read() {
      const [records, record] = await Promise.all([journals.read(), deletions.read()]);
      if (!records) return steps;
      kept = record;
      return (steps = {
        undo: gathered(records, record, 'undo'),
        redo: gathered(records, record, 'redo'),
        anew: new Set([...records].flatMap(([id, { recorded, rack }]) => (recorded && !rack ? [DESK + id] : []))),
      });
    },
    async keep(next) {
      const homes = [...changedHomes(steps, next)],
        record = deletionsOf(next),
        anyDeletion = !!record.steps!.undo.length || !!record.steps!.redo.length || !!kept;
      steps = next;
      await Promise.all(
        homes.map(home => journals.keep(isDesk(home) ? home.slice(DESK.length) : home, journalOf(home, next))),
      );
      if (anyDeletion && JSON.stringify(record) !== JSON.stringify(kept)) await deletions.keep(record);
      kept = record;
    },
  };
}

/** For as long as the page is open. */
export function stepsInMemory(): KeptSteps {
  let steps = NO_STEPS;
  return { read: async () => steps, keep: async next => void (steps = next) };
}
