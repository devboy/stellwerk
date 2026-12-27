import { useEffect, useState } from 'react';
import type { DeskCable, DeskEnd, DeskOp, DeskTag, Endpoint, Project } from '../generated/contracts.ts';
import { otherSide, pluggedSide, type CableSide } from '../model/cableInHand.ts';
import { addCable, removeCables } from '../model/commands.ts';
import { unpluggable } from '../model/cableWords.ts';
import { bringTagsToDesk, taggedTogether } from '../model/desk/cableTags.ts';
import { bringTags, tagsOfCable } from '../model/tags.ts';
import { cableHome, endName, portAt, sameEnd, type DeskParts } from '../model/desk/cables.ts';
import type { HandControl } from '../workbench/useHand.ts';

type Options = {
  hand: HandControl;
  project: Project | undefined;
  parts: DeskParts;
  cables: readonly DeskCable[];
  tags: readonly DeskTag[];
  /** The thing that is the rack at hand. */
  atHand: string;
  change(ops: DeskOp[], title: string): Promise<boolean>;
  /** The rack's part and the desk's part of one step. */
  changeBoth(rack: (project: Project) => Project, ops: DeskOp[], title: string): Promise<boolean>;
  changeRack(work: (project: Project) => Project, title: string): Promise<boolean>;
  notify(text: string): void;
  /** A cable between things went in. */
  onPlugged(cableId: string): void;
};

/** What the rack's own hand does not know: the other end is on another thing, or a cable of the desk is out. */
type Away = { plugged: DeskEnd; moving: DeskCable | null };

/**
 * A cable in the hand on a desk. The rack's hand carries it, loose where the desk has its other end, so that everything
 * said about a cable in the hand goes on holding; only what a jack does is decided here.
 */
export function useDeskCable({
  hand,
  project,
  parts,
  cables,
  tags,
  atHand,
  change,
  changeBoth,
  changeRack,
  notify,
  onPlugged,
}: Options) {
  const [away, setAway] = useState<Away | null>(null);
  const carried = hand.hand.kind === 'cable' ? hand.hand.cable : null;
  useEffect(() => {
    if (!carried) setAway(null);
  }, [!carried]);

  const rackEnd = ({ instanceId, portId }: Endpoint): DeskEnd => ({
    thing: atHand,
    instance: instanceId,
    port: portId,
  });
  const rackCable =
    carried?.kind === 'replug' ? project?.patch.connections.find(({ id }) => id === carried.cableId) : undefined;
  /** The jack the other end is in, wherever that is. */
  const plugged: DeskEnd | null = !carried
    ? null
    : (away?.plugged ??
      (carried.kind === 'new'
        ? rackEnd(carried.from)
        : rackCable
          ? rackEnd(rackCable[pluggedSide(carried as Extract<typeof carried, { kind: 'replug' }>)])
          : null));
  const color = !carried ? hand.color : (carried.color ?? rackCable?.color ?? away?.moving?.color ?? hand.color);
  /** The tags the cable in hand has, or is to get, each on the cable it becomes. */
  const tagsFor = (cableId: string) => {
    if (!carried || !project) return [];
    const tagged = taggedTogether(project, { cables, tags }),
      kept = away?.moving?.id ?? rackCable?.id,
      asked = 'tagIds' in carried ? (carried.tagIds ?? []) : [];
    const worn = kept ? tagsOfCable(tagged, kept) : tagged.patch.paths.filter(({ id }) => asked.includes(id));
    return worn.map(tag => ({ ...tag, connectionIds: [cableId] }));
  };
  const named = (end: DeskEnd): DeskEnd => ({ ...end, was: endName(parts, end) });

  /** Plugs the held end in here. */
  async function connect(to: DeskEnd) {
    if (!carried) return;
    if (!plugged) {
      setAway({ plugged: to, moving: null });
      return;
    }
    const moving = away?.moving ?? null;
    if (sameEnd(plugged, to)) {
      notify('A cable needs two jacks');
      return;
    }
    const joins = ({ from, to: other }: DeskCable) =>
      (sameEnd(from, plugged) && sameEnd(other, to)) || (sameEnd(from, to) && sameEnd(other, plugged));
    if (cables.some(cable => cable.id !== moving?.id && joins(cable))) {
      notify('These two are joined already');
      return;
    }
    const ports = [portAt(parts, plugged), portAt(parts, to)];
    const why = ports[0] && ports[1] ? unpluggable(ports[0], ports[1]) : null;
    if (why) {
      hand.missJack();
      notify(why);
      return;
    }
    const home = cableHome(parts.things, plugged, to),
      id = moving?.id ?? rackCable?.id ?? crypto.randomUUID(),
      annotation = moving?.annotation ?? rackCable?.annotation;
    const title = `Patched ${endName(parts, plugged)} to ${endName(parts, to)}`;
    const ops: DeskOp[] = [];
    if (moving) ops.push({ disconnect: { cable: moving.id } });
    if (home === 'desk')
      ops.push(
        { connect: { cable: { id, from: named(plugged), to: named(to), color, annotation, tags: moving?.tags } } },
        ...(moving ? [] : bringTagsToDesk({ cables, tags }, tagsFor(id))),
      );
    const inRack =
      home !== 'desk' || rackCable
        ? (current: Project) => {
            const without = rackCable ? removeCables(current, [rackCable.id]) : current;
            if (home === 'desk') return without;
            const plugs = addCable(
              without,
              { instanceId: plugged.instance!, portId: plugged.port },
              { instanceId: to.instance!, portId: to.port },
              color,
            );
            return bringTags(plugs, tagsFor(plugs.patch.connections.at(-1)!.id));
          }
        : null;
    hand.putBack();
    const done = await (inRack && ops.length
      ? changeBoth(inRack, ops, title)
      : inRack
        ? changeRack(inRack, title)
        : change(ops, title));
    if (done && home === 'desk') onPlugged(id);
  }

  return {
    plugged,
    color,
    moving: away?.moving ?? null,
    /** Set while a click on a jack of the rack at hand is not the rack's own business. */
    takesRackJack: !!away,
    connect,
    plugRack: (jack: Endpoint) => void connect(rackEnd(jack)),
    /** Takes a new cable whose first plug is in this jack. */
    takeFrom(end: DeskEnd) {
      hand.takeCable({ color: hand.color });
      setAway({ plugged: end, moving: null });
    },
    /** Pulls out one end of a cable of the desk; the other stays. */
    pull(cable: DeskCable, side: CableSide) {
      hand.takeCable({ color: cable.color ?? hand.color });
      setAway({ plugged: cable[otherSide(side)], moving: cable });
    },
  };
}
export type DeskCableHand = ReturnType<typeof useDeskCable>;
