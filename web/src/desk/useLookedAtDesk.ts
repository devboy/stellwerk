import { useMemo } from 'react';
import { useGear } from '../client/gear.ts';
import { knownDesk } from '../model/desk/knownDesk.ts';
import type { Gear } from '../generated/contracts.ts';
import type { Visit } from '../model/marks.ts';
import type { DeskScene } from '../views/desk.ts';
import { partsOf, standingOf } from '../model/desk/layout.ts';
import { cableViews, thingViews } from './sceneViews.ts';
import { useFootprints } from './useFootprints.ts';

const nothing = () => {};

/** What a desk that is only looked at says: nothing on it is chosen, held or pointed at, and nothing can be done. */
const LOOKED_AT = {
  selectedThing: null,
  pointedThing: null,
  selectedCable: null,
  chosen: null,
  pointedBack: null,
  closeUp: null,
  inHand: null,
  cableInHand: null,
  onDeskClick: nothing,
  onRaiseBack: nothing,
  onPointThing: nothing,
  onLookAt: nothing,
  onPullDeskPlug: nothing,
  deskTurnOf: () => null,
  onTakeThing: nothing,
  onAimThing: nothing,
  onPutThing: nothing,
  onPutBackThing: nothing,
};

/** The desk with nothing on it, as it is shown while one that is about to be empty is chosen. */
export const bareDesk = (id: string): DeskScene => ({
  id,
  things: [],
  atHand: null,
  cables: [],
  tags: [],
  studio: [],
  holder: undefined,
  ...LOOKED_AT,
});

/**
 * The desk of somebody else, to look at: it shows everything and lets nothing be done. There is no scene while there is
 * none, or while its gear is still being read.
 */
export function useLookedAtDesk(visit: Visit | undefined): {
  scene: DeskScene | null;
  gear: ReadonlyMap<string, Gear>;
} {
  const { table, rack: near } = visit ?? {};
  const wantsGear = !!table?.desk.things.some(thing => thing.gear),
    catalog = useGear(wantsGear);
  const gear = useMemo(() => new Map(catalog.map(device => [device.id, device])), [catalog]);
  const racks = useMemo(() => new Map(Object.entries(table?.racks ?? {})), [table]);
  const footprints = useFootprints(racks);
  const scene = useMemo(() => {
    if (!table || (wantsGear && !catalog.length)) return null;
    const { things, cables } = knownDesk(table.desk, new Set(gear.keys())).desk,
      standing = standingOf(things, gear, footprints, rack => racks.get(rack)!.name),
      // A desk without a rack has none at hand.
      atHand = near === null ? null : standing.find(({ thing }) => thing.rack === near);
    // Somebody else's desk is shown whole or not at all.
    if (atHand === undefined || standing.length < things.length) return null;
    const views = thingViews({
      atHand: atHand?.thing.id ?? null,
      standing,
      gear,
      racks,
      aimed: null,
      valuesOf: (_, kept) => kept,
    });
    if (!views) return null;
    return {
      id: table.desk.id,
      things: views,
      atHand: atHand?.thing.id ?? null,
      cables: cableViews(cables, partsOf(things, racks, gear)),
      tags: table.desk.tags ?? [],
      studio: table.desk.studio ?? [],
      holder: table.desk.holder,
      ...LOOKED_AT,
    };
  }, [table, near, wantsGear, catalog, gear, racks, footprints]);
  return { scene, gear };
}
