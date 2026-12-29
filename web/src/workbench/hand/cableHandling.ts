import type { Endpoint, Project } from '../../generated/contracts';
import {
  heldCable,
  putsBack,
  takeLooseCable,
  takeNewCable,
  type CableInHand,
  type CableSide,
  type CableToBe,
  whyUnpluggable,
} from '../../model/cableInHand';
import { endpointInfo } from '../../model/commands';
import { leadFor, type Lead } from '../../model/leads';
import type { Edit } from '../../model/edits/list';
import { equalEndpoints } from '../../model/projectIndex';
import { EMPTY, type HandCore } from './held';

const jackRef = ({ instanceId, portId }: Endpoint) => ({ instance: instanceId, jack: portId });

/** Plugging the held end in here, as an edit. */
function plugging(project: Project, taken: Exclude<CableInHand, { kind: 'loose' }>, jack: Endpoint): Edit {
  if (taken.kind === 'new')
    return { name: 'plug_cable', params: { from: jackRef(taken.from), to: jackRef(jack), color: taken.color } };
  const cable = heldCable(project, taken)!.cable!,
    { from, to } = taken.side === 'from' ? { from: jack, to: cable.to } : { from: cable.from, to: jack };
  return {
    name: 'replug_cable',
    params: { cable: taken.cableId, from: jackRef(from), to: jackRef(to), color: taken.color },
  };
}

/** Taking a cable, pulling a plug, and putting either into a jack or onto a pin. */
export function cableHandling({ project, now, hold, ready, send, notify, miss, onPlugged }: HandCore) {
  const holdCable = (next: CableInHand | null) => hold({ ...EMPTY, cable: next });
  const refused = (why: string) => {
    miss();
    notify({ text: why, tone: 'problem' });
  };
  /** The first end goes in: what it goes into says what kind of lead it is. */
  const begin = (like: CableToBe, jack: Endpoint) => {
    const why = project && whyUnpluggable(project, takeLooseCable(like), jack),
      port = project && endpointInfo(project, jack).port;
    if (why) refused(why);
    else holdCable(takeNewCable(jack, port ? { ...like, lead: leadFor(port) } : like));
  };
  const plugInto = async (jack: Endpoint, again: boolean) => {
    const taken = now().cable;
    if (!project || !taken || !ready()) return;
    if (taken.kind === 'loose') {
      begin(taken, jack);
      return;
    }
    // The first plug comes out of its jack again; a pulled one is simply back.
    if (putsBack(project, taken, jack)) {
      holdCable(taken.kind === 'new' ? takeLooseCable(taken) : null);
      return;
    }
    const why = whyUnpluggable(project, taken, jack);
    if (why) {
      refused(why);
      return;
    }
    const made = await send(plugging(project, taken, jack), {
      brings: taken.kind === 'new' ? taken.tags : undefined,
    });
    if (!made.done) return;
    holdCable(again && taken.kind === 'new' ? takeLooseCable(taken) : null);
    onPlugged(made.value as string);
  };
  return {
    /** False if nothing may be taken now, which has been said. */
    takeCable(like: CableToBe, from?: Endpoint) {
      if (!ready()) return false;
      if (from) begin(like, from);
      else holdCable(takeLooseCable(like));
      return true;
    },
    /** Settles the kind of the loose cable in hand, whose first end went somewhere the rack's own hand does not see. */
    settleLead(lead: Lead) {
      const taken = now().cable;
      if (taken?.kind === 'loose') holdCable({ ...taken, lead });
    },
    pullPlug(cableId: string, side: CableSide) {
      if (ready()) holdCable({ kind: 'replug', cableId, side });
    },
    plugIn: plugInto,
    async dropPlug(jack: Endpoint | null) {
      const dragged = now().cable,
        plugged = project && dragged && heldCable(project, dragged)?.plugged;
      // A drag never ends without a word on a jack that was named, unless the plug came from there.
      if (jack && plugged && equalEndpoints(plugged, jack))
        notify({ text: 'The other end of this cable is in that jack', tone: 'problem' });
      else if (jack) await plugInto(jack, false);
      if (dragged && now().cable === dragged) hold(EMPTY);
    },
  };
}
