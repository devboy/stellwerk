import { useEffect, useMemo, useState } from 'react';
import { backend } from '../backend/index.ts';
import { useGear } from '../client/gear.ts';
import type { Desk, Gear, Project, Thing } from '../generated/contracts.ts';
import type { DeskParts } from '../model/desk/cables.ts';
import { RACK_ID } from '../planning/model/workspace.ts';
import { inMillimetres, type Standing } from './layout.ts';
import { OTHER_RACKS } from './switches.ts';
import { useFootprints } from './useFootprints.ts';
import { useOwnRacks } from './useOwnRacks.ts';

const NO_RACKS: ReadonlyMap<string, Project> = new Map();

/** The racks on the desk beside the one at hand, read once each. */
function useOtherRacks(ids: readonly string[]): ReadonlyMap<string, Project> {
  const [read, setRead] = useState(NO_RACKS);
  const missing = ids.filter(id => !read.has(id)).join();
  useEffect(() => {
    for (const id of missing ? missing.split(',') : [])
      void backend()
        .loadRack({ rack: id === RACK_ID ? undefined : id })
        .then(({ project }) => setRead(known => new Map(known).set(id, project)));
  }, [missing]);
  return read;
}

/** What stands on the desk of the rack at hand, with all that is needed to draw and measure it. */
export function useDeskState(
  desk: Desk | null,
  rack: string,
  project: Project | undefined,
  rackName: string,
  /** The gear is wanted before there is any on the desk, to choose from. */ wantsGear: boolean,
  /** Something is being chosen to be put on the desk. */ choosing: boolean,
) {
  const things: readonly Thing[] = desk?.things ?? [];
  const catalog = useGear(wantsGear || things.some(thing => thing.gear));
  const gear = useMemo(() => new Map(catalog.map(device => [device.id, device])), [catalog]);
  const own = useOwnRacks(OTHER_RACKS && choosing),
    offered = own.filter(({ id }) => id !== rack && !things.some(thing => thing.rack === id));
  const others = useOtherRacks([
    ...things.flatMap(thing => (thing.rack && thing.rack !== rack ? [thing.rack] : [])),
    ...offered.map(({ id }) => id),
  ]);
  const racks = useMemo(() => (project ? new Map([...others, [rack, project]]) : others), [others, rack, project]);
  const footprints = useFootprints(racks);
  const atHand = things.find(thing => thing.rack === rack);
  /** The rack at hand stands on every desk, also before there is one. */
  const onDesk = useMemo(
    (): readonly Thing[] => (atHand ? things : [{ id: rack, rack, place: { x: 0, z: 0 } }, ...things]),
    [atHand, things, rack],
  );
  const standing = useMemo(
    (): readonly Standing[] =>
      onDesk.flatMap(thing => {
        const device = thing.gear ? gear.get(thing.gear) : undefined,
          size = device ? { width: device.size.widthMm, depth: device.size.depthMm } : footprints.get(thing.rack ?? '');
        if (!size) return [];
        const name = device?.model ?? (thing.rack === rack ? rackName : (racks.get(thing.rack!)?.name ?? ''));
        return [{ thing, name, size, place: inMillimetres(thing.place) }];
      }),
    [onDesk, gear, footprints, racks, rack, rackName],
  );
  const parts = useMemo(
    (): DeskParts => ({ things: onDesk, project: id => racks.get(id), gear: (id): Gear | undefined => gear.get(id) }),
    [onDesk, racks, gear],
  );
  /** The racks that could be put on the desk, with what they would take of it. */
  const offers = offered.flatMap(({ id, name }) => {
    const size = footprints.get(id);
    return size ? [{ id, name, detail: `${racks.get(id)!.instances.length} modules`, ...size }] : [];
  });
  return { things: onDesk, standing, parts, racks, gear, offers, atHand: atHand?.id ?? rack };
}
export type DeskState = ReturnType<typeof useDeskState>;
