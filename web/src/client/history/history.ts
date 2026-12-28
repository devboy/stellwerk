/**
 * Takes the steps of the list back and makes them again: asks each document of a step whether it can, takes all of it or
 * nothing, and says why not. It knows no view; it is told what is shown.
 */
import { messageOf } from '../../loading/parts.ts';
import { stepsInMemory, type KeptSteps } from './keptSteps.ts';
import {
  ends,
  next,
  otherWay,
  renamed,
  taken,
  withNew,
  without,
  elsewhere,
  withoutDouble,
  type DocumentId,
  type Part,
  type Place,
  type Step,
  type Steps,
  type Way,
} from './steps.ts';

/** What became of a write. `refused` is by a rule, so it would be again; `failed` may work another time. */
export type Taken = 'done' | 'failed' | { refused: string };

/** A document as the history sees it. */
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

export type Outcome = { done: boolean; refused?: string };
/** The list of racks: which of them are gone for now, so that nothing of them can be saved, and how they go and come. */
export type RackList = {
  deleted(): Promise<ReadonlySet<string>>;
  setDeleted(racks: readonly string[], deleted: boolean): Promise<void>;
};
/** What is shown: the document at hand and all that is on its desk. */
export type InSight = Place & { atHand: DocumentId };

type Options = {
  document(id: DocumentId): Promise<Undoable | null>;
  list: RackList;
  kept?: KeptSteps;
};
type Refusal = { why: string; forGood: boolean };
type Found = {
  steps: Steps;
  step: Step;
  documents: readonly (Undoable | null)[];
  away: ReadonlySet<string>;
};

const NOTHING: Outcome = { done: false };
/** What is said where one asks for a certain step back and another one is next. */
export const NOT_LAST = 'This is not the last change any more';

