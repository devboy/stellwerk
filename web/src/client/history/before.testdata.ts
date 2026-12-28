/**
 * The rules of undo as they were before there was one list for all desks, for the tests of a page of before that is still
 * open beside one of now. They stay as they were.
 *
 * The order in which steps were made in the documents of one desk, so that they are taken back in that order. Each
 * document keeps its own undo; the journal only says whose turn it is. A rack that shares no desk has one of its own.
 */

export type Way = 'undo' | 'redo';
/** What became of a write. `refused` is by a rule, so it would be again; `failed` may work another time. */
export type Taken = 'done' | 'failed' | { refused: string };

/** A document as the journal sees it. */
export type Undoable = {
  name(): string;
  /** It has a step of its own to take that way. */
  has(way: Way): boolean;
  /** What is stored of it, as far as it knows. */
  revision(): string | undefined;
  /** Brings itself up to date and says why it cannot be changed, or null. */
  obstacle(): Promise<string | null>;
  /** Takes that step and saves it. `despiteRecovery` also while an unsaved copy waits, to take back half of a step. */
  step(way: Way, despiteRecovery?: boolean): Promise<Taken>;
  /** Lets go of the next step that way, which can never be taken. */
  drop(way: Way): void;
};

/** What one step did to one document: its revision before and after. */
export type Part = { id: string; from: string | undefined; to: string | undefined };
export type Outcome = { done: boolean; refused?: string };
/** A journal as it is kept, for a reload and for another window. */
export type Stacks = Record<Way, (readonly Part[])[]> & { recorded: boolean };
export type KeptStacks = { read(): Promise<Stacks | null>; keep(stacks: Stacks): Promise<void> };

const NOTHING: Outcome = { done: false };
const other = (way: Way): Way => (way === 'undo' ? 'redo' : 'undo');

type Refusal = { why: string; forGood: boolean };

/** The documents that are gone for now, such as a deleted rack: nothing of them can be saved. */
export type Gone = () => Promise<ReadonlySet<string>>;

