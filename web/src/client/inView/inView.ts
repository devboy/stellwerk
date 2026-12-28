/**
 * What is in view: which rack and which desk it stands on, or a desk by itself. It takes racks and desks to hand, looks
 * for the desks of racks, makes one come into being and brings in what else stands on it. It alone says which documents
 * share a desk. Of the documents it knows only what the hub does with any.
 */
import type { Desk, DeskOp } from '../../generated/contracts';
import type { Document } from '../session';
import { messageOf } from '../../loading/parts.ts';
import { deskOfOne, ownDeskId } from '../../model/desk/ownDesk.ts';
import { RACK_ID } from '../../planning/model/workspace.ts';
import type { HeldDocument, Hub } from '../desk/hub.ts';

export type RackId = string;
export type DeskId = string;
/**
 * A rack and its desk, which is null while it is still looked for or while the rack has none yet; or a desk by itself,
 * on which no rack stands that can be read.
 */
export type InView = { rack: RackId; desk: DeskId | null } | { rack: null; desk: DeskId };

/** What the hub calls the document of a desk begins with this; that of a rack is its id. */
export const DESK = 'desk/';

/** The id of the rack a document is, where null is the live one. */
export const rackOfDocument = (document: Document | null): RackId => document?.rack ?? RACK_ID;

/** What the hub calls what is in view. */
export const keyOf = ({ rack, desk }: InView): string => rack ?? DESK + desk;

type Around<D extends HeldDocument> = {
  hub: Pick<Hub<D>, 'atHandId' | 'opening' | 'meanwhile' | 'take' | 'share' | 'open' | 'document'>;
  /** Tells the document of a rack which it is, as it comes to hand. */
  named(rack: RackId): (document: D) => void;
  /** The desks as stored now. */
  desksNow(): Promise<readonly Desk[]>;
  /** The document of a desk as it was opened last, if it ever was. */
  deskDocument(desk: DeskId): { revision(): string; state(): { desk: Desk } } | undefined;
  /** Whether a desk that is not kept any more still has steps to take back. */
  stepsLeft(desk: DeskId): Promise<boolean>;
  /** The racks that are deleted, which count as not there. */
  deleted(): Promise<ReadonlySet<string>>;
  /** Says what went wrong. */
  refuse(why: string): void;
};

