/** Putting a device on the desk and taking it off; the things of the studio give way in the same step. */
import { DESK_LIMITS } from '../../generated/contracts.ts';
import { inSteps, obstaclesOf } from '../desk/layout.ts';
import { nextPlace } from '../desk/nextPlace.ts';
import { givingWay, studioStanding } from '../desk/studio.ts';
import { aThing, withItsCables } from '../desk/thingWords.ts';
import { deskThings, kept, standing } from './desk.ts';
import type { ParamsOf, Refusal } from './list.ts';
import type { Planned, Snapshot } from './plan.ts';
import { NO_ROOM_ON_DESK, noGear, noThing, refuse } from './words.ts';

export function addDevice({ gear }: ParamsOf<'add_device'>, snapshot: Snapshot): Planned | Refusal {
  const device = snapshot.gear.get(gear);
  if (!device) return noGear(gear);
  if (deskThings(snapshot).length >= DESK_LIMITS.things)
    return refuse(`A desk holds up to ${DESK_LIMITS.things} things`);
  const there = standing(snapshot),
    studio = studioStanding(there, snapshot.desk.studio ?? []),
    size = { width: device.size.widthMm, depth: device.size.depthMm },
    place = nextPlace(size, false, obstaclesOf([...there, ...kept(snapshot)]));
  if (!place) return refuse(NO_ROOM_ON_DESK);
  const id = crypto.randomUUID(),
    added = { id, gear, place: inSteps(place) },
    after = [...there, { thing: added, name: device.model, size, beside: [], place }];
  return {
    racks: new Map(),
    ops: [{ put: { thing: added } }, ...givingWay(studio, after)],
    title: `Added ${aThing(device.model, added)}`,
    value: id,
  };
}

export function removeDevice({ thing }: ParamsOf<'remove_device'>, snapshot: Snapshot): Planned | Refusal {
  const found = deskThings(snapshot).find(item => item.id === thing);
  if (!found) return noThing(thing);
  if (found.rack) return refuse('Only a device is taken off this way, not a rack');
  const there = standing(snapshot),
    item = there.find(other => other.thing.id === thing);
  if (!item) return noGear(found.gear!);
  const studio = studioStanding(there, snapshot.desk.studio ?? []),
    plugged = snapshot.desk.cables.filter(({ from, to }) => from.thing === thing || to.thing === thing).length;
  return {
    racks: new Map(),
    ops: [
      { takeAway: { thing } },
      ...givingWay(
        studio,
        there.filter(other => other !== item),
      ),
    ],
    title: `Took ${withItsCables(aThing(item.name, item.thing), plugged)} off the desk`,
  };
}
