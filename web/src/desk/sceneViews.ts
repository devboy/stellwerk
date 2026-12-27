/** What both views are shown of the things and cables of a desk. */
import type { DeskCable, Gear, Project } from '../generated/contracts.ts';
import { cableHint } from '../model/cableHint.ts';
import { cableWords } from '../model/cableWords.ts';
import { onDevice, portAt, type DeskParts } from '../model/desk/cables.ts';
import type { Position } from '../model/knobPosition.ts';
import type { DeskCableView, ThingView } from '../views/desk.ts';
import type { Standing } from './layout.ts';

type Things = {
  /** The thing everything else is measured and drawn against: the rack at hand. */
  atHand: string;
  standing: readonly Standing[];
  gear: ReadonlyMap<string, Gear>;
  racks: ReadonlyMap<string, Project>;
  /** The thing in hand, which stands where it is aimed. */
  aimed: Standing | null;
  /** The settings of a thing, with a turn that is under way. */
  valuesOf(thing: string, kept: Readonly<Record<string, Position>>): Readonly<Record<string, Position>>;
};

/** Null until the thing at hand is among them: its case is measured late, later than a device may arrive. */
export function thingViews({ atHand, standing, gear, racks, aimed, valuesOf }: Things): ThingView[] | null {
  const views = standing.flatMap(({ thing, name, size, beside, around, place }): ThingView[] => {
    const base = {
      id: thing.id,
      name,
      place: aimed?.thing.id === thing.id ? aimed.place : place,
      footprint: { size, beside, around },
    };
    if (thing.gear) {
      const device = gear.get(thing.gear)!;
      return [{ ...base, kind: 'gear', gear: device, values: valuesOf(thing.id, thing.values ?? {}) }];
    }
    const project = racks.get(thing.rack!);
    return project ? [{ ...base, kind: 'rack', rack: thing.rack!, project }] : [];
  });
  return views.some(({ id }) => id === atHand) ? views : null;
}

export const cableViews = (cables: readonly DeskCable[], parts: DeskParts): DeskCableView[] =>
  cables.map(cable => {
    const from = portAt(parts, cable.from),
      to = portAt(parts, cable.to);
    return {
      ...cable,
      loose: { from: from === null, to: to === null },
      words: from && to ? cableWords(from, to) : null,
      hint:
        from && to
          ? cableHint(
              { port: from, device: onDevice(parts, cable.from) },
              { port: to, device: onDevice(parts, cable.to) },
            )
          : null,
    };
  });
