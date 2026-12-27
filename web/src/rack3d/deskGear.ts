import type { Project } from '../generated/contracts.ts';
import { indexProject } from '../model/projectIndex.ts';
import type { Cabinet } from './cabinet.ts';
import type { Floor } from './cableShading.ts';
import { caseOutline, middleOf, type Footprint } from '../model/desk/outline.ts';
import { panelSize } from './faceplates.ts';
import { isParked, MODULE_DEPTH_MM } from './moduleObject.ts';
import { boxSolid, extrudedSolid, type Obstacle } from './obstacles.ts';
import { extrusionBlocker, slabBlocker, turnedBoxBlocker, type RayBlocker } from './rayBlockers.ts';
import { SPEAKER, speakerMiddle } from './scenery/speakers.ts';
import {
  DESK_THICKNESS,
  planRack,
  type Bounds3,
  type GearFootprint,
  type GearSlot,
  type RackLayout,
  type WorkspaceLayout,
} from './workspaceLayout.ts';

/** Cables cross a populated panel on top of its knobs, not through them. */
const KNOB_CLEARANCE = 9;
const GEAR_HEIGHT = MODULE_DEPTH_MM + 3;

/** Footprints of everything that lies beside the case, in project order, followed by what is about to join it. */
export function looseModules(project: Project, alsoParked: ReadonlySet<string> = new Set()): GearFootprint[] {
  const { drawn, placements } = indexProject(project);
  const joining = (id: string) => alsoParked.has(id) && placements.has(id);
  const ordered = [
    ...project.instances.filter(item => !joining(item.id)),
    ...project.instances.filter(item => joining(item.id)),
  ];
  return ordered.flatMap(instance => {
    const definition = drawn(instance);
    if (!definition) return [];
    const { width, height } = panelSize(definition);
    return isParked(instance, placements.has(instance.id)) || alsoParked.has(instance.id)
      ? [{ id: instance.id, width, depth: height }]
      : [];
  });
}

/** The places the desk has given them, as a layout to go on from. */
function asGiven(bounds: Bounds3, { beside }: Footprint): Pick<RackLayout, 'gear' | 'gearOrigin'> {
  const middle = middleOf(caseOutline(bounds));
  return {
    gearOrigin: { x: bounds.max.x, z: bounds.min.z },
    gear: new Map(
      beside.map(({ id, minX, maxX, minZ, maxZ }) => [
        id,
        { id, x: middle.x + minX, z: middle.z + minZ, width: maxX - minX, depth: maxZ - minZ },
      ]),
    ),
  };
}

/**
 * `before` is the layout until now; gear stays where it lay, whatever comes or goes around it. `onDesk` is what the desk
 * says of this rack: where its modules lie, and what they keep clear of.
 */
export function planBeside(
  project: Project,
  cabinet: { bounds: Bounds3 },
  before?: RackLayout,
  alsoParked?: ReadonlySet<string>,
  onDesk?: Footprint,
): RackLayout {
  return planRack(
    cabinet.bounds,
    looseModules(project, alsoParked),
    onDesk ? asGiven(cabinet.bounds, onDesk) : before,
    onDesk?.around,
  );
}

/** The level surfaces cables shade where they rest on them: the desk and what lies on it, both in the world. */
export function cableFloors({ desk }: WorkspaceLayout, gear: Iterable<GearSlot>): Floor[] {
  return [
    { ...desk, y: desk.topY },
    ...[...gear].map(({ x, z, width, depth }) => ({
      minX: x,
      maxX: x + width,
      minZ: z,
      maxZ: z + depth,
      y: desk.topY + GEAR_HEIGHT,
    })),
  ];
}

/** What cables come to rest on in a rack, in its own frame. */
export function rackSolids(cabinet: Cabinet, { gear, topY }: RackLayout): Obstacle[] {
  return [
    ...cabinet.outlines.map(({ points, minX, maxX }) => extrudedSolid(points, minX, maxX, KNOB_CLEARANCE)),
    ...[...gear.values()].map(({ x, z, width, depth }) =>
      boxSolid({ minX: x, maxX: x + width, minZ: z, maxZ: z + depth }, topY - DESK_THICKNESS, topY + GEAR_HEIGHT),
    ),
  ];
}

/** What of a case hides what lies behind it from a pointer, in the frame of its rack. */
export const caseBlockers = (cabinet: Cabinet): RayBlocker[] =>
  cabinet.outlines.map(({ points, minX, maxX }) => extrusionBlocker(points, minX, maxX));

/** What of the furniture hides what lies behind it, while it is shown. */
export function furnitureBlockers({ desk, speakers }: WorkspaceLayout): RayBlocker[] {
  return [
    slabBlocker(desk, desk.topY - desk.thickness, desk.topY),
    ...speakers.map(({ x, z, yaw, tweeterY }) =>
      turnedBoxBlocker(
        { x, y: speakerMiddle(tweeterY), z },
        { x: SPEAKER.width, y: SPEAKER.height, z: SPEAKER.depth },
        yaw,
      ),
    ),
  ];
}
