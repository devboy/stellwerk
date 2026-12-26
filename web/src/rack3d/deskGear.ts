import type { Project } from '../generated/contracts.ts';
import { indexProject } from '../model/projectIndex.ts';
import type { Cabinet } from './cabinet.ts';
import type { Floor } from './cableShading.ts';
import { EXTERNAL_BOX } from './externalGear.ts';
import { panelSize } from './faceplates.ts';
import { isParked, MODULE_DEPTH_MM } from './moduleObject.ts';
import { boxSolid, extrudedSolid, tabletop, type Obstacle } from './obstacles.ts';
import { extrusionBlocker, slabBlocker, turnedBoxBlocker, type RayBlocker } from './rayBlockers.ts';
import { SPEAKER } from './scenery/speakers.ts';
import { planWorkspace, type GearFootprint, type WorkspaceLayout } from './workspaceLayout.ts';

/** Cables cross a populated panel on top of its knobs, not through them. */
const KNOB_CLEARANCE = 9;
const GEAR_HEIGHT = Math.max(EXTERNAL_BOX.height, MODULE_DEPTH_MM + 3);

/** Footprints of everything that lies on the desk, in project order, followed by what is about to join it. */
function deskFootprints(project: Project, alsoParked: ReadonlySet<string> = new Set()): GearFootprint[] {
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
    if (instance.status === 'external')
      return [{ id: instance.id, width: width + EXTERNAL_BOX.rim * 2, depth: height + EXTERNAL_BOX.rim * 2 }];
    return isParked(instance, placements.has(instance.id)) || alsoParked.has(instance.id)
      ? [{ id: instance.id, width, depth: height }]
      : [];
  });
}

/** `before` is the layout until now; gear stays where it lay, whatever comes or goes around it. */
export function planDesk(
  project: Project,
  cabinet: Cabinet,
  before?: WorkspaceLayout,
  alsoParked?: ReadonlySet<string>,
): WorkspaceLayout {
  return planWorkspace(cabinet.bounds, deskFootprints(project, alsoParked), before);
}

/** The level surfaces cables shade where they rest on them: the desk and what lies on it. */
export function cableFloors({ desk, gear }: WorkspaceLayout): Floor[] {
  return [
    { ...desk, y: desk.topY },
    ...[...gear.values()].map(({ x, z, width, depth }) => ({
      minX: x,
      maxX: x + width,
      minZ: z,
      maxZ: z + depth,
      y: desk.topY + GEAR_HEIGHT,
    })),
  ];
}

/** What cables come to rest on. */
export function cableObstacles(cabinet: Cabinet, layout: WorkspaceLayout): Obstacle[] {
  const { desk } = layout;
  return [
    ...cabinet.outlines.map(({ points, minX, maxX }) => extrudedSolid(points, minX, maxX, KNOB_CLEARANCE)),
    ...[...layout.gear.values()].map(({ x, z, width, depth }) =>
      boxSolid(
        { minX: x, maxX: x + width, minZ: z, maxZ: z + depth },
        desk.topY - desk.thickness,
        desk.topY + GEAR_HEIGHT,
      ),
    ),
    tabletop(desk, desk.topY),
  ];
}

/** What hides the rack from a pointer: the case always, the furniture only while it is shown. */
export function pointerBlockers(cabinet: Cabinet, layout: WorkspaceLayout, studioVisible: boolean): RayBlocker[] {
  const blockers = cabinet.outlines.map(({ points, minX, maxX }) => extrusionBlocker(points, minX, maxX));
  if (!studioVisible) return blockers;
  const { desk, speakers } = layout;
  blockers.push(slabBlocker(desk, desk.topY - desk.thickness, desk.topY));
  for (const { x, z, yaw, tweeterY } of speakers)
    blockers.push(
      turnedBoxBlocker({ x, y: tweeterY - 87, z }, { x: SPEAKER.width, y: SPEAKER.height, z: SPEAKER.depth }, yaw),
    );
  return blockers;
}
