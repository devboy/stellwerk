import type { Gear } from '../generated/contracts.ts';
import type { Visit } from '../model/marks.ts';
import { barChoice, type NamedThing } from './barChoice.ts';
import type { BarThings } from './DeskBar.tsx';

type Ways = {
  /** Brings another rack of that desk to hand. */ take(rack: string): void;
  camera(request: ReturnType<typeof barChoice>['camera']): void;
  /** Says that it has to become one's own first. */ keepFirst(): void;
};

/** What the bar names while the desk of somebody else is looked at: what stands there, and nothing of one's own. */
export function visitBar({ table, rack }: Visit, gear: ReadonlyMap<string, Gear>, ways: Ways): BarThings {
  const { things } = table.desk,
    atHand = things.find(thing => rack !== null && thing.rack === rack)?.id ?? null;
  const go = (named: NamedThing, itsRack?: string) => () => {
    const { opens, camera } = barChoice(named, atHand);
    if (opens) ways.take(itsRack!);
    ways.camera(camera);
  };
  return {
    racks: things.flatMap(({ id, rack: its }) =>
      its ? [{ id, name: table.racks[its]!.name, atHand: id === atHand, go: go({ id, kind: 'rack' }, its) }] : [],
    ),
    gear: things.flatMap(({ id, gear: model }) => {
      // One that is not known here is not in the picture either.
      const device = model && gear.get(model);
      return device ? [{ id, name: device.model, go: go({ id, kind: 'gear' }) }] : [];
    }),
    add: ways.keepFirst,
  };
}