export function createInView<D extends HeldDocument>(around: Around<D>) {
  const { hub, named, desksNow, deskDocument, stepsLeft, deleted, refuse } = around;
  /** The desk each rack stands on, by the rack's id. */
  const onDesk = new Map<RackId, DeskId>();
  /** The racks whose desk has been looked for. */
  const sought = new Set<RackId>();
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach(listener => listener());

  let value: InView = { rack: RACK_ID, desk: null };
  /** The same value for as long as nothing of it changed. */
  function now(): InView {
    const key = hub.atHandId() ?? RACK_ID;
    if (key.startsWith(DESK)) {
      const desk = key.slice(DESK.length);
      if (value.rack !== null || value.desk !== desk) value = { rack: null, desk };
    } else {
      const desk = onDesk.get(key) ?? null;
      if (value.rack !== key || value.desk !== desk) value = { rack: key, desk };
    }
    return value;
  }

  /** The racks that stand on the desk, as its document has it. */
  const standing = (desk: DeskId): RackId[] =>
    deskDocument(desk)
      ?.state()
      .desk.things.flatMap(thing => thing.rack ?? []) ?? [];

  /**
   * From now on the desk and its racks share one order of undo. Each of them is known to stand on it, so that taking
   * another one to hand finds the desk at once and shows the same desk all along.
   */
  function join(desk: DeskId, rack: RackId | null, members: readonly (RackId | undefined)[]) {
    const racks = members.filter(member => member !== undefined && member !== rack) as RackId[];
    if (rack !== null) racks.unshift(rack);
    for (const member of racks) onDesk.set(member, desk);
    hub.share(DESK + desk, [DESK + desk, ...racks]);
  }
  /** The desk is not there for this rack any more: from now on each of its racks undoes on its own. */
  function leave(desk: DeskId) {
    for (const [rack, stoodOn] of onDesk) if (stoodOn === desk) onDesk.delete(rack);
    hub.share(DESK + desk, []);
    tell();
  }
  /** The desk a rack stands on or is to stand on: the one it is known on, or else its own. */
  const deskIdOf = async (rack: RackId): Promise<DeskId> => onDesk.get(rack) ?? ownDeskId(rack, await desksNow());

  /** What was asked for last, by what the hub calls it, for another try if it could not be opened. */
  let wanted: string = RACK_ID;

  /** As `hub.take`, for a rack. Its desk is looked for after the answer. */
  async function take(rack: RackId, call: (document: D) => void): Promise<boolean> {
    wanted = rack;
    const taken = await hub.take(rack, call);
    if (taken) void findDesk();
    return taken;
  }
  /** The first of these racks, which have been opened, that is there and could be read. */
  async function readable(racks: readonly RackId[]): Promise<RackId | undefined> {
    if (!racks.length) return undefined;
    const gone = await deleted();
    return racks.find(rack => !gone.has(rack) && hub.document(rack));
  }
  /**
   * Opens a desk. If a rack that can be read stands on it, that rack is taken to hand, and only else the desk itself.
   * What was in view stays until then.
   */
  async function takeDesk(desk: DeskId): Promise<boolean> {
    const key = DESK + desk;
    wanted = key;
    try {
      const found = await hub.meanwhile(async () => {
        const document = await hub.open(key);
        if (!document) return null;
        await document.follow();
        const racks = standing(desk);
        await Promise.all(racks.map(member => hub.open(member)));
        return { racks, rack: await readable(racks) };
      });
      if (!found) return false;
      // Something else was asked for meanwhile, which comes instead.
      if (wanted !== key) return true;
      join(desk, found.rack ?? null, found.racks);
      if (found.rack !== undefined) return take(found.rack, named(found.rack));
      return await hub.take(key);
    } catch (cause) {
      refuse(messageOf(cause));
      return false;
    }
  }

  /** Looks for the desk of the rack in view, and reads it if there is one. A desk by itself is only brought up to date. */
  async function findDesk() {
    const { rack, desk: before } = now();
    if (rack === null) {
      // One that is not kept is not left for that: it stays for as long as it is in view.
      await (await hub.open(DESK + before))?.follow();
      return gather();
    }
    // One that is only now coming into being is not one that was taken away.
    const wasKept = before !== null && !!deskDocument(before)?.revision();
    try {
      const kept = await desksNow(),
        id = ownDeskId(rack, kept),
        found = kept.find(desk => desk.id === id && desk.things.some(thing => thing.rack === rack)),
        // One that was left bare is not kept any more, but the steps that led there can still be taken back.
        desk = found || (await stepsLeft(id)) ? id : null;
      if (before !== null && before !== desk && wasKept) leave(before);
      if (desk === null) return;
      join(desk, rack, found?.things.map(thing => thing.rack) ?? []);
      await (await hub.open(DESK + desk))?.follow();
      await gather();
    } catch (cause) {
      refuse(messageOf(cause));
    } finally {
      if (!sought.has(rack)) {
        sought.add(rack);
        tell();
      }
    }
  }
  /**
   * Opens every rack that stands on the desk in view, so that it is shown as it is and changes with it. A rack that
   * arrives on a desk by itself comes to hand.
   */
  async function gather() {
    const { rack, desk } = now();
    if (desk !== null) {
      const racks = standing(desk);
      join(desk, rack, racks);
      // One that is gone is left out; its thing stays on the desk, in case it comes back.
      await Promise.all(racks.map(member => hub.open(member)));
      if (rack === null) await arrive(desk, racks);
    }
    tell();
  }
  async function arrive(desk: DeskId, racks: readonly RackId[]) {
    try {
      const rack = await readable(racks),
        at = now();
      // Unless something else has been taken meanwhile, or is being read.
      if (rack === undefined || at.rack !== null || at.desk !== desk || hub.opening()) return;
      join(desk, rack, racks);
      await take(rack, named(rack));
    } catch (cause) {
      refuse(messageOf(cause));
    }
  }
  /**
   * With the last rack gone from the desk in view, the desk stays. The rack in view has gone if it does not stand on the
   * kept desk any more, or, where one may just have been deleted, if it is deleted.
   */
  async function stay(deletion: boolean) {
    const { rack, desk } = now();
    if (rack === null || desk === null || !deskDocument(desk)?.revision()) return;
    const racks = standing(desk);
    if (!deletion && racks.includes(rack)) return;
    try {
      const gone = await deleted();
      if (racks.some(member => !gone.has(member))) return;
      const at = now();
      if (at.rack !== rack || at.desk !== desk) return;
      wanted = DESK + desk;
      await hub.take(wanted);
      tell();
    } catch (cause) {
      refuse(messageOf(cause));
    }
  }
  /**
   * The desk in view or that of the rack in view, which comes into being here if it has none, by what the hub calls it
   * and with what has to be done first so that the rack stands on it.
   */
  async function ensureDesk(): Promise<{ key: string; first: DeskOp[] } | null> {
    const { rack, desk: here } = now(),
      desk = rack === null ? here : await deskIdOf(rack),
      key = DESK + desk;
    if (rack !== null) join(desk, rack, []);
    if (!(await hub.open(key))) return null;
    const { things } = deskDocument(desk)!.state().desk;
    if (rack === null || things.some(thing => thing.rack === rack)) return { key, first: [] };
    // Only the first thing is called like its rack: a later one may find that name taken by a swapped rack.
    const thing = deskOfOne(rack).things[0]!;
    return { key, first: [{ put: { thing: things.length ? { ...thing, id: crypto.randomUUID() } : thing } }] };
  }

  return {
    now,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /**
     * Takes a rack into view, as `hub.take` does: the one before stays until this one has been read, and comes back if
     * it cannot be. Its desk is looked for after the answer.
     */
    take,
    takeDesk,
    /** Takes what was asked for last once more. */
    again: () => (wanted.startsWith(DESK) ? takeDesk(wanted.slice(DESK.length)) : take(wanted, named(wanted))),
    /** Looks again, after another window has saved something. */
    findDesk,
    /** Whether the desk of the rack in view has been looked for, so that having none means there is none. */
    sought() {
      const { rack } = now();
      return rack === null || sought.has(rack);
    },
    gather,
    stay,
    join,
    deskIdOf,
    ensureDesk,
  };
}
