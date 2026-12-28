/**
 * The racks that are open, as one thing: the state of the one at hand, the desk it stands on, and what can be done with
 * them.
 */
import { messageOf } from '../../loading/parts.ts';
import type { DeskOp, ModuleChoice, Project } from '../../generated/contracts';
import { tagStep } from '../../model/desk/cableTags.ts';
import { deskOfOne, ownDeskId } from '../../model/desk/ownDesk.ts';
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

const DESK = 'desk/';

export function createRacks(
  racks: Racks,
  histories: Histories,
  desks: DeskKeeping,
  nameOf: (rack: string) => string = rackNameOf,
) {
  const page = createPage();
  const deskDocuments = new Map<string, DeskDocument>();
  const openDesk = (key: string) => {
    const document = createDeskDocument(key.slice(DESK.length), desks.store, desks.histories, page);
    deskDocuments.set(key, document);
    return document;
  };
  const hub = createHub<Session | DeskDocument>({
    create: id =>
      id.startsWith(DESK)
        ? openDesk(id)
        : createSession(id === RACK_ID ? undefined : id, racks, histories, page, nameOf),
    warm: WARM,
    refuse: error => page.set({ error }),
    trouble: () => page.state().error,
    journal: desk => desks.journal(desk.slice(DESK.length)),
    gone: () => desks.deletedRacks(),
  });
  /** The desk each rack stands on, by the rack's id. */
  const onDesk = new Map<string, string>();
  /** The racks whose desk has been looked for. */
  const sought = new Set<string>();
  const rackAtHand = () => hub.atHandId() ?? RACK_ID;
  const session = () => hub.atHand() as Session | null;
  const deskDocument = () => deskDocuments.get(onDesk.get(rackAtHand()) ?? '') ?? null;

  /**
   * From now on the desk and its racks share one order of undo. Each of them is known to stand on it, so that taking
   * another one to hand finds the desk at once and shows the same desk all along.
   */
  function join(key: string, rack: string, members: readonly (string | undefined)[]) {
    const racks = [rack, ...members.filter(member => member !== undefined && member !== rack)] as string[];
    for (const member of racks) onDesk.set(member, key);
    hub.share(key, [key, ...racks]);
  }
  /** The desk is not there for this rack any more: from now on each of its racks undoes on its own. */
  function leave(key: string) {
    for (const [rack, desk] of onDesk) if (desk === key) onDesk.delete(rack);
    hub.share(key, []);
    tell();
  }
  const keptDesks = async () => (await desks.store.loadDesks()).desks.map(({ desk }) => desk);
  /** The desk a rack stands on or is to stand on: the one it is known on, or else its own. */
  const deskIdOf = async (rack: string) => onDesk.get(rack)?.slice(DESK.length) ?? ownDeskId(rack, await keptDesks());

  /** Looks for the desk of the rack at hand, and reads it if there is one. */
  async function findDesk() {
    const rack = rackAtHand(),
      before = onDesk.get(rack),
      // One that is only now coming into being is not one that was taken away.
      wasKept = !!deskDocuments.get(before ?? '')?.revision();
    try {
      const kept = await keptDesks(),
        id = ownDeskId(rack, kept),
        found = kept.find(desk => desk.id === id && desk.things.some(thing => thing.rack === rack)),
        // One that was left bare is not kept any more, but the steps that led there can still be taken back.
        left = found ? null : await desks.histories.read(id),
        key = found || left?.etag === '' ? DESK + id : undefined;
      if (before !== undefined && before !== key && wasKept) leave(before);
      if (!key) return;
      join(key, rack, found?.things.map(thing => thing.rack) ?? []);
      await (await hub.open(key))?.follow();
      await gather();
    } catch (cause) {
      page.set({ error: messageOf(cause) });
    } finally {
      if (!sought.has(rack)) {
        sought.add(rack);
        tell();
      }
    }
  }
  /** Opens every rack that stands on the desk of the rack at hand, so that it is shown as it is and changes with it. */
  async function gather() {
    const key = onDesk.get(rackAtHand()),
      racks =
        deskDocument()
          ?.state()
          .desk.things.flatMap(thing => thing.rack ?? []) ?? [];
    if (key) {
      join(key, rackAtHand(), racks);
      // One that is gone is left out; its thing stays on the desk, in case it comes back.
      await Promise.all(racks.map(rack => hub.open(rack)));
    }
    tell();
  }
  const gathered = async (made: Promise<boolean>) => {
    const done = await made;
    if (done) await gather();
    return done;
  };
  /**
   * The desk of the rack at hand, which comes into being here if it has none, with what has to be done first so that the
   * rack stands on it.
   */
  async function ensureDesk(): Promise<{ key: string; first: DeskOp[] } | null> {
    const rack = rackAtHand(),
      key = DESK + (await deskIdOf(rack));
    join(key, rack, []);
    const document = (await hub.open(key)) as DeskDocument | null;
    if (!document) return null;
    const { things } = document.state().desk;
    if (things.some(thing => thing.rack === rack)) return { key, first: [] };
    // Only the first thing is called like its rack: a later one may find that name taken by a swapped rack.
    const thing = deskOfOne(rack).things[0]!;
    return { key, first: [{ put: { thing: things.length ? { ...thing, id: crypto.randomUUID() } : thing } }] };
  }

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
    if (way === 'redo' && racks.includes(rackAtHand())) {
      const next =
        deskDocument()
          ?.state()
          .desk.things.find(({ rack }) => rack && !racks.includes(rack))?.rack ?? RACK_ID;
      if (!(await take(next === RACK_ID ? null : { rack: next }))) return false;
    }
    await desks.setDeleted(racks, way === 'redo');
    await gather();
    return true;
  }

  /** The rack that was asked for last, for another try if none could be opened yet. */
  let wanted: Document | null = null;
  const take = async (document: Document | null) => {
    wanted = document;
    const taken = await hub.take(document?.rack ?? RACK_ID, held => (held as Session).take(document));
    if (taken) void findDesk();
    return taken;
  };

  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach(listener => listener());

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
    const next = new Map(
      (deskDocument()?.state().desk.things ?? []).flatMap(({ rack }): [string, Project][] => {
        const held = rack && rack !== rackAtHand() ? (hub.document(rack) as Session | null) : null,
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
    const desk = await ensureDesk();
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
    const rack = rackAtHand(),
      desk = await ensureDesk();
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
      listeners.add(listener);
      const unheard = [hub.subscribe(listener), page.subscribe(listener)];
      return () => {
        listeners.delete(listener);
        unheard.forEach(stop => stop());
      };
    },
    take,
    /** Reads the rack at hand again. */
    reload: () => session()?.load() ?? take(wanted?.rack ? wanted : null),
    /** Another window has saved something, maybe the desk itself. */
    async follow() {
      await hub.follow();
      await findDesk();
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
    deskSought: () => sought.has(rackAtHand()),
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
      const key = DESK + (typeof desk === 'string' ? desk : await deskIdOf(desk.ownOf));
      for (const rack of members) join(key, rack, members);
      const parts = changed.map(({ id, change, arrived }) => ({
        id,
        make(held: Session | DeskDocument) {
          const rack = held as Session;
          // One that was not at hand yet has to be told which it is.
          if (rack !== session()) rack.take(id === RACK_ID ? null : { rack: id });
          return rack.commit(change, undefined, { title, arrived });
        },
      }));
      if (ops.length) parts.push({ id: key, make: held => (held as DeskDocument).apply(ops, title) });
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
