import type { Project } from '../../generated/contracts.ts';
import { indexProject } from '../../model/projectIndex.ts';
import { createPlaces } from './places.ts';

export type RackDepth = {
  /** The room behind every panel, and what is left of it above a power supply. */
  limitMm?: number;
  aboveSupplyMm?: number;
  /** The parts of the case that are shallower than that, by their names. */
  shallower: readonly { part: string; limitMm: number }[];
  tooDeep: readonly { name: string; place: string; depthMm: number; limitMm: number }[];
  /** Fit, but not above a power supply. */
  notAboveSupply: readonly string[];
  /** In the rack without a known depth. */
  unknown: readonly string[];
};

/** Holds the modules in the rack against the room the case gives, only where both numbers are known. */
export function rackDepth(project: Project): RackDepth {
  const { definitionOf, placements } = indexProject(project),
    places = createPlaces(project);
  const { moduleDepthMm: limitMm, depthAboveSupplyMm: aboveSupplyMm } = project.case.limits ?? {};
  // A part of a case can be shallower than the case as a whole: a module there has only that much room.
  const roomIn = new Map(
    project.case.rows.map(row => {
      const bank = project.case.banks.find(({ id }) => id === row.bankId);
      return [row.id, limitMm && bank ? Math.min(limitMm, bank.wallDepthMm) : limitMm];
    }),
  );
  const shallower = project.case.banks.flatMap(({ id, label, wallDepthMm }) =>
    limitMm && wallDepthMm < limitMm && project.case.rows.some(row => row.bankId === id)
      ? [{ part: label, limitMm: wallDepthMm }]
      : [],
  );
  const tooDeep: RackDepth['tooDeep'][number][] = [],
    notAboveSupply: string[] = [],
    unknown: string[] = [];
  for (const [id, { rowId }] of placements) {
    const depthMm = definitionOf(id)!.depthMm,
      name = places.module(id),
      room = roomIn.get(rowId);
    if (!depthMm) unknown.push(name);
    else if (room && depthMm > room) tooDeep.push({ name, place: places.of(id), depthMm, limitMm: room });
    else if (aboveSupplyMm && depthMm > aboveSupplyMm) notAboveSupply.push(name);
  }
  return { limitMm, aboveSupplyMm, shallower, tooDeep, notAboveSupply, unknown };
}
