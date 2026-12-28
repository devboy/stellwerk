/**
 * The open documents: which one is at hand, which share a desk and with it a journal, and how long one that was open
 * stays warm. A rack is a document, and so is a desk.
 */
import {
  createJournal,
  type Gone,
  type Journal,
  type KeptStacks,
  type Part,
  type Undoable,
  type Way,
} from './journal.ts';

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

type Options<D> = {
  create(id: string): D;
  /** How many documents stay open beside the one at hand and its desk. */
  warm: number;
  /** Says why a step was not taken. */
  refuse(why: string): void;
  /** What was last said to have gone wrong. */
  trouble(): string;
  /** Where the journal of a desk is kept. */
  journal?(desk: string): KeptStacks;
  /** The documents that are gone for now; a journal passes them over. */
  gone?: Gone;
};

export function createHub<D extends HeldDocument>({ create, warm, refuse, trouble, journal: kept, gone }: Options<D>) {
  /** The one used longest ago comes first. */
  const held = new Map<string, { document: D; unheard: () => void }>();
  const desks = new Map<string, readonly string[]>(),
    journals = new Map<string, Journal>(),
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
  function journalOf(id: string): Journal {
    const desk = deskOf(id),
      key = desk ?? id;
    let journal = journals.get(key);
    // A rack alone has its history, which says the same as a journal would.
    if (!journal)
      journals.set(key, (journal = createJournal(open, desk === undefined ? undefined : kept?.(desk), gone)));
    return journal;
  }

  /** Makes one step of one or two parts. If a part fails, the ones before it are taken back. */
  async function together(parts: readonly Making<D>[]): Promise<boolean> {
    const made: Part[] = [],
      journal = journalOf(parts[0]!.id);
    for (const { id, make } of parts) {
      // A held document is changed in the same turn, so that it is busy before anyone else asks.
      const document = held.get(id)?.document ?? (await open(id)),
        from = document?.revision();
      if (!document || !(await make(document))) {
        if (!made.length) return false;
        // Taking the parts back would wipe what was said about the one that failed.
        const why = trouble();
        for (const part of made.reverse()) await (await open(part.id))?.step('undo', true);
        await journal.did([]);
        if (why) refuse(why);
        return false;
      }
      made.push({ id, from, to: document.revision() });
    }
    await journal.did(made);
    return true;
  }

  /** Takes back, or makes again, what was done last on the desk of this document. */
  async function stepOn(id: string, way: Way): Promise<boolean> {
    const { done, refused } = await journalOf(id).step(way, id, deskOf(id) === undefined);
    if (refused) refuse(refused);
    return done;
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
    /** Puts documents on one desk, or takes the desk apart with none. From then on they share one journal. */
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
    async make(make: (document: D) => Promise<boolean>): Promise<boolean> {
      return atHand === null ? false : together([{ id: atHand, make }]);
    },
    /** The documents the next step that way would change, by their ids. */
    async upcoming(way: Way): Promise<readonly string[]> {
      return atHand === null ? [] : journalOf(atHand).upcoming(way, atHand, deskOf(atHand) === undefined);
    },
    /** Takes back, or makes again, what was done last on the desk at hand. */
    step: async (way: Way): Promise<boolean> => atHand !== null && stepOn(atHand, way),
    stepOn,
    /** Another window has saved something. */
    async follow() {
      if (atHand !== null) await Promise.all(beside(atHand).map(id => held.get(id)?.document.follow()));
    },
  };
}
export type Hub<D extends HeldDocument> = ReturnType<typeof createHub<D>>;
