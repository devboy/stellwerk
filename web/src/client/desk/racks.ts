/**
 * The racks that are open, as one thing: the state of the one in view and of its desk, or of a desk by itself, and what
 * can be done with them. Which those are is said by `inView`.
 */
import type { Desk, DeskOp, ModuleChoice, Project } from '../../generated/contracts';
import { tagStep, type TagEdit } from '../../model/desk/cableTags.ts';
import { leftWithoutRack } from '../../model/desk/leftDesk.ts';
import { messageOf } from '../session/store.ts';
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

/**
 * The racks whose deletion the next Undo takes back, and those the next Redo deletes again. Beside them the desks that
 * a deletion changed, whose last step goes with it. The lists stay lists: an older tab reads them too.
 */
export type Deletions = Partial<Record<Way, readonly string[]>> & {
  desks?: Partial<Record<Way, readonly string[]>>;
};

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

type Held = Session | DeskDocument;
const sessionOf = (held: Held | null): Session | null => (held && 'rack' in held ? held : null);
/** A part of a step that only the document of a rack can make. */
const inRack = (make: (rack: Session) => Promise<boolean>) => (held: Held) =>
  'rack' in held ? make(held) : Promise.resolve(false);
/** The same of a desk. */
const onDesk = (make: (desk: DeskDocument) => Promise<boolean>) => (held: Held) =>
  'apply' in held ? make(held) : Promise.resolve(false);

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
  const hub = createHub<Held>({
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
  const view = createInView<Held>({
    hub,
    named: rack => held => sessionOf(held)?.take(documentOf(rack)),
    desksNow: async () => (await desks.store.desksNow()).desks.map(({ desk }) => desk),
    deskDocument: desk => deskDocuments.get(desk),
    stepsLeft: async desk => (await desks.histories.read(desk))?.etag === '',
    deleted: () => desks.deletedRacks(),
    refuse: error => page.set({ error }),
  });
  const session = () => sessionOf(hub.atHand());
  const deskDocument = () => {
    const { desk } = view.now();
    return desk === null ? null : (deskDocuments.get(desk) ?? null);
  };
  const gathered = async (made: Promise<boolean>) => {
    const done = await made;
    if (done) {
      await view.gather();
      await view.stay(false);
    }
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
    const on = deletions.desks?.[way] ?? [],
      back = way === 'undo' ? 'redo' : 'undo',
      inView = view.now().rack,
      // The one that goes may have been taken to hand again meanwhile.
      goes = way === 'redo' && inView !== null && racks.includes(inView);
    if (goes && !on.length) {
      const kept = deskDocument()?.state(),
        next = kept?.desk.things.find(({ rack }) => rack && !racks.includes(rack))?.rack;
      // A kept desk stays; a rack without one gives way to the first one.
      if ((next || !kept?.revision) && !(await take(next ? documentOf(next) : null))) return false;
    }
    // What fails leaves the deletion the next step, with nothing of it done.
    const list = async (deleted: boolean) => {
      if (!racks.length) return true;
      try {
        await desks.setDeleted(racks, deleted);
        return true;
      } catch (cause) {
        page.set({ error: messageOf(cause) });
        return false;
      }
    };
    if (!(await list(way === 'redo'))) return false;
    const done: string[] = [];
    for (const desk of on) {
      if (!(await hub.stepOn(DESK + desk, way))) {
        for (const taken of done.reverse()) await hub.stepOn(DESK + taken, back);
        await list(way !== 'redo');
        return false;
      }
      done.push(desk);
    }
    keepDeletions({ [back]: racks, ...(on.length && { desks: { [back]: on } }) });
    await view.gather();
    if (goes) await view.stay(true);
    return true;
  }

  const take = (document: Document | null) =>
    view.take(document?.rack ?? RACK_ID, held => sessionOf(held)?.take(document));

  /** The latest change of any document on the desk at hand, with the rack it was in if that is another one. */
  function latestChange(): LastChange | null {
    let latest: LastChange | null = null;
    for (const document of hub.beside()) {
      const change = document.state().lastChange;
      if (!change || change.serial <= (latest?.serial ?? 0)) continue;
      const isHere = document === session() || document === deskDocument(),
        other = isHere ? null : sessionOf(document);
      latest = other ? { ...change, in: other.rack } : change;
    }
    return latest;
  }

  let others: ReadonlyMap<string, Project> = new Map();
  /** The other racks of the desk as they are now; the same map as long as none of them changed. */
  function beside(): ReadonlyMap<string, Project> {
    const inView = view.now().rack,
      next = new Map(
        (deskDocument()?.state().desk.things ?? []).flatMap(({ rack }): [string, Project][] => {
          const held = rack && rack !== inView ? sessionOf(hub.document(rack)) : null,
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
    saving: boolean;
    serial?: number;
    state: SessionState;
  } | null = null;
  const state = (): SessionState => {
    const own = session()?.state() ?? null,
      opening = hub.opening(),
      common = page.state(),
      // A desk by itself has no session that would say it is being saved.
      saving = !own && !!deskDocument()?.state().busy,
      lastChange = latestChange();
    if (
      shown?.session !== own ||
      shown.opening !== opening ||
      shown.saving !== saving ||
      shown.page !== common ||
      shown.serial !== lastChange?.serial
    ) {
      const held = own ?? { ...START, ...common };
      shown = {
        session: own,
        opening,
        saving,
        page: common,
        serial: lastChange?.serial,
        state: { ...held, lastChange, busy: held.busy || opening || saving },
      };
    }
    return shown.state;
  };

  function commit(change: Change, lead?: ReadonlySet<string>, named?: Omit<About, 'lead'>) {
    if (!session()) return Promise.resolve(false);
    anew();
    return hub.make(inRack(rack => rack.commit(change, lead, named)));
  }
  /** One change of the desk, which is one undo. */
  async function changeDesk(ops: DeskOp[], title: string): Promise<boolean> {
    anew();
    const desk = await view.ensureDesk();
    return (
      desk !== null &&
      gathered(hub.together([{ id: desk.key, make: onDesk(held => held.apply([...desk.first, ...ops], title)) }]))
    );
  }
  /** One change of any kept desk, which the next Undo takes back also while another one is in view. */
  async function changeKept(id: string, title: string, opsFor: (desk: Desk) => DeskOp[]): Promise<boolean> {
    anew();
    const key = DESK + id;
    const held = await hub.open(key);
    if (!held) return false;
    await held.follow();
    const desk = deskDocuments.get(id)?.state().desk,
      ops = desk ? opsFor(desk) : [];
    if (!ops.length) return false;
    const made = onDesk(desk => desk.apply(ops, title));
    const done = await gathered(hub.together([{ id: key, make: made }]));
    if (done) keepDeletions({ undo: [], desks: { undo: [id] } });
    return done;
  }
  /** One step in the rack at hand and on its desk, as when a cable moves from the one to the other. */
  async function changeBoth(change: Change, ops: DeskOp[], title: string): Promise<boolean> {
    const { rack } = view.now();
    if (rack === null) return false;
    anew();
    const desk = await view.ensureDesk();
    return (
      desk !== null &&
      hub.together([
        { id: rack, make: inRack(held => held.commit(change, undefined, { title })) },
        { id: desk.key, make: onDesk(held => held.apply([...desk.first, ...ops], title)) },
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
    /** Opens a desk, with a rack that stands on it at hand if one can be read. */
    takeDesk: view.takeDesk,
    /** What is in view; the same value for as long as nothing of it changed. */
    inView: view.now,
    /** Reads the rack at hand again, or the desk by itself. */
    reload: () => session()?.load() ?? view.again(),
    /** Another window has saved something, maybe the desk itself. */
    async follow() {
      await hub.follow();
      await view.findDesk();
      // It may have deleted the rack in view.
      await view.stay(true);
    },
    commit,
    applyBundle(bundle: File, choices: ModuleChoice[], target: Project, matches: (stored: Project) => boolean) {
      anew();
      return hub.make(inRack(rack => rack.applyBundle(bundle, choices, target, matches)));
    },
    /** These racks have just been deleted, which the next Undo takes back and the Redo after it does again. */
    deleted(racks: readonly string[]) {
      keepDeletions({ undo: racks });
      const { rack } = view.now();
      if (rack !== null && racks.includes(rack)) void view.stay(true);
    },
    /**
     * Deletes racks, by `remove`, as one step of Undo. A desk with devices that this leaves without a rack gives them up
     * first and stays. False if a desk could not be saved; then, and if `remove` fails, nothing is deleted.
     */
    async deleteRacks(racks: readonly string[], remove: () => Promise<unknown>): Promise<boolean> {
      anew();
      const [{ desks: kept }, gone] = await Promise.all([desks.store.desksNow(), desks.deletedRacks()]);
      const left = leftWithoutRack(
        kept.map(({ desk }) => desk),
        new Set(racks),
        gone,
      );
      const done: string[] = [];
      const takeBack = async () => {
        for (const desk of done.reverse()) await hub.stepOn(DESK + desk, 'undo');
      };
      for (const { id, things } of left) {
        const ops = things.flatMap((thing): DeskOp[] => (thing.rack ? [{ takeAway: { thing: thing.id } }] : []));
        const made = onDesk(desk => desk.apply(ops, 'Deleted a rack'));
        if (!(await hub.together([{ id: DESK + id, make: made }]))) {
          await takeBack();
          return false;
        }
        done.push(id);
      }
      try {
        await remove();
      } catch (cause) {
        await takeBack();
        throw cause;
      }
      keepDeletions({ undo: racks, ...(done.length && { desks: { undo: done } }) });
      await view.gather();
      const { rack } = view.now();
      if (rack !== null && racks.includes(rack)) await view.stay(true);
      return true;
    },
    /** Says what went wrong where no document does. */
    fail: (error: string) => page.set({ error }),
    /** Whether the desk of the rack at hand has been looked for, so that having none means there is none. */
    deskSought: view.sought,
    /** The desk in view or that of the rack at hand, or null while there is none. */
    desk: () => deskDocument()?.state() ?? null,
    others: beside,
    changeDesk,
    changeBoth,
    /**
     * Takes all that stands on a desk off it, and its name, which the next Undo takes back also while another desk is in
     * view.
     */
    deleteDesk: (id: string) =>
      changeKept(id, 'Deleted a desk', ({ things, name }) => [
        ...things.map(({ id }): DeskOp => ({ takeAway: { thing: id } })),
        ...(name ? [{ rename: { name: '' } }] : []),
      ]),
    /** Names a desk that is not in view; the one in view is named by the edit, like any change of it. */
    renameDesk: (id: string, name: string) =>
      changeKept(id, 'Renamed a desk', desk => ((desk.name ?? '') === name ? [] : [{ rename: { name } }])),
    /**
     * One change of tags, of cables in the rack at hand and of its desk alike. `edit` gets the rack with the tags of both,
     * or the desk's alone where no rack is in view, as they are when its turn comes.
     */
    async changeTags(edit: TagEdit, title?: string): Promise<boolean> {
      const rack = session()?.state().snapshot?.project ?? null,
        desk = deskDocument()?.state().desk,
        about = title === undefined ? undefined : { title };
      if (!desk) return commit(edit, undefined, about);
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
        make: inRack(rack => {
          // One that was not at hand yet has to be told which it is.
          if (rack !== session()) rack.take(documentOf(id));
          return rack.commit(change, undefined, { title, arrived });
        }),
      }));
      if (ops.length) parts.push({ id: DESK + id, make: onDesk(held => held.apply(ops, title)) });
      return !parts.length || gathered(hub.together(parts));
    },
    /** The racks the next step that way would change, each as it is and as it would be. A step of a desk has none. */
    async upcoming(way: Way): Promise<{ rack: string; now: Project; then: Project }[]> {
      await read;
      if (deletions[way]) return [];
      return (await hub.upcoming(way)).flatMap(id => {
        if (id.startsWith(DESK)) return [];
        const state = sessionOf(hub.document(id))?.state(),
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
