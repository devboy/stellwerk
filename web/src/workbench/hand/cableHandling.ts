import type { Endpoint } from '../../generated/contracts';
import {
  heldCable,
  plugIn,
  putsBack,
  takeLooseCable,
  takeNewCable,
  type CableInHand,
  type CableSide,
  type CableToBe,
  whyUnpluggable,
} from '../../model/cableInHand';
import { equalEndpoints } from '../../model/projectIndex';
import { EMPTY, type HandCore } from './held';

/** Taking a cable, pulling a plug, and putting either into a jack. */
export function cableHandling({ project, now, hold, ready, save, notify, miss, onPlugged }: HandCore) {
  const holdCable = (next: CableInHand | null) => hold({ ...EMPTY, cable: next });
  const plugInto = async (jack: Endpoint, again: boolean) => {
    const taken = now().cable;
    if (!project || !taken || !ready()) return;
    if (taken.kind === 'loose') {
      holdCable(takeNewCable(jack, taken));
      return;
    }
    // The first plug comes out of its jack again; a pulled one is simply back.
    if (putsBack(project, taken, jack)) {
      holdCable(taken.kind === 'new' ? takeLooseCable(taken) : null);
      return;
    }
    const why = whyUnpluggable(project, taken, jack);
    if (why) {
      miss();
      notify({ text: why, tone: 'problem' });
      return;
    }
    let plugged = taken.kind === 'replug' ? taken.cableId : '';
    const saved = await save(current => {
      const next = plugIn(current, taken, jack);
      if (taken.kind === 'new') plugged = next.patch.connections.at(-1)!.id;
      return next;
    });
    if (!saved) return;
    holdCable(again && taken.kind === 'new' ? takeLooseCable(taken) : null);
    onPlugged(plugged);
  };
  return {
    takeCable(like: CableToBe, from?: Endpoint) {
      if (ready()) holdCable(from ? takeNewCable(from, like) : takeLooseCable(like));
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
