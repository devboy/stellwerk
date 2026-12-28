/**
 * What is in view: which rack, and which desk it stands on. It takes racks to hand, looks for their desks, makes one
 * come into being and brings in what else stands on it. It alone says which documents share a desk. Of the documents it
 * knows only what the hub does with any.
 */
import type { Desk, DeskOp } from '../../generated/contracts';
import { messageOf } from '../../loading/parts.ts';
import { deskOfOne, ownDeskId } from '../../model/desk/ownDesk.ts';
import { RACK_ID } from '../../planning/model/workspace.ts';
import type { HeldDocument, Hub } from '../desk/hub.ts';

export type RackId = string;
export type DeskId = string;
/** The desk is null while it is still looked for, or while the rack has none yet. */
export type InView = { desk: DeskId | null; rack: RackId };

/** What the hub calls the document of a desk begins with this; that of a rack is its id. */
export const DESK = 'desk/';

type Around<D extends HeldDocument> = {
  hub: Pick<Hub<D>, 'atHandId' | 'atHand' | 'take' | 'share' | 'open'>;
  /** The desks as stored now. */
  desksNow(): Promise<readonly Desk[]>;
  /** The document of a desk as it was opened last, if it ever was. */
  deskDocument(desk: DeskId): { revision(): string; state(): { desk: Desk } } | undefined;
  /** Whether a desk that is not kept any more still has steps to take back. */
  stepsLeft(desk: DeskId): Promise<boolean>;
  /** Says what went wrong. */
  refuse(why: string): void;
};

export function createInView<D extends HeldDocument>({ hub, desksNow, deskDocument, stepsLeft, refuse }: Around<D>) {
  /** The desk each rack stands on, by the rack's id. */
  const onDesk = new Map<RackId, DeskId>();
  /** The racks whose desk has been looked for. */
  const sought = new Set<RackId>();
  const listeners = new Set<() => void>();
  const tell = () => listeners.forEach(listener => listener());

  let value: InView = { desk: null, rack: RACK_ID };
  /** The same value for as long as nothing of it changed. */
  function now(): InView {
    const rack = hub.atHandId() ?? RACK_ID,
      desk = onDesk.get(rack) ?? null;
    if (rack !== value.rack || desk !== value.desk) value = { desk, rack };
    return value;
  }

  /**
   * From now on the desk and its racks share one order of undo. Each of them is known to stand on it, so that taking
   * another one to hand finds the desk at once and shows the same desk all along.
   */
  function join(desk: DeskId, rack: RackId, members: readonly (RackId | undefined)[]) {
    const racks = [rack, ...members.filter(member => member !== undefined && member !== rack)] as RackId[];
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

  /** Looks for the desk of the rack in view, and reads it if there is one. */
  async function findDesk() {
    const { rack, desk: before } = now(),
      // One that is only now coming into being is not one that was taken away.
      wasKept = before !== null && !!deskDocument(before)?.revision();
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
  /** Opens every rack that stands on the desk in view, so that it is shown as it is and changes with it. */
  async function gather() {
    const { rack, desk } = now();
    if (desk !== null) {
      const racks =
        deskDocument(desk)
          ?.state()
          .desk.things.flatMap(thing => thing.rack ?? []) ?? [];
      join(desk, rack, racks);
      // One that is gone is left out; its thing stays on the desk, in case it comes back.
      await Promise.all(racks.map(member => hub.open(member)));
    }
    tell();
  }
  /**
   * The desk of the rack in view, which comes into being here if it has none, by what the hub calls it and with what has
   * to be done first so that the rack stands on it.
   */
  async function ensureDesk(): Promise<{ key: string; first: DeskOp[] } | null> {
    const { rack } = now(),
      desk = await deskIdOf(rack),
      key = DESK + desk;
    join(desk, rack, []);
    if (!(await hub.open(key))) return null;
    const { things } = deskDocument(desk)!.state().desk;
    if (things.some(thing => thing.rack === rack)) return { key, first: [] };
    // Only the first thing is called like its rack: a later one may find that name taken by a swapped rack.
    const thing = deskOfOne(rack).things[0]!;
    return { key, first: [{ put: { thing: things.length ? { ...thing, id: crypto.randomUUID() } : thing } }] };
  }

  /** The rack that was asked for last, for another try if none could be opened yet. */
  let wanted: RackId = RACK_ID;

  return {
    now,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** The document of the rack in view, or null until there is one. */
    document: hub.atHand,
    /**
     * Takes a rack into view, as `hub.take` does: the one before stays until this one has been read, and comes back if
     * it cannot be. Its desk is looked for after the answer.
     */
    async take(rack: RackId, call: (document: D) => void): Promise<boolean> {
      wanted = rack;
      const taken = await hub.take(rack, call);
      if (taken) void findDesk();
      return taken;
    },
    wanted: () => wanted,
    /** Looks again, after another window has saved something. */
    findDesk,
    /** Whether the desk of the rack in view has been looked for, so that having none means there is none. */
    sought: () => sought.has(now().rack),
    gather,
    join,
    deskIdOf,
    ensureDesk,
  };
}
