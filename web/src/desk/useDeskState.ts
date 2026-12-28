import { useMemo } from 'react';
import { useGear } from '../client/gear.ts';
import { rackLine } from '../model/desk/choice.ts';
import type { Desk, Project, Thing } from '../generated/contracts.ts';
import { deskOfOne } from '../model/desk/ownDesk.ts';
import { pageRacks } from '../client/store/pageRacks.ts';
import { useKept } from '../client/store/useKept.ts';
import { keptPlaces, partsOf, lieLoose, standingOf } from '../model/desk/layout.ts';
import { useFootprints } from './useFootprints.ts';
import type { OwnRack } from './useOwnRacks.ts';

const NO_RACKS: ReadonlyMap<string, Project> = new Map();
const NO_THINGS: readonly Thing[] = [];

/** Racks that are not on the desk, as held, for what they would take of it. */
function useOfferedRacks(ids: readonly string[]): ReadonlyMap<string, Project> {
  const key = ids.join();
  const source = useMemo(() => pageRacks.many(ids), [key]);
  return useKept(source, held => held.value) ?? NO_RACKS;
}

/** What is still held of the racks on the desk, for one that was just offered and is not open yet. */
const heldOn = (things: readonly Thing[]): ReadonlyMap<string, Project> =>
  new Map(
    things.flatMap(({ rack }) => {
      const project = rack && pageRacks.rack(rack).held().value;
      return project ? [[rack, project] as const] : [];
    }),
  );

/** What stands on the desk of the rack at hand, with all that is needed to draw and measure it. */
export function useDeskState(
  /** As it is seen. */ desk: Desk | null,
  /** All racks of one's own, as far as the desk has to know them. */ own: readonly OwnRack[],
  /** The things the desk as it is seen leaves out, and the names of their racks. */
  away: readonly Thing[],
  gone: readonly OwnRack[],
  /** The other racks on the desk, as they are now. */
  standingRacks: ReadonlyMap<string, Project>,
  /** The id of the rack in view, or null. */ rack: string | null,
  project: Project | undefined,
  rackName: string,
  /** The gear is wanted before there is any on the desk, to choose from. */ wantsGear: boolean,
  /** Something is being chosen to be put on the desk. */ choosing: boolean,
) {
  // One list for no desk, as all that stands on it is derived from this one and has to keep still while it does.
  const things = desk?.things ?? NO_THINGS;
  const catalog = useGear(wantsGear || things.some(thing => thing.gear));
  const gear = useMemo(() => new Map(catalog.map(device => [device.id, device])), [catalog]);
  const offered = choosing ? own.filter(({ id }) => id !== rack && !things.some(thing => thing.rack === id)) : [];
  const read = useOfferedRacks([...offered.map(({ id }) => id), ...away.map(thing => thing.rack!)]);
  const racks = useMemo(
    () =>
      new Map([
        ...heldOn(things),
        ...read,
        ...standingRacks,
        ...(rack !== null && project ? [[rack, project] as const] : []),
      ]),
    [things, read, standingRacks, rack, project],
  );
  const footprints = useFootprints(racks);
  const atHand = things.find(thing => thing.rack === rack);
  /** A rack at hand stands on every desk, also before there is one. */
  const onDesk = useMemo(
    (): readonly Thing[] => (atHand || rack === null ? things : [...deskOfOne(rack).things, ...things]),
    [atHand, things, rack],
  );
  const standing = useMemo(
    () =>
      lieLoose(
        standingOf(onDesk, gear, footprints, id =>
          // A rack is called what the list calls it, which also tells two variations apart.
          id === rack ? rackName : (own.find(other => other.id === id)?.name ?? ''),
        ),
      ),
    [onDesk, gear, footprints, racks, own, rack, rackName],
  );
  const kept = useMemo(
    () => keptPlaces(away, footprints, id => gone.find(other => other.id === id)?.name ?? 'a rack'),
    [away, footprints, gone],
  );
  const parts = useMemo(() => partsOf(onDesk, racks, gear), [onDesk, racks, gear]);
  /** A device the shipped gear does not know stays away, so only the gear as a whole is waited for. */
  const coming = onDesk.some(thing => (thing.gear ? !catalog.length : !footprints.has(thing.rack!)));
  /** The racks that could be put on the desk, with what they would take of it. */
  const offers = offered.flatMap(({ id, name }) => {
    const size = footprints.get(id)?.size;
    const { instances, case: inCase } = racks.get(id) ?? {};
    return size && instances && inCase ? [{ id, name, detail: rackLine(instances.length, inCase.rows), ...size }] : [];
  });
  return {
    things: onDesk,
    coming,
    standing,
    /** Where deleted racks stood, for whatever looks for a free place. */
    kept,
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
