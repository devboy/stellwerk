/**
 * The open documents: which one is at hand, which share a desk, and how long one that was open stays warm. A rack is a
 * document, and so is a desk. Whose step is next is said by the history, which is told what is shown.
 */
import { createHistory, type InSight, type RackList, type Undoable } from '../history/history.ts';
import type { KeptSteps } from '../history/keptSteps.ts';
import type { Step, Way } from '../history/steps.ts';

export type HeldDocument = Undoable & {
  /** Reads what is stored, with its history; again, it brings itself up to date. False if it cannot. */
  load(): Promise<boolean>;
  /** It can be shown as it is, before it has been read again. */
  ready(): boolean;
  busy(): boolean;
  /** Takes over what another window has saved. */
  follow(): Promise<void>;
  subscribe(listener: () => void): () => void;
};

/** One part of a step: what is done to which document. */
export type Making<D> = { id: string; make(document: D): Promise<boolean> };
/** What a step is besides its parts. */
export type Whole = Pick<Step, 'title' | 'deleted' | 'moved'> & {
  /** Comes after all parts. If it throws, they are taken back. */
  lastly?(): Promise<unknown>;
};

const NONE_DELETED: RackList = { deleted: async () => new Set(), setDeleted: async () => {} };

type Options<D> = {
  create(id: string): D;
  /** How many documents stay open beside the one at hand and its desk. */
  warm: number;
  /** Says why a step was not taken. */
  refuse(why: string): void;
  /** What was last said to have gone wrong. */
  trouble(): string;
  /** Where the list of steps is kept; without it, for as long as the page is open. */
  steps?: KeptSteps;
  /** The racks that are deleted, and how a step deletes them or brings them back. */
  list?: RackList;
};

