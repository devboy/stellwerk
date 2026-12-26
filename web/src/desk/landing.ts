/** A rack that was asked for from a desk, new or from a file, comes to stand on that desk. */
import { newDeskOf, type TogetherStep } from '../client/desk/racks.ts';
import type { Desk, DeskOp, Thing } from '../generated/contracts.ts';
import { freePlace } from '../model/desk/freePlace.ts';
import type { Size } from '../model/desk/outline.ts';
import { inSteps, outlineOf, type Standing } from './layout.ts';

/** The desk it was asked for from, as it was then. */
export type Asked = {
  /** Null while the rack stood alone. */
  desk: Desk | null;
  rack: string;
  standing: readonly Standing[];
  /** The racks there already were; only another one is the one that was asked for. */
  known: ReadonlySet<string>;
};

/** The step that puts it there, or null without room. */
export function landing(from: Asked, rack: string, name: string, size: Size, id: () => string): TogetherStep | null {
  const place = freePlace(
    size,
    true,
    from.standing.map(item => ({ outline: outlineOf(item), tall: item.thing.rack !== undefined })),
  );
  if (!place) return null;
  const things: readonly Thing[] = from.desk?.things ?? [],
    alone = things.some(thing => thing.rack === from.rack)
      ? []
      : from.standing.filter(item => item.thing.rack === from.rack).map(({ thing }) => ({ ...thing, id: id() }));
  const put: Thing[] = [...alone, { id: id(), rack, place: inSteps(place) }];
  return {
    desk: from.desk?.id ?? newDeskOf(from.rack),
    title: `Put ${name} on the desk`,
    ops: put.map((thing): DeskOp => ({ put: { thing } })),
    members: [...things, ...put].flatMap(thing => thing.rack ?? []),
    racks: [],
  };
}