export function createHistory({ document, list, kept = stepsInMemory() }: Options) {
  let turn: Promise<unknown> = Promise.resolve();
  /** One after the other, as each reads the list and keeps it. */
  function inTurn<Result>(work: () => Promise<Result>): Promise<Result> {
    const result = turn.then(work);
    turn = result.catch(() => undefined);
    return result;
  }

  /**
   * When racks were deleted here, for as long as that is the last thing done in this window: then it is what Undo means
   * here, whatever another window has done since. It touches no document, so nothing can be built on it.
   */
  let deletedHere: number | null = null;

  /** Without the deletions whose racks came back or went without them, so that nothing is left of them to take. */
  function withoutIdle(steps: Steps, way: Way, away: Found['away']): Steps {
    const idle = ({ deleted, parts }: Step) =>
      deleted && !parts.length && deleted.every(rack => away.has(rack) === (way === 'redo'));
    return { ...steps, [way]: steps[way].filter(step => !idle(step)) };
  }

  /**
   * The step that is next that way. Without one in the list, the document at hand takes one of its own, from before there
   * was a list.
   */
  async function find(way: Way, { atHand, beside }: InSight): Promise<Found | null> {
    const away = await list.deleted();
    let steps = withoutIdle(await kept.read(), way, away);
    const own =
      way === 'undo' && steps.undo.find(({ at, deleted, parts }) => at === deletedHere && deleted && !parts.length);
    if (own) return { steps, step: own, documents: [], away };
    for (;;) {
      const found = next(steps, way, beside, away);
      if (!found.step && !found.mayOwn(atHand)) return null;
      const step = found.step ?? { at: 0, parts: [{ id: atHand, from: undefined, to: undefined }] },
        documents = await Promise.all(step.parts.map(({ id }) => (away.has(id) ? null : document(id))));
      // Another window tells of a change before it has kept the steps of it, which may have come by now.
      const [only] = documents;
      if (found.step && !step.deleted && documents.length === 1 && only && !only.has(way)) await only.obstacle();
      // A step of one part whose history is gone, as after a change elsewhere, is past.
      if (step.deleted || step.parts.length > 1 || documents[0]?.has(way)) return { steps, step, documents, away };
      if (!found.step) return null;
      steps = without(steps, way, step);
    }
  }

  /** Why a step of several parts cannot be taken as a whole, or null. For good, if waiting does not help. */
  async function whyNot(way: Way, { step: { parts }, documents, away }: Found): Promise<Refusal | null> {
    if (parts.some(({ id }) => away.has(id)))
      return { why: 'A rack of this step was deleted, so nothing was changed', forGood: true };
    const [near, far] = ends(way);
    for (const [index, part] of parts.entries()) {
      const held = documents[index];
      if (!held) return { why: 'A part of this step is gone, so nothing was changed', forGood: false };
      const why = await held.obstacle();
      if (why) return { why, forGood: false };
      const isKnown = part[near] !== undefined || part[far] !== undefined;
      if (!held.has(way) || (isKnown && held.revision() !== part[near]))
        return { why: `${held.name()} was changed elsewhere since, so nothing was changed`, forGood: true };
    }
    return null;
  }

  /** Whether every document of the step is there with a step to take back. */
  async function isThere({ parts }: Step, away: Found['away']): Promise<boolean> {
    for (const { id } of parts) {
      if (away.has(id)) return false;
      const held = await document(id);
      // Brought up to date first: another window may have taken the step back, or the whole desk away.
      if (!held || (await held.obstacle()) || !held.has('undo')) return false;
    }
    return true;
  }

  async function take(way: Way, sight: InSight, only?: number | null): Promise<Outcome> {
    let found: Found | null;
    try {
      found = await find(way, sight);
    } catch (cause) {
      return { ...NOTHING, refused: messageOf(cause) };
    }
    if (only !== undefined && found?.step.at !== only) return { ...NOTHING, refused: NOT_LAST };
    if (!found) return NOTHING;
    const { step, documents } = found,
      { parts, deleted } = step,
      [near, far] = ends(way);
    let { steps } = found;
    if (parts.length > 1 || deleted) {
      const refusal = await whyNot(way, found);
      if (refusal) {
        // It can never be taken: the next time goes further back.
        if (refusal.forGood) await kept.keep(without(steps, way, step));
        return { ...NOTHING, refused: refusal.why };
      }
    }
    if (deleted)
      for (const [index, part] of parts.entries())
        steps = withoutDouble(steps, way, step, part, documents[index]!.revision());
    /** Takes the racks out of the list or puts them back, and says what went wrong. */
    const relist = async (way: Way): Promise<string | null> => {
      try {
        if (deleted?.length) await list.setDeleted(deleted, way === 'redo');
        return null;
      } catch (cause) {
        return messageOf(cause);
      }
    };
    const unlisted = await relist(way);
    if (unlisted !== null) return { ...NOTHING, refused: unlisted };

    const order = way === 'undo' ? [...parts.keys()].reverse() : [...parts.keys()];
    const marks: Part[] = [...parts],
      done: number[] = [];
    for (const index of order) {
      const held = documents[index]!,
        before = held.revision();
      const outcome = await held.step(way);
      if (outcome !== 'done') {
        for (const index of done.reverse()) {
          await documents[index]!.step(otherWay(way), true);
          steps = renamed(steps, parts[index]!.id, parts[index]![near], documents[index]!.revision());
        }
        const stuck = await relist(otherWay(way));
        if (outcome !== 'failed') {
          // It goes, out of the list and out of its documents. What was before it then leads to where they are now.
          steps = without(steps, way, step);
          for (const [index, { id, [far]: led }] of parts.entries()) {
            documents[index]!.drop(way);
            steps = renamed(steps, id, led, documents[index]!.revision());
          }
        }
        await kept.keep(steps);
        if (outcome !== 'failed') {
          const past = way === 'undo' ? 'undone' : 'redone';
          return {
            ...NOTHING,
            refused: `That step cannot be ${past} any more, so it was dropped: ${outcome.refused}`,
          };
        }
        if (stuck !== null) return { ...NOTHING, refused: stuck };
        return parts.length > 1
          ? { ...NOTHING, refused: `${held.name()} could not be saved, so nothing was changed` }
          : NOTHING;
      }
      done.push(index);
      const { id } = parts[index]!,
        after = held.revision();
      marks[index] = way === 'undo' ? { id, from: after, to: before } : { id, from: before, to: after };
    }
    const { title, moved } = step;
    const did = {
      parts: marks,
      ...(title !== undefined && { title }),
      ...(moved && { moved }),
      ...(deleted ? { deleted } : { on: sight.on }),
    };
    await kept.keep(taken(steps, way, step, did, Date.now()));
    deletedHere = null;
    return { done: true };
  }

  return {
    /** A step was made in these places. Answers with when, which names it from now on. */
    did: (step: Omit<Step, 'at'>, places: readonly Place[]): Promise<number> =>
      inTurn(async () => {
        const steps = withNew(await kept.read(), step, places, Date.now()),
          { at } = steps.undo.at(-1)!;
        await kept.keep(steps);
        deletedHere = step.deleted && !step.parts.length ? at : null;
        return at;
      }),
    /** A step was made and taken back at once. Each document is where it was, which may be stored as another revision. */
    gaveUp: (
      parts: readonly { id: DocumentId; was: string | undefined; is: string | undefined }[],
      places: readonly Place[],
    ) =>
      inTurn(async () => {
        const steps = withNew(await kept.read(), null, places, Date.now());
        await kept.keep(parts.reduce((steps, { id, was, is }) => renamed(steps, id, was, is), steps));
      }),
    /** The next step that way, or null without one. */
    upcoming: (way: Way, sight: InSight): Promise<Step | null> =>
      // What cannot be read is said by whoever takes the step.
      inTurn(async () => (await find(way, sight).catch(() => null))?.step ?? null),
    /** Takes one step back or forth; with `only` that one and no other. */
    step: (way: Way, sight: InSight, only?: number | null): Promise<Outcome> => inTurn(() => take(way, sight, only)),
    /** The latest step elsewhere that can be gone to, if there is nothing left to take back of what is shown. */
    elsewhere: (sight: InSight): Promise<Step | null> =>
      inTurn(async () => {
        try {
          if (await find('undo', sight)) return null;
          const away = await list.deleted();
          for (const step of elsewhere(await kept.read(), sight.beside)) if (await isThere(step, away)) return step;
          return null;
        } catch {
          // Said by whoever takes a step.
          return null;
        }
      }),
  };
}
export type History = ReturnType<typeof createHistory>;