export function createHub<D extends HeldDocument>({
  create,
  warm,
  refuse,
  trouble,
  steps,
  list = NONE_DELETED,
}: Options<D>) {
  /** The one used longest ago comes first. */
  const held = new Map<string, { document: D; unheard: () => void }>();
  const desks = new Map<string, readonly string[]>(),
    listeners = new Set<() => void>();
  let atHand: string | null = null,
    opening = 0;
  const tell = () => listeners.forEach(listener => listener());

  function hold(id: string): D {
    let entry = held.get(id);
    if (entry) held.delete(id);
    else {
      const document = create(id);
      entry = { document, unheard: document.subscribe(tell) };
    }
    held.set(id, entry);
    return entry.document;
  }
  const drop = (id: string) => {
    held.get(id)?.unheard();
    held.delete(id);
  };
  const deskOf = (id: string) => [...desks].find(([, members]) => members.includes(id))?.[0];
  const beside = (id: string): readonly string[] => desks.get(deskOf(id) ?? '') ?? [id];
  /** Lets go of those used longest ago. */
  function letGo() {
    const stays = new Set(atHand === null ? [] : beside(atHand));
    let others = [...held.keys()].filter(id => !stays.has(id)).length;
    for (const [id, { document }] of held) {
      if (others <= warm) return;
      if (stays.has(id) || document.busy()) continue;
      drop(id);
      others--;
    }
  }
  /** The document with this id, read first if it was let go. */
  async function open(id: string): Promise<D | null> {
    const known = held.get(id);
    if (known) return known.document;
    const document = hold(id);
    if (await document.load()) return document;
    drop(id);
    return null;
  }
  const history = createHistory({ document: open, list, kept: steps });
  /** Where a step of this document is made. */
  const placeOf = (id: string) => ({ on: deskOf(id) ?? id, beside: beside(id) });
  const inSight = (): InSight | null => (atHand === null ? null : { atHand, ...placeOf(atHand) });

  /**
   * Makes one step of any number of parts. If a part fails, or what comes after them, the ones before it are taken back.
   * A deletion is one step on every desk it changes. Answers with what names the step, or null if nothing was made.
   */
  async function together(parts: readonly Making<D>[], { lastly, ...whole }: Whole = {}): Promise<number | null> {
    const made: { id: string; document: D; from: string | undefined }[] = [],
      places = (whole.deleted ? parts : parts.slice(0, 1)).map(({ id }) => placeOf(id));
    const takeBack = async () => {
      for (const { document } of made.toReversed()) await document.step('undo', true);
      const parts = made.map(({ id, document, from }) => ({ id, was: from, is: document.revision() }));
      await history.gaveUp(parts, places);
    };
    for (const { id, make } of parts) {
      // A held document is changed in the same turn, so that it is busy before anyone else asks.
      const document = held.get(id)?.document ?? (await open(id)),
        from = document?.revision();
      if (!document || !(await make(document))) {
        if (!made.length) return null;
        // Taking the parts back would wipe what was said about the one that failed.
        const why = trouble();
        await takeBack();
        if (why) refuse(why);
        return null;
      }
      made.push({ id, document, from });
    }
    const did = made.map(({ id, document, from }) => ({ id, from, to: document.revision() }));
    if (lastly)
      try {
        await lastly();
      } catch (cause) {
        if (made.length) await takeBack();
        throw cause;
      }
    return history.did({ ...whole, parts: did, ...(!whole.deleted && { on: places[0]!.on }) }, places);
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    atHandId: () => atHand,
    atHand: (): D | null => (atHand === null ? null : held.get(atHand)!.document),
    opening: () => opening > 0,
    /** Counts what has to be read before it is known what to take as part of the opening. */
    async meanwhile<Result>(work: () => Promise<Result>): Promise<Result> {
      opening++;
      tell();
      try {
        return await work();
      } finally {
        opening--;
        tell();
      }
    },
    /**
     * Takes a document to hand; `call` tells it what it is called. A warm one is there at once, another one once it has
     * been read; the one at hand stays until then. The answer comes after the reading and says whether it could be.
     */
    async take(id: string, call: (document: D) => void = () => {}): Promise<boolean> {
      const document = hold(id);
      call(document);
      if (document.ready()) {
        const before = atHand,
          reading = document.load();
        atHand = id;
        letGo();
        tell();
        // Busy with something of its own, it is as good as it gets.
        if ((await reading) || document.busy()) return true;
        // One that cannot be read is not held on to: the one before comes back.
        if (atHand === id && before !== null && before !== id && held.has(before)) {
          atHand = before;
          drop(id);
          tell();
        }
        return false;
      }
      opening++;
      tell();
      const loaded = await document.load();
      opening--;
      if (loaded) atHand = id;
      else if (id !== atHand && !document.busy()) drop(id);
      letGo();
      tell();
      return loaded;
    },
    /** Puts documents on one desk, or takes the desk apart with none. From then on one order of undo is theirs. */
    share(desk: string, members: readonly string[]) {
      if (members.length) desks.set(desk, members);
      else desks.delete(desk);
    },
    together,
    open,
    /** The one with this id, if it is held. */
    document: (id: string): D | null => held.get(id)?.document ?? null,
    /** The documents that are open on the desk at hand, the one at hand among them. */
    beside: (): D[] => (atHand === null ? [] : beside(atHand).flatMap(id => held.get(id)?.document ?? [])),
    /** Makes one step in the document at hand. */
    async make(make: (document: D) => Promise<boolean>, title?: string): Promise<boolean> {
      if (atHand === null) return false;
      return (await together([{ id: atHand, make }], title === undefined ? {} : { title })) !== null;
    },
    /** What is shown now, for asking about a step and then taking the same one. */
    inSight,
    /** The next step that way of what is shown, or null without one. */
    upcoming: async (way: Way, sight = inSight()): Promise<Step | null> => sight && history.upcoming(way, sight),
    /** The latest step on another desk, if nothing is left to take back of what is shown; else null. */
    async elsewhere(): Promise<Step | null> {
      const sight = inSight();
      return sight && history.elsewhere(sight);
    },
    /** Takes back, or makes again, what was done last of what is shown; with `only` nothing but that step. */
    async step(way: Way, sight = inSight(), only?: number | null): Promise<boolean> {
      if (!sight) return false;
      const { done, refused } = await history.step(way, sight, only);
      if (refused) refuse(refused);
      return done;
    },
    /** Another window has saved something. */
    async follow() {
      if (atHand !== null) await Promise.all(beside(atHand).map(id => held.get(id)?.document.follow()));
    },
  };
}
export type Hub<D extends HeldDocument> = ReturnType<typeof createHub<D>>;
