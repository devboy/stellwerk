import { useEffect, useRef, useState } from 'react';
import type { DeskCable, DeskEnd, DeskOp, DeskTag, Endpoint, Project } from '../generated/contracts.ts';
import { otherSide, pluggedSide, type CableSide } from '../model/cableInHand.ts';
import { unpluggable } from '../model/cableWords.ts';
import { taggedTogether } from '../model/desk/cableTags.ts';
import { plugStep } from '../model/desk/plugging.ts';
import { tagsOfCable } from '../model/tags.ts';
import { endName, portAt, sameEnd, savedAsIs, type DeskParts } from '../model/desk/cables.ts';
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
  const [away, setAway] = useState<Away | null>(null),
    saving = useRef(false);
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
  /** The cable that is being moved, and where it is kept. */
  const was = away?.moving
    ? { id: away.moving.id, home: 'desk' as const }
    : rackCable
      ? { id: rackCable.id, home: 'rack' as const }
      : null;
  /** The tags the cable in hand has, or a new one is to get. */
  const carriedTags = (rack: Project) =>
    was
      ? tagsOfCable(taggedTogether(rack, { cables, tags }), was.id)
      : carried && carried.kind !== 'replug'
        ? (carried.tags ?? [])
        : [];
  const named = (end: DeskEnd): DeskEnd => ({ ...end, was: endName(parts, end) });

  /** Plugs the held end in here. */
  async function connect(to: DeskEnd) {
    if (!carried || !project || saving.current) return;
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
    const title = `Patched ${endName(parts, plugged)} to ${endName(parts, to)}`,
      { rack, ops, onDesk } = plugStep({
        rack: project,
        desk: { things: parts.things, cables, tags },
        from: named(plugged),
        to: named(to),
        like: { color, annotation: (moving ?? rackCable)?.annotation, tags: carriedTags(project) },
        was,
      });
    // As with a cable of the rack, the hand keeps it until it is saved, so that there is never none to see.
    saving.current = true;
    const done = await (
      rack && ops.length ? changeBoth(rack, ops, title) : rack ? changeRack(rack, title) : change(ops, title)
    ).finally(() => (saving.current = false));
    if (!done) return;
    hand.putBack();
    if (onDesk) onPlugged(onDesk);
  }

  return {
    plugged,
    color,
    /** The cable of the desk that is out, for as long as it is as it was. */
    moving: away?.moving && savedAsIs(cables, away.moving) ? away.moving : null,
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