export function createJournal(
  document: (id: string) => Promise<Undoable | null>,
  kept?: KeptStacks,
  gone: Gone = async () => new Set(),
) {
  let stacks: Stacks = { undo: [], redo: [], recorded: false };
  const read = async () => {
    stacks = (await kept?.read()) ?? stacks;
  };
  const keep = () => kept?.keep(stacks);

  /**
   * A step that a rule refuses goes, out of the list and out of its documents. What was listed before it then leads to
   * where they are now.
   */
  async function forget(way: Way, parts: readonly Part[], documents: readonly (Undoable | null)[], at: number | null) {
    if (at !== null) stacks[way].splice(at, 1);
    const [near, far] = way === 'undo' ? (['to', 'from'] as const) : (['from', 'to'] as const);
    for (const [index, part] of parts.entries()) {
      documents[index]!.drop(way);
      const before = stacks[way].findLastIndex(step => step.some(({ id }) => id === part.id));
      if (before >= 0)
        stacks[way][before] = stacks[way][before]!.map(other =>
          other.id === part.id && other[near] === part[far]
            ? { ...other, [near]: documents[index]!.revision() }
            : other,
        );
    }
    await keep();
  }

  /** Why a step of several parts cannot be taken as a whole, or null. For good, if waiting does not help. */
  async function whyNot(
    way: Way,
    parts: readonly Part[],
    documents: readonly (Undoable | null)[],
    away: ReadonlySet<string>,
  ): Promise<Refusal | null> {
    if (parts.some(({ id }) => away.has(id)))
      return { why: 'A rack of this step was deleted, so nothing was changed', forGood: true };
    for (const [index, part] of parts.entries()) {
      const held = documents[index];
      if (!held) return { why: 'A part of this step is gone, so nothing was changed', forGood: false };
      const why = await held.obstacle();
      if (why) return { why, forGood: false };
      if (!held.has(way) || held.revision() !== (way === 'undo' ? part.to : part.from))
        return { why: `${held.name()} was changed elsewhere since, so nothing was changed`, forGood: true };
    }
    return null;
  }

  /**
   * The step that is next that way, and where it is listed. Without one on record, the document at hand takes one of its
   * own: from before the page was loaded, or before it came to the desk. `alone` is a document that shares no desk. A
   * step of one document that is gone for now is passed over, and is next again once that is back.
   */
  async function next(way: Way, atHand: string, alone: boolean) {
    await read();
    const away = await gone();
    for (let at = stacks[way].length - 1; ; at--) {
      const listed = stacks[way][at];
      // After something new nothing of the desk can be made again, whatever a document still holds.
      if (!listed && way === 'redo' && stacks.recorded && !alone) return null;
      const parts = listed ?? [{ id: atHand, from: undefined, to: undefined }];
      if (parts.length === 1 && away.has(parts[0]!.id)) {
        if (!listed) return null;
        continue;
      }
      const documents = await Promise.all(parts.map(({ id }) => (away.has(id) ? null : document(id))));
      // A step of one part whose history is gone, as after a change elsewhere, is past.
      if (parts.length > 1 || documents[0]?.has(way)) return { parts, documents, away, at: listed ? at : null };
      if (!listed) return null;
      stacks[way].splice(at, 1);
    }
  }

  return {
    /** A step was made. Without parts it was taken back at once, and only what could be made again is past. */
    async did(parts: readonly Part[]) {
      await read();
      stacks.recorded = true;
      stacks.redo = [];
      if (parts.length) stacks.undo.push(parts);
      await keep();
    },
    /** The documents the next step that way would change, none without one. */
    async upcoming(way: Way, atHand: string, alone: boolean): Promise<readonly string[]> {
      const found = await next(way, atHand, alone);
      return found ? found.parts.map(({ id }) => id) : [];
    },
    /** Takes one step back or forth. */
    async step(way: Way, atHand: string, alone: boolean): Promise<Outcome> {
      const found = await next(way, atHand, alone);
      if (!found) return NOTHING;
      const { parts, documents, away, at } = found;
      if (parts.length > 1) {
        const refusal = await whyNot(way, parts, documents, away);
        if (refusal) {
          // It can never be taken: the next time goes further back.
          if (refusal.forGood && at !== null) {
            stacks[way].splice(at, 1);
            await keep();
          }
          return { ...NOTHING, refused: refusal.why };
        }
      }
      const order = way === 'undo' ? [...parts.keys()].reverse() : [...parts.keys()];
      const marks = [...parts],
        taken: number[] = [];
      for (const index of order) {
        const held = documents[index]!,
          before = held.revision();
        const outcome = await held.step(way);
        if (outcome !== 'done') {
          for (const done of taken.reverse()) await documents[done]!.step(other(way), true);
          if (outcome !== 'failed') {
            await forget(way, parts, documents, at);
            const past = way === 'undo' ? 'undone' : 'redone';
            return {
              ...NOTHING,
              refused: `That step cannot be ${past} any more, so it was dropped: ${outcome.refused}`,
            };
          }
          return parts.length > 1
            ? { ...NOTHING, refused: `${held.name()} could not be saved, so nothing was changed` }
            : NOTHING;
        }
        taken.push(index);
        const after = held.revision();
        marks[index] = {
          id: parts[index]!.id,
          ...(way === 'undo' ? { from: after, to: before } : { from: before, to: after }),
        };
      }
      if (at !== null) stacks[way].splice(at, 1);
      stacks[other(way)].push(marks);
      await keep();
      return { done: true };
    },
  };
}
export type Journal = ReturnType<typeof createJournal>;

/** A page of before on one desk: its racks and the desk are its documents, and one of them is at hand. */
export function pageOfBefore(
  desk: string,
  atHand: string,
  records: Map<string, unknown>,
  documents: (id: string) => Promise<Undoable | null>,
  setDeleted: (racks: readonly string[], deleted: boolean) => Promise<void>,
  gone: Gone,
) {
  type Deletions = Partial<Record<Way, readonly string[]>> & { desks?: Partial<Record<Way, readonly string[]>> };
  const key = `journal ${desk}`;
  const journal = createJournal(
    documents,
    {
      read: async () => structuredClone((records.get(key) as Stacks | undefined) ?? null),
      keep: async stacks => void records.set(key, structuredClone(stacks)),
    },
    gone,
  );
  let deletions = structuredClone((records.get('deletions') as Deletions | undefined) ?? {});
  const keepDeletions = (next: Deletions) => void records.set('deletions', structuredClone((deletions = next)));
  return {
    async make(id: string, make: () => Promise<boolean>) {
      if (deletions.undo || deletions.redo) keepDeletions({});
      const document = (await documents(id))!,
        from = document.revision();
      const made = await make();
      if (made) await journal.did([{ id, from, to: document.revision() }]);
      return made;
    },
    async step(way: Way): Promise<boolean> {
      const racks = deletions[way];
      if (!racks) return (await journal.step(way, atHand, false)).done;
      const on = deletions.desks?.[way] ?? [];
      await setDeleted(racks, way === 'redo');
      for (const id of on) await journal.step(way, `desk/${id}`, false);
      keepDeletions({ [other(way)]: racks, ...(on.length && { desks: { [other(way)]: on } }) });
      return true;
    },
  };
}
