/** What both views are shown of the things and cables of a desk. */
import type { DeskCable, Gear, Project } from '../generated/contracts.ts';
import { cableHint, cableWords } from '../model/cableWords.ts';
import { portAt, type DeskParts } from '../model/desk/cables.ts';
import type { Position } from '../model/knobPosition.ts';
import type { DeskCableView, ThingView } from '../views/desk.ts';
import type { Standing } from './layout.ts';

type Things = {
  standing: readonly Standing[];
  gear: ReadonlyMap<string, Gear>;
  racks: ReadonlyMap<string, Project>;
  /** The thing in hand, which stands where it is aimed. */
  aimed: Standing | null;
  /** The settings of a thing, with a turn that is under way. */
  valuesOf(thing: string, kept: Readonly<Record<string, Position>>): Readonly<Record<string, Position>>;
};

export const thingViews = ({ standing, gear, racks, aimed, valuesOf }: Things): ThingView[] =>
  standing.flatMap(({ thing, name, size, beside, place }): ThingView[] => {
    const base = {
      id: thing.id,
      name,
      place: aimed?.thing.id === thing.id ? aimed.place : place,
      footprint: { size, beside },
    };
    if (thing.gear) {
      const device = gear.get(thing.gear)!;
      return [{ ...base, kind: 'gear', gear: device, values: valuesOf(thing.id, thing.values ?? {}) }];
    }
    const project = racks.get(thing.rack!);
    return project ? [{ ...base, kind: 'rack', project }] : [];
  });

export const cableViews = (cables: readonly DeskCable[], parts: DeskParts): DeskCableView[] =>
  cables.map(cable => {
    const from = portAt(parts, cable.from),
      to = portAt(parts, cable.to);
    return {
      ...cable,
      loose: { from: from === null, to: to === null },
      words: from && to ? cableWords(from, to) : null,
      hint: from && to ? cableHint(from, to) : null,
    };
  });
