/**
 * The order in which steps were made in the documents of one desk, so that they are taken back in that order. Each
 * document keeps its own undo; the journal only says whose turn it is. A rack that shares no desk has one of its own.
 */

export type Way = 'undo' | 'redo';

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
  step(way: Way, despiteRecovery?: boolean): Promise<boolean>;
};

/** What one step did to one document: its revision before and after. */
export type Part = { id: string; from: string | undefined; to: string | undefined };
export type Outcome = { done: boolean; refused?: string };
/** A journal as it is kept, for a reload and for another window. */
export type Stacks = Record<Way, (readonly Part[])[]> & { recorded: boolean };
export type KeptStacks = { read(): Promise<Stacks | null>; keep(stacks: Stacks): Promise<void> };

const NOTHING: Outcome = { done: false };
const other = (way: Way): Way => (way === 'undo' ? 'redo' : 'undo');

export function createJournal(document: (id: string) => Promise<Undoable | null>, kept?: KeptStacks) {
  let stacks: Stacks = { undo: [], redo: [], recorded: false };
  const read = async () => {
    stacks = (await kept?.read()) ?? stacks;
  };
  const keep = () => kept?.keep(stacks);

  /** Why a step of several parts cannot be taken as a whole, or null. */
  async function whyNot(way: Way, parts: readonly Part[], documents: readonly (Undoable | null)[]) {
    for (const [index, part] of parts.entries()) {
      const held = documents[index];
      if (!held) return 'A part of this step is gone, so nothing was changed';
      const why = await held.obstacle();
      if (why) return why;
      if (!held.has(way) || held.revision() !== (way === 'undo' ? part.to : part.from))
        return `${held.name()} was changed elsewhere since, so nothing was changed`;
    }
    return null;
  }

  /**
   * The step that is next that way. Without one on record, the document at hand takes one of its own: from before the
   * page was loaded, or before it came to the desk. `alone` is a document that shares no desk.
   */
  async function next(way: Way, atHand: string, alone: boolean) {
    await read();
    for (;;) {
      const listed = stacks[way].at(-1);
      // After something new nothing of the desk can be made again, whatever a document still holds.
      if (!listed && way === 'redo' && stacks.recorded && !alone) return null;
      const parts = listed ?? [{ id: atHand, from: undefined, to: undefined }];
      const documents = await Promise.all(parts.map(({ id }) => document(id)));
      // A step of one part whose history is gone, as after a change elsewhere, is past.
      if (parts.length > 1 || documents[0]?.has(way)) return { parts, documents, listed: !!listed };
      if (!listed) return null;
      stacks[way].pop();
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
      const { parts, documents, listed } = found;
      if (parts.length > 1) {
        const refused = await whyNot(way, parts, documents);
        if (refused) return { ...NOTHING, refused };
      }
      const order = way === 'undo' ? [...parts.keys()].reverse() : [...parts.keys()];
      const marks = [...parts],
        taken: number[] = [];
      for (const index of order) {
        const held = documents[index]!,
          before = held.revision();
        if (!(await held.step(way))) {
          for (const done of taken.reverse()) await documents[done]!.step(other(way), true);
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
      if (listed) stacks[way].pop();
      stacks[other(way)].push(marks);
      await keep();
      return { done: true };
    },
  };
}
export type Journal = ReturnType<typeof createJournal>;
