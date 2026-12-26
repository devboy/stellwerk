import type { Project } from '../../generated/contracts.ts';
import { indexProject } from '../../model/projectIndex.ts';
import { createPlaces } from './places.ts';

export type RackDepth = {
  /** The room behind every panel, and what is left of it above a power supply. */
  limitMm?: number;
  aboveSupplyMm?: number;
  tooDeep: readonly { name: string; place: string; depthMm: number }[];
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
  const tooDeep: RackDepth['tooDeep'][number][] = [],
    notAboveSupply: string[] = [],
    unknown: string[] = [];
  for (const id of placements.keys()) {
    const depthMm = definitionOf(id)!.depthMm,
      name = places.module(id);
    if (!depthMm) unknown.push(name);
    else if (limitMm && depthMm > limitMm) tooDeep.push({ name, place: places.of(id), depthMm });
    else if (aboveSupplyMm && depthMm > aboveSupplyMm) notAboveSupply.push(name);
  }
  return { limitMm, aboveSupplyMm, tooDeep, notAboveSupply, unknown };
}
