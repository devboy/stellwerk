import type { Project, Rails } from '../../generated/contracts.ts';
import { drawOf, isKnown, RAILS, sumRail, type Rail, type RailSum } from '../../model/power.ts';
import { indexProject } from '../../model/projectIndex.ts';
import { createPlaces } from './places.ts';

/** Over: more than the supply gives. Near: from 80 percent of it. */
export type Load = 'over' | 'near' | 'fine';
export type PowerGroup = {
  count: number;
  rails: Record<Rail, RailSum>;
  /** The modules with a rail whose value nobody knows, by name. */
  missing: readonly string[];
};
export type RackPower = {
  inRack: PowerGroup;
  onDesk: PowerGroup;
  planned: PowerGroup;
  /** Those on the desk and the planned ones together. */
  waiting: PowerGroup;
  rails: readonly { rail: Rail; name: string; sum: RailSum; supplyMa?: number; load?: Load }[];
};

const loadOf = (ma: number, supplyMa: number): Load =>
  ma > supplyMa ? 'over' : ma > 0 && ma >= supplyMa * 0.8 ? 'near' : 'fine';

/** What the modules in the rack take from the case, and what the ones that wait would add. */
export function rackPower(project: Project): RackPower {
  const { definitionOf, placements } = indexProject(project),
    places = createPlaces(project);
  const group = (ids: readonly string[]): PowerGroup => {
    const draws = ids.map(id => ({ id, draw: drawOf(definitionOf(id)!) }));
    const rails = Object.fromEntries(
      RAILS.map(({ rail }) => [
        rail,
        sumRail(
          draws.map(({ draw }) => draw),
          rail,
        ),
      ]),
    ) as Record<Rail, RailSum>;
    return {
      count: ids.length,
      rails,
      missing: draws.filter(({ draw }) => !isKnown(draw)).map(({ id }) => places.module(id)),
    };
  };
  const own = project.instances.filter(({ status }) => status === 'owned' || status === 'off-rack');
  const inRack = group(own.filter(({ id }) => placements.has(id)).map(({ id }) => id));
  const supply: Rails = project.case.limits?.supplyMa ?? {};
  const desk = own.filter(({ id }) => !placements.has(id)).map(({ id }) => id),
    planned = project.instances.filter(({ status }) => status === 'planned').map(({ id }) => id);
  return {
    inRack,
    onDesk: group(desk),
    planned: group(planned),
    waiting: group([...desk, ...planned]),
    rails: RAILS.map(({ rail, name }) => {
      const sum = inRack.rails[rail],
        supplyMa = supply[rail];
      return supplyMa === undefined
        ? { rail, name, sum }
        : { rail, name, sum, supplyMa, load: loadOf(sum.ma, supplyMa) };
    }),
  };
}
