import { useEffect, useMemo, useState } from 'react';
import { backend } from '../backend/index.ts';
import { useGear } from '../client/gear.ts';
import { counted } from '../model/counted.ts';
import type { Desk, Project, Thing } from '../generated/contracts.ts';
import { deskOfOne } from '../model/desk/ownDesk.ts';
import { RACK_ID } from '../planning/model/workspace.ts';
import { partsOf, present, lieLoose, standingOf } from './layout.ts';
import { useFootprints } from './useFootprints.ts';
import { useOwnRacks } from './useOwnRacks.ts';

const NO_RACKS: ReadonlyMap<string, Project> = new Map();
const NO_THINGS: readonly Thing[] = [];

/** Racks that are not on the desk, read once each, for what they would take of it. */
function useOfferedRacks(ids: readonly string[]): ReadonlyMap<string, Project> {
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
  /** The other racks on the desk, as they are now. */
  standingRacks: ReadonlyMap<string, Project>,
  rack: string,
  project: Project | undefined,
  rackName: string,
  /** The gear is wanted before there is any on the desk, to choose from. */ wantsGear: boolean,
  /** Something is being chosen to be put on the desk. */ choosing: boolean,
) {
  // One list for no desk, as all that stands on it is derived from this one and has to keep still while it does.
  const things = desk?.things ?? NO_THINGS;
  const catalog = useGear(wantsGear || things.some(thing => thing.gear));
  const gear = useMemo(() => new Map(catalog.map(device => [device.id, device])), [catalog]);
  const { racks: own, deleted } = useOwnRacks(choosing || things.some(thing => thing.rack && thing.rack !== rack)),
    offered = choosing ? own.filter(({ id }) => id !== rack && !things.some(thing => thing.rack === id)) : [];
  const read = useOfferedRacks(offered.map(({ id }) => id));
  const racks = useMemo(
    () => new Map([...read, ...standingRacks, ...(project ? [[rack, project] as const] : [])]),
    [read, standingRacks, rack, project],
  );
  const footprints = useFootprints(racks);
  const atHand = things.find(thing => thing.rack === rack);
  /** The rack at hand stands on every desk, also before there is one. */
  const onDesk = useMemo(
    (): readonly Thing[] => (atHand ? things : [...deskOfOne(rack).things, ...things]),
    [atHand, things, rack],
  );
  const standing = useMemo(
    () =>
      lieLoose(
        standingOf(present(onDesk, rack, deleted), gear, footprints, id =>
          // A rack is called what the list calls it, which also tells two variations apart.
          id === rack ? rackName : (own.find(other => other.id === id)?.name ?? ''),
        ),
      ),
    [onDesk, deleted, gear, footprints, racks, own, rack, rackName],
  );
  const parts = useMemo(() => partsOf(onDesk, racks, gear), [onDesk, racks, gear]);
  /** A device the shipped gear does not know stays away, so only the gear as a whole is waited for. */
  const coming = present(onDesk, rack, deleted).some(thing =>
    thing.gear ? !catalog.length : !footprints.has(thing.rack!),
  );
  /** The racks that could be put on the desk, with what they would take of it. */
  const offers = offered.flatMap(({ id, name }) => {
    const size = footprints.get(id)?.size;
    const { instances, case: inCase } = racks.get(id) ?? {};
    return size && instances && inCase
      ? [{ id, name, detail: counted(instances.length, 'module'), rows: inCase.rows.length, ...size }]
      : [];
  });
  return {
    things: onDesk,
    coming,
    standing,
    parts,
    racks,
    gear,
    offers,
    atHand: atHand?.id ?? rack,
    /** All racks in the list, as far as they have been read. */
    ownRacks: own.map(({ id }) => id),
  };
}
export type DeskState = ReturnType<typeof useDeskState>;
