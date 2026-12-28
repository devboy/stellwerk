/**
 * The racks that are open, as one thing: the state of the one in view and of its desk, or of a desk by itself, and what
 * can be done with them. Which those are is said by `inView`.
 */
import type { Desk, DeskOp, ModuleChoice, Project } from '../../generated/contracts';
import { tagStep, type TagEdit } from '../../model/desk/cableTags.ts';
import { deskInSight, sparingUnseen } from '../../model/desk/inSight.ts';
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
import { createKeptSteps, type StepRecords } from '../history/keptSteps.ts';
import type { Moved, Step, Way } from '../history/steps.ts';
import { createInView, DESK, type RackId } from '../inView/inView.ts';
import { emptyDesk, ownDeskId } from '../../model/desk/ownDesk.ts';
import { rackNameOf } from '../rackNames.ts';
import { nextSerial } from '../session/history.ts';
import { createPage, type PageState } from '../session/page.ts';
import { createDeskDocument, type DeskDocument, type DeskHistories, type DeskStore } from './deskDocument.ts';
import { createHub } from './hub.ts';

/** Where desks are, and what is kept beside them in this browser. */
export type DeskKeeping = {
  store: DeskStore;
  histories: DeskHistories;
  /** The one list of steps of all racks and desks. */
  steps: StepRecords;
  /** The racks the list has as deleted: they are kept, but nothing of them can be saved. */
  deletedRacks(): Promise<ReadonlySet<string>>;
  setDeleted(racks: readonly string[], deleted: boolean): Promise<void>;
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

/** Where the last change was made: a desk as it is seen, or a rack that stands on none. */
export type Elsewhere = { desk: Desk } | { rack: RackId; document: Document | null };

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
    steps: createKeptSteps(desks.steps),
    list: {
      deleted: () => desks.deletedRacks(),
      setDeleted: (racks, deleted) => desks.setDeleted(racks, deleted),
    },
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
  const gathered = async (made: Promise<number | null>) => {
    const step = await made;
    if (step !== null) {
      await view.gather();
      await view.stay(false);
    }
    return step;
  };

  /** Where a step was made, as that is now: a rack may have come to a desk since, or been left alone. */
  async function placeOf({ on }: Step): Promise<Elsewhere> {
    const [{ desks: stored }, gone] = await Promise.all([desks.store.desksNow(), desks.deletedRacks()]);
    const kept = stored.map(({ desk }) => desk),
      id = on!.startsWith(DESK) ? on!.slice(DESK.length) : null,
      found = kept.find(desk => (id === null ? desk.things.some(thing => thing.rack === on) : desk.id === id));
    if (found) return { desk: { ...found, things: found.things.filter(({ rack }) => !rack || !gone.has(rack)) } };
    const alone = (rack: RackId): Elsewhere => ({ rack, document: documentOf(rack) });
    if (id === null) return alone(on!);
    // The own desk of a rack that was left by itself is not kept: it is the rack that one goes to.
    const rack = /^on-(.+?)(-\d{1,3})?$/.exec(id)?.[1];
    if (rack && ownDeskId(rack, kept) === id && !gone.has(rack) && (await hub.open(rack))) return alone(rack);
    return { desk: emptyDesk(id) };
  }

  async function step(way: Way, only?: number | null): Promise<boolean> {
    const sight = hub.inSight(),
      next = await hub.upcoming(way, sight),
      inView = view.now().rack,
      // The one that goes may have been taken to hand again meanwhile.
      goes = way === 'redo' && inView !== null && !!next?.deleted?.includes(inView);
    if (goes && !next!.parts.length) {
      const kept = deskDocument()?.state(),
        gone = await desks.deletedRacks(),
        other = kept?.desk.things.find(({ rack }) => rack && !next!.deleted!.includes(rack) && !gone.has(rack))?.rack;
      // A kept desk stays; a rack without one gives way to the one it did before, or else to the first one.
      const instead = other ?? next!.moved?.to ?? RACK_ID;
      if ((other || !kept?.revision) && !(await take(documentOf(instead)))) return false;
    }
    if (!(await hub.step(way, sight, only))) return false;
    await view.gather();
    await view.stay(goes);
    if (way === 'undo' && next?.moved) await take(documentOf(next.moved.from));
    // A step of the list may change no document in view, which would say nothing.
    listChange = next?.deleted
      ? { serial: nextSerial(), how: way === 'undo' ? 'undone' : 'redone', title: next.title ?? 'Deleted a rack' }
      : null;
    listeners.forEach(listener => listener());
    return true;
  }

  /** The last step of the list of desks and racks that was taken back or made again. */
  let listChange: LastChange | null = null;
  function dismissLastChange() {
    hub.beside().forEach(document => document.dismissLastChange());
    if (!listChange) return;
    listChange = null;
    listeners.forEach(listener => listener());
  }

  let deletedElsewhere: RackId | null = null;
  const listeners = new Set<() => void>();
  /** Notes whether another window has deleted the rack that was in view, or the one noted is back. */
  async function lookForDeleted(rack: RackId | null) {
    // A list that cannot be read is said by whoever shows it.
    const gone = await desks.deletedRacks().catch(() => null);
    if (!gone) return;
    const next = [rack, deletedElsewhere].find(id => id !== null && gone.has(id)) ?? null;
    if (next === deletedElsewhere) return;
    deletedElsewhere = next;
    listeners.forEach(listener => listener());
  }

  /** The changes of a desk as it is seen: the cables of a deleted rack, which are not, keep their tags. */
  async function forKept(desk: string, ops: DeskOp[]): Promise<DeskOp[]> {
    const kept = deskDocuments.get(desk)?.state().desk,
      { rack } = view.now();
    if (
      !ops.some(({ tag, dropTag }) => tag || dropTag) ||
      !kept?.things.some(thing => thing.rack && thing.rack !== rack)
    )
      return ops;
    return sparingUnseen(ops, kept, deskInSight(kept, await desks.deletedRacks(), rack));
  }

  const take = (document: Document | null) =>
    view.take(document?.rack ?? RACK_ID, held => sessionOf(held)?.take(document));

  /** The latest change of the list or of any document on the desk at hand, with its rack if that is another one. */
  function latestChange(): LastChange | null {
    let latest = listChange;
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
    return hub.make(
      inRack(rack => rack.commit(change, lead, named)),
      named?.title,
    );
  }
  /** One change of the desk, which is one undo. */
  async function changeDesk(ops: DeskOp[], title: string): Promise<boolean> {
    const desk = await view.ensureDesk();
    if (desk === null) return false;
    const all = [...desk.first, ...(await forKept(desk.key.slice(DESK.length), ops))];
    const made = hub.together([{ id: desk.key, make: onDesk(held => held.apply(all, title)) }], { title });
    return (await gathered(made)) !== null;
  }
  /**
   * One change of any kept desk, and with it the deletion of these racks, which the next Undo takes back also while
   * another desk is in view.
   */
  async function changeKept(
    id: string,
    title: string,
    opsFor: (desk: Desk) => DeskOp[],
    racks: readonly string[] = [],
  ): Promise<number | null> {
    const key = DESK + id,
      held = await hub.open(key);
    if (!held) return null;
    await held.follow();
    const desk = deskDocuments.get(id)?.state().desk,
      ops = desk ? opsFor(desk) : [];
    if (!ops.length) return null;
    const made = onDesk(desk => desk.apply(ops, title)),
      lastly = racks.length ? () => desks.setDeleted(racks, true) : undefined;
    try {
      return await gathered(hub.together([{ id: key, make: made }], { title, deleted: racks, lastly }));
    } catch (cause) {
      page.set({ error: messageOf(cause) });
      return null;
    }
  }
  /** One step in the rack at hand and on its desk, as when a cable moves from the one to the other. */
  async function changeBoth(change: Change, ops: DeskOp[], title: string): Promise<boolean> {
    const { rack } = view.now();
    if (rack === null) return false;
    const desk = await view.ensureDesk();
    if (desk === null) return false;
    const all = [...desk.first, ...(await forKept(desk.key.slice(DESK.length), ops))];
    const made = await hub.together(
      [
        { id: rack, make: inRack(held => held.commit(change, undefined, { title })) },
        { id: desk.key, make: onDesk(held => held.apply(all, title)) },
      ],
      { title },
    );
    return made !== null;
  }

  return {
    state,
    subscribe(listener: () => void) {
      const unheard = [view.subscribe(listener), hub.subscribe(listener), page.subscribe(listener)];
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        unheard.forEach(stop => stop());
      };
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
      const { rack } = view.now();
      await hub.follow();
      await view.findDesk();
      // It may have deleted the rack in view.
      await view.stay(true);
      await lookForDeleted(rack);
    },
    commit,
    applyBundle(bundle: File, choices: ModuleChoice[], target: Project, matches: (stored: Project) => boolean) {
      return hub.make(inRack(rack => rack.applyBundle(bundle, choices, target, matches)));
    },
    /**
     * These racks have just been deleted in the list, which is one step of Undo. The desk they stood on keeps their places,
     * and stays in view without them.
     */
    async deleted(racks: readonly string[], moved?: Moved): Promise<number> {
      // A deletion is said once, by who asked for it: what was said before it would come up again with its Undo.
      dismissLastChange();
      const noted = hub.together([], { title: 'Deleted a rack', deleted: racks, moved }),
        { rack } = view.now();
      if (rack !== null && racks.includes(rack)) await view.stay(true);
      // A step of no parts is always made.
      return (await noted)!;
    },
    /** Racks have just been brought back in the list. One that stands on the desk in view is there again. */
    async broughtBack() {
      await view.gather();
      await lookForDeleted(null);
    },
    /** The rack that was in view when another window deleted it, until it is brought back. */
    deletedElsewhere: () => deletedElsewhere,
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
     * Takes all that stands on a desk off it, also what is not seen, and its name, and deletes these racks with it. The
     * next Undo takes all of it back, also while another desk is in view.
     */
    async deleteDesk(id: string, racks?: readonly string[]) {
      const step = await changeKept(
        id,
        'Deleted a desk',
        ({ things, name }) => [
          ...things.map(({ id }): DeskOp => ({ takeAway: { thing: id } })),
          ...(name ? [{ rename: { name: '' } }] : []),
        ],
        racks,
      );
      // Said once, like that of a rack.
      if (step !== null) dismissLastChange();
      return step;
    },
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
      const all = await forKept(id, ops);
      if (ops.length) parts.push({ id: DESK + id, make: onDesk(held => held.apply(all, title)) });
      return !parts.length || (await gathered(hub.together(parts, { title }))) !== null;
    },
    /** The racks the next step that way would change, each as it is and as it would be. A step of a desk has none. */
    async upcoming(way: Way): Promise<{ rack: string; now: Project; then: Project }[]> {
      const next = await hub.upcoming(way);
      if (!next || next.deleted) return [];
      return next.parts.flatMap(({ id }) => {
        if (id.startsWith(DESK)) return [];
        const state = sessionOf(hub.document(id))?.state(),
          then = state?.[way === 'undo' ? 'past' : 'future'].at(-1);
        return state?.snapshot && then ? [{ rack: id, now: state.snapshot.project, then }] : [];
      });
    },
    /** Takes back the last change; with `only` that step and no other, which names it as `deleted` or `nextStep` did. */
    undo: (only?: number | null) => step('undo', only),
    /** What names the step that Undo would take back now, or null without one. */
    nextStep: async (): Promise<number | null> => (await hub.upcoming('undo'))?.at ?? null,
    /** With nothing left to undo here: where the last change was made, if that is somewhere one can go. */
    async lastElsewhere(): Promise<Elsewhere | null> {
      const step = await hub.elsewhere();
      // A list that cannot be read is said by whoever shows it.
      return step && placeOf(step).catch(() => null);
    },
    redo: () => step('redo'),
    discardRecovery: () => page.set({ recoveryDraft: null, recoveryImportFile: null, recoveryFrom: null, error: '' }),
    dismissError: () => page.set({ error: '' }),
    dismissLastChange,
  };
}
