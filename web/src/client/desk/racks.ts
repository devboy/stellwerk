/**
 * The racks that are open, as one thing: the state of the one in view and of its desk, and what can be done with them.
 * Which those are is said by `inView`.
 */
import type { DeskOp, ModuleChoice, Project } from '../../generated/contracts';
import { tagStep } from '../../model/desk/cableTags.ts';
import { RACK_ID } from '../../planning/model/workspace.ts';
import {
  createSession,
  START,
  type About,
  type Change,
  type Document,
  type Histories,
  type LastChange,
  type Racks,
  type Session,
  type SessionState,
} from '../session.ts';
import { createInView, DESK, type RackId } from '../inView/inView.ts';
import { rackNameOf } from '../rackNames.ts';
import { createPage, type PageState } from '../session/page.ts';
import { createDeskDocument, type DeskDocument, type DeskHistories, type DeskStore } from './deskDocument.ts';
import { createHub } from './hub.ts';
import type { KeptStacks, Way } from './journal.ts';

/** The racks whose deletion the next Undo takes back, and those the next Redo deletes again. */
export type Deletions = Partial<Record<Way, readonly string[]>>;

/** Where desks are, and what is kept beside them in this browser. */
export type DeskKeeping = {
  store: DeskStore;
  histories: DeskHistories;
  journal(desk: string): KeptStacks;
  /** The racks the list has as deleted: they are kept, but nothing of them can be saved. */
  deletedRacks(): Promise<ReadonlySet<string>>;
  setDeleted(racks: readonly string[], deleted: boolean): Promise<void>;
  /** A deletion is in no document's history, so it is kept here, also for after a reload. */
  deletions: { read(): Promise<Deletions | null>; keep(deletions: Deletions): Promise<void> };
};

/** One step over a desk and several of its racks, which need not be at hand: the desk may not be kept yet. */
export type TogetherStep = {
  /** The desk by its id, or the own one of a rack, where the step was made up without knowing it. */
  desk: string | { ownOf: string };
  title: string;
  ops: DeskOp[];
  /** The racks that stand on the desk after the step; from now on they share one order of undo. */
  members: readonly string[];
  /** The racks the step changes, each with what a file brought along. */
  racks: readonly { id: string; change: Change; arrived: readonly string[] }[];
};

/** How many racks stay open beside the one at hand, with their histories in memory. */
const WARM = 4;

/** A session knows the first rack as no document of its own. */
const documentOf = (rack: RackId): Document | null => (rack === RACK_ID ? null : { rack });

