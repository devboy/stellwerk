import { useEffect, useState } from 'react';
import type { DeskCable, DeskEnd, Endpoint, Project } from '../generated/contracts.ts';
import { otherSide, pluggedSide, type CableSide } from '../model/cableInHand.ts';
import { cableHome, endName, portAt, savedAsIs, type DeskParts } from '../model/desk/cables.ts';
import { endsAt, jackRefusal } from '../model/edits/jacks.ts';
import { leadFor, portRefusal, type Lead } from '../model/leads.ts';
import type { Workbench } from '../workbench/api.ts';
import type { HandControl } from '../workbench/useHand.ts';

type Options = {
  hand: HandControl;
  project: Project | undefined;
  parts: DeskParts;
  cables: readonly DeskCable[];
  /** The thing that is the rack at hand, or null. */
  atHand: string | null;
  carryOut: Workbench['carryOut'];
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
export function useDeskCable({ hand, project, parts, cables, atHand, carryOut, notify, onPlugged }: Options) {
  const [away, setAway] = useState<Away | null>(null);
  const carried = hand.hand.kind === 'cable' ? hand.hand.cable : null;
  useEffect(() => {
    if (!carried) setAway(null);
  }, [!carried]);

  const rackEnd = ({ instanceId, portId }: Endpoint): DeskEnd => ({
    // Every way here begins at a jack of the rack, so there is one.
    thing: atHand!,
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
  const jackRef = ({ thing, instance, port }: DeskEnd) => ({ thing, instance, jack: port });

  /** Whether a first end may go in there; says why not. */
  function takes(end: DeskEnd, lead: Lead | undefined) {
    const port = portAt(parts, end),
      why = port ? portRefusal(port, lead, endsAt(parts, end, cables)) : null;
    if (why) {
      hand.missJack();
      notify(why);
    }
    return !why;
  }

  /** The kind of lead that goes into what is at this end. */
  const leadAt = (end: DeskEnd) => {
    const port = portAt(parts, end);
    return port ? leadFor(port) : undefined;
  };

  /** Plugs the held end in here. */
  async function connect(to: DeskEnd) {
    if (!carried || hand.saving()) return;
    if (!plugged) {
      if (!takes(to, carried.kind === 'loose' ? carried.lead : undefined)) return;
      const lead = leadAt(to);
      if (lead) hand.settleLead(lead);
      setAway({ plugged: to, moving: null });
      return;
    }
    const moving = away?.moving ?? null,
      refused = jackRefusal(parts, plugged, to, cables, moving?.id);
    if (refused) {
      if (refused.misses) hand.missJack();
      notify(refused.text);
      return;
    }
    const home = cableHome(parts.things, plugged, to),
      cable = moving?.id ?? rackCable?.id,
      ends = { from: jackRef(plugged), to: jackRef(to), color },
      title = `Patched ${endName(parts, plugged)} to ${endName(parts, to)}`;
    // As with a cable of the rack, the hand keeps it until it is saved, so that there is never none to see.
    const made = await hand.holding(() =>
      carryOut(cable ? { name: 'replug_cable', params: { cable, ...ends } } : { name: 'plug_cable', params: ends }, {
        title,
        brings: carried.kind === 'replug' ? undefined : carried.tags,
      }),
    );
    if (!made.done && made.why !== 'unchanged') return;
    hand.putBack();
    if (made.done && home === 'desk') onPlugged(made.value as string);
    // Back where it was, it is still the one that was last in the hand.
    else if (!made.done && cable && home === 'desk') onPlugged(cable);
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
      if (!takes(end, undefined)) return;
      hand.takeCable({ color: hand.color, lead: leadAt(end) });
      setAway({ plugged: end, moving: null });
    },
    /** Pulls out one end of a cable of the desk; the other stays. */
    pull(cable: DeskCable, side: CableSide) {
      const stays = cable[otherSide(side)];
      hand.takeCable({ color: cable.color ?? hand.color, lead: leadAt(stays) });
      setAway({ plugged: stays, moving: cable });
    },
  };
}
export type DeskCableHand = ReturnType<typeof useDeskCable>;
