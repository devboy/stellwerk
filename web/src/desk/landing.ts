/** A rack that was asked for from a desk, new or from a file, comes to stand on that desk. */
import type { TogetherStep } from '../client/desk/racks.ts';
import type { Desk, DeskOp, Thing } from '../generated/contracts.ts';
import { aThing } from '../model/desk/thingWords.ts';
import { nextPlace } from '../model/desk/nextPlace.ts';
import type { Size } from '../model/desk/outline.ts';
import { inSteps, obstaclesOf, type Standing } from '../model/desk/layout.ts';
import { givingWay, type StudioStanding } from '../model/desk/studio.ts';

/** The desk it was asked for from, as it was then. */
export type Asked = {
  /** Null while the rack stood alone. */
  desk: Desk | null;
  /** The rack that was in view when it was asked for, if one was. */ rack: string | null;
  standing: readonly Standing[];
  keptPlaces: readonly Standing[];
  studio: readonly StudioStanding[];
  /** The racks there already were; only another one is the one that was asked for. */
  known: ReadonlySet<string>;
};

/** The step that puts it there, or null without room. */
export function landing(from: Asked, rack: string, name: string, size: Size, id: () => string): TogetherStep | null {
  const place = nextPlace(size, true, obstaclesOf([...from.standing, ...from.keptPlaces]));
  if (!place) return null;
  const things: readonly Thing[] = from.desk?.things ?? [],
    alone = things.some(thing => thing.rack === from.rack)
      ? []
      : // On a new desk it keeps the name it was shown under.
        from.standing
          .filter(item => item.thing.rack === from.rack)
          .map(({ thing }) => (things.length ? { ...thing, id: id() } : thing));
  const put: Thing[] = [...alone, { id: id(), rack, place: inSteps(place) }];
  return {
    desk: from.desk?.id ?? { ownOf: from.rack! },
    title: `Added ${aThing(name, { rack })}`,
    ops: [
      ...put.map((thing): DeskOp => ({ put: { thing } })),
      ...givingWay(
        from.studio,
        [...from.standing, { thing: put.at(-1)!, name, size, beside: [], place }],
        from.desk?.holder,
      ),
    ],
    members: [...things, ...put].flatMap(thing => thing.rack ?? []),
    racks: [],
  };
}