export function createRacks(
  racks: Racks,
  histories: Histories,
  desks: DeskKeeping,
  nameOf: (rack: string) => string = rackNameOf,
) {
  const page = createPage();
  const deskDocuments = new Map<string, DeskDocument>();
  const openDesk = (id: string) => {
    const document = createDeskDocument(id, desks.store, desks.histories, page);
    deskDocuments.set(id, document);
    return document;
  };
  const hub = createHub<Session | DeskDocument>({
    create: id =>
      id.startsWith(DESK)
        ? openDesk(id.slice(DESK.length))
        : createSession(id === RACK_ID ? undefined : id, racks, histories, page, nameOf),
    warm: WARM,
    refuse: error => page.set({ error }),
    trouble: () => page.state().error,
    journal: desk => desks.journal(desk.slice(DESK.length)),
    gone: () => desks.deletedRacks(),
  });
  const view = createInView({
    hub,
    desksNow: async () => (await desks.store.desksNow()).desks.map(({ desk }) => desk),
    deskDocument: desk => deskDocuments.get(desk),
    stepsLeft: async desk => (await desks.histories.read(desk))?.etag === '',
    refuse: error => page.set({ error }),
  });
  const session = () => view.document() as Session | null;
  const deskDocument = () => {
    const { desk } = view.now();
    return desk === null ? null : (deskDocuments.get(desk) ?? null);
  };
  const gathered = async (made: Promise<boolean>) => {
    const done = await made;
    if (done) await view.gather();
    return done;
  };

  /** What no document's history has, until anything else is done. */
  let deletions: Deletions = {},
    changed = false;
  const read = desks.deletions.read().then(kept => {
    if (!changed) deletions = kept ?? {};
  });
  const keepDeletions = (next: Deletions) => {
    changed = true;
    deletions = next;
    void desks.deletions.keep(next);
  };
  const anew = () => {
    changed = true;
    if (deletions.undo || deletions.redo) keepDeletions({});
  };
  async function step(way: Way): Promise<boolean> {
    await read;
    const racks = deletions[way];
    if (!racks) return gathered(hub.step(way));
    keepDeletions({ [way === 'undo' ? 'redo' : 'undo']: racks });
    // The one that goes may have been taken to hand again meanwhile.
    if (way === 'redo' && racks.includes(view.now().rack)) {
      const next =
        deskDocument()
          ?.state()
          .desk.things.find(({ rack }) => rack && !racks.includes(rack))?.rack ?? RACK_ID;
      if (!(await take(documentOf(next)))) return false;
    }
    await desks.setDeleted(racks, way === 'redo');
    await view.gather();
    return true;
  }

  const take = (document: Document | null) =>
    view.take(document?.rack ?? RACK_ID, held => (held as Session).take(document));

  /** The latest change of any document on the desk at hand, with the rack it was in if that is another one. */
  function latestChange(): LastChange | null {
    let latest: LastChange | null = null;
    for (const document of hub.beside()) {
      const change = document.state().lastChange;
      if (!change || change.serial <= (latest?.serial ?? 0)) continue;
      const isHere = document === session() || document === deskDocument();
      latest = isHere ? change : { ...change, in: (document as Session).rack };
    }
    return latest;
  }

  let others: ReadonlyMap<string, Project> = new Map();
  /** The other racks of the desk as they are now; the same map as long as none of them changed. */
  function beside(): ReadonlyMap<string, Project> {
    const inView = view.now().rack,
      next = new Map(
        (deskDocument()?.state().desk.things ?? []).flatMap(({ rack }): [string, Project][] => {
          const held = rack && rack !== inView ? (hub.document(rack) as Session | null) : null,
            project = held?.state().snapshot?.project;
          return project ? [[rack!, project]] : [];
        }),
      );
    if (next.size !== others.size || [...next].some(([rack, project]) => others.get(rack) !== project)) others = next;
    return others;
  }

  let shown: {
    session: SessionState | null;
    page: PageState;
    opening: boolean;
    serial?: number;
    state: SessionState;
  } | null = null;
  const state = (): SessionState => {
    const own = session()?.state() ?? null,
      opening = hub.opening(),
      common = page.state(),
      lastChange = latestChange();
    if (
      shown?.session !== own ||
      shown.opening !== opening ||
      shown.page !== common ||
      shown.serial !== lastChange?.serial
    ) {
      const held = own ?? { ...START, ...common };
      shown = {
        session: own,
        opening,
        page: common,
        serial: lastChange?.serial,
        state: { ...held, lastChange, busy: held.busy || opening },
      };
    }
    return shown.state;
  };

  function commit(change: Change, lead?: ReadonlySet<string>, named?: Omit<About, 'lead'>) {
    anew();
    return hub.make(held => (held as Session).commit(change, lead, named));
  }
  /** One change of the desk, which is one undo. */
  async function changeDesk(ops: DeskOp[], title: string): Promise<boolean> {
    anew();
    const desk = await view.ensureDesk();
    return (
      desk !== null &&
      gathered(
        hub.together([
          { id: desk.key, make: document => (document as DeskDocument).apply([...desk.first, ...ops], title) },
        ]),
      )
    );
  }
  /** One step in the rack at hand and on its desk, as when a cable moves from the one to the other. */
  async function changeBoth(change: Change, ops: DeskOp[], title: string): Promise<boolean> {
    anew();
    const { rack } = view.now(),
      desk = await view.ensureDesk();
    return (
      desk !== null &&
      hub.together([
        { id: rack, make: held => (held as Session).commit(change, undefined, { title }) },
        { id: desk.key, make: document => (document as DeskDocument).apply([...desk.first, ...ops], title) },
      ])
    );
  }

  return {
    state,
    subscribe(listener: () => void) {
      const unheard = [view.subscribe(listener), hub.subscribe(listener), page.subscribe(listener)];
      return () => unheard.forEach(stop => stop());
    },
    take,
    /** Reads the rack at hand again. */
    reload: () => session()?.load() ?? take(documentOf(view.wanted())),
    /** Another window has saved something, maybe the desk itself. */
    async follow() {
      await hub.follow();
      await view.findDesk();
    },
    commit,
    applyBundle(bundle: File, choices: ModuleChoice[], target: Project, matches: (stored: Project) => boolean) {
      anew();
      return hub.make(held => (held as Session).applyBundle(bundle, choices, target, matches));
    },
    /** These racks have just been deleted, which the next Undo takes back and the Redo after it does again. */
    deleted(racks: readonly string[]) {
      keepDeletions({ undo: racks });
    },
    /** Whether the desk of the rack at hand has been looked for, so that having none means there is none. */
    deskSought: view.sought,
    /** The desk of the rack at hand, or null while it has none. */
    desk: () => deskDocument()?.state() ?? null,
    others: beside,
    changeDesk,
    changeBoth,
    /**
     * One change of tags, of cables in the rack at hand and of its desk alike. `edit` gets the rack with the tags of both,
     * as they are when its turn comes.
     */
    async changeTags(edit: Change, title?: string): Promise<boolean> {
      const rack = session()?.state().snapshot?.project,
        desk = deskDocument()?.state().desk,
        about = title === undefined ? undefined : { title };
      if (!rack || !desk) return commit(edit, undefined, about);
      const step = tagStep(rack, desk, edit),
        name = title ?? step.title;
      if (!step.ops.length) return commit(step.rack ?? (current => current), undefined, about);
      return step.rack ? changeBoth(step.rack, step.ops, name) : changeDesk(step.ops, name);
    },
    async changeTogether({ desk, title, ops, members, racks: changed }: TogetherStep): Promise<boolean> {
      anew();
      const id = typeof desk === 'string' ? desk : await view.deskIdOf(desk.ownOf);
      for (const rack of members) view.join(id, rack, members);
      const parts = changed.map(({ id, change, arrived }) => ({
        id,
        make(held: Session | DeskDocument) {
          const rack = held as Session;
          // One that was not at hand yet has to be told which it is.
          if (rack !== session()) rack.take(id === RACK_ID ? null : { rack: id });
          return rack.commit(change, undefined, { title, arrived });
        },
      }));
      if (ops.length) parts.push({ id: DESK + id, make: held => (held as DeskDocument).apply(ops, title) });
      return !parts.length || gathered(hub.together(parts));
    },
    /** The racks the next step that way would change, each as it is and as it would be. A step of a desk has none. */
    async upcoming(way: Way): Promise<{ rack: string; now: Project; then: Project }[]> {
      await read;
      if (deletions[way]) return [];
      return (await hub.upcoming(way)).flatMap(id => {
        if (id.startsWith(DESK)) return [];
        const held = hub.document(id) as Session | null,
          state = held?.state(),
          then = state?.[way === 'undo' ? 'past' : 'future'].at(-1);
        return state?.snapshot && then ? [{ rack: id, now: state.snapshot.project, then }] : [];
      });
    },
    undo: () => step('undo'),
    redo: () => step('redo'),
    discardRecovery: () => page.set({ recoveryDraft: null, recoveryImportFile: null, recoveryFrom: null, error: '' }),
    dismissError: () => page.set({ error: '' }),
    dismissLastChange: () => hub.beside().forEach(document => document.dismissLastChange()),
  };
}
