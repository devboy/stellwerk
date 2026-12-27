import { useMemo } from 'react';
import { useGear } from '../client/gear.ts';
import { knownDesk } from '../model/desk/knownDesk.ts';
import type { LinkedTable } from '../generated/contracts.ts';
import type { DeskScene } from '../views/desk.ts';
import { partsOf, standingOf } from './layout.ts';
import { cableViews, thingViews } from './sceneViews.ts';
import { useFootprints } from './useFootprints.ts';

const nothing = () => {};

/** The desk of somebody else, to look at: it shows everything and lets nothing be done. Null while there is none. */
export function useLookedAtDesk(table: LinkedTable | undefined): DeskScene | null {
  const wantsGear = !!table?.desk.things.some(thing => thing.gear),
    catalog = useGear(wantsGear);
  const gear = useMemo(() => new Map(catalog.map(device => [device.id, device])), [catalog]);
  const racks = useMemo(() => new Map(Object.entries(table?.racks ?? {})), [table]);
  const footprints = useFootprints(racks);
  return useMemo(() => {
    if (!table || (wantsGear && !catalog.length)) return null;
    const { things, cables } = knownDesk(table.desk, new Set(gear.keys())).desk,
      standing = standingOf(things, gear, footprints, rack => racks.get(rack)!.name),
      atHand = standing.find(({ thing }) => thing.rack);
    // Somebody else's desk is shown whole or not at all.
    if (!atHand || standing.length < things.length) return null;
    const views = thingViews({
      atHand: atHand.thing.id,
      standing,
      gear,
      racks,
      aimed: null,
      valuesOf: (_, kept) => kept,
    });
    if (!views) return null;
    return {
      things: views,
      atHand: atHand.thing.id,
      cables: cableViews(cables, partsOf(things, racks, gear)),
      selectedThing: null,
      studio: table.desk.studio ?? [],
      pointedThing: null,
      selectedCable: null,
      chosen: null,
      pointedBack: null,
      closeUp: null,
      inHand: null,
      cableInHand: null,
      invites: () => false,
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
  }, [table, wantsGear, catalog, gear, racks, footprints]);
}
