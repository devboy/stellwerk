import * as THREE from 'three';
import type { Project } from '../../generated/contracts.ts';
import type { LentScene, LentTable } from '../../rack3d/lentScene.ts';
import { rackBounds } from '../../rack3d/views.ts';

/** What there is to photograph: points that have to be in the picture, and the way they face. */
export type Subject = { points: readonly THREE.Vector3[]; facing: THREE.Vector3 };

const cornersOf = ({ min, max }: THREE.Box3) =>
  [min.x, max.x].flatMap(x => [min.y, max.y].flatMap(y => [min.z, max.z].map(z => new THREE.Vector3(x, y, z))));
const FRONT = new THREE.Vector3(0, 0, 1);
/** Plugs this close together count as one bundle of cables. */
const BUNDLE_MM = 95;

export function moduleSubject(scene: LentScene, instanceId: string): Subject | null {
  const panel = scene.panels().get(instanceId);
  if (!panel) return null;
  const { width, height, object } = panel;
  return {
    points: [
      [0, 0],
      [width, 0],
      [0, -height],
      [width, -height],
    ].map(([x, y]) => new THREE.Vector3(x, y, 0).applyMatrix4(object.matrixWorld)),
    facing: FRONT.clone().transformDirection(object.matrixWorld),
  };
}

/** The case alone, or with the modules and boxes on the desk that belong to the patch. */
export function rackSubject(scene: LentScene, project: Project, withDesk: boolean): Subject {
  const placed = new Set(project.case.placements.map(({ instanceId }) => instanceId));
  const beside = withDesk
    ? project.instances.filter(({ id }) => !placed.has(id)).flatMap(({ id }) => moduleSubject(scene, id)?.points ?? [])
    : [];
  return { points: [...cornersOf(rackBounds(project)), ...beside], facing: FRONT };
}

/** Of what a picture shows as a whole: the desk with all on it, or the rack at hand. */
export type Of = 'desk' | 'rack';
/** The whole of a picture, as the shots and films that show all of it need it. */
export type Whole = {
  /** What has to be in the picture; with `withBench`, also the modules beside the case that belong to the patch. */
  body(withBench: boolean): Subject;
  /** What has to be sharp of it, cables apart. */
  faces(): THREE.Vector3[];
  cables(): THREE.Vector3[];
  /** Whether it is a desk: wide and flat, so it is seen from further above. */
  wide: boolean;
};

/** With one rack alone, whatever is asked for is that rack; without a rack it is the desk. `project` is the rack's. */
export function wholeOf(scene: LentScene, project: Project | null, of: Of): Whole {
  const table = scene.table(),
    desk = table && (of === 'desk' || !project) ? table : null;
  const others = desk?.things.filter(({ atHand }) => !atHand).flatMap(({ points }) => points) ?? [];
  const own = project && !desk && table ? project.patch.connections.map(({ id }) => id) : undefined;
  return {
    wide: !!desk,
    body(withBench) {
      const rack = project && rackSubject(scene, project, withBench);
      if (!desk) return rack!;
      return { points: [...desk.things.flatMap(({ points }) => points), ...(rack?.points ?? [])], facing: FRONT };
    },
    faces: () => [...rackFaces(scene, project), ...others],
    cables: () => cableLines(scene, own),
  };
}

/** One thing of the desk, seen from in front and above. */
export function thingSubject(scene: LentScene, thingId: string): Subject | null {
  const thing = scene.table()?.things.find(({ id }) => id === thingId);
  return thing ? { points: thing.points, facing: new THREE.Vector3(0, 1, 0.6).normalize() } : null;
}

/** Where most cables come together. */
export function bundleSubject(scene: LentScene): Subject | null {
  const plugs = [...scene.cables().values()].flatMap(({ plugs: { from, to } }) => [from, to]);
  if (!plugs.length) return null;
  const near = (middle: THREE.Vector3) => plugs.filter(({ position }) => position.distanceTo(middle) < BUNDLE_MM);
  const bundle = plugs
    .map(({ position }) => near(position))
    .reduce((best, next) => (next.length > best.length ? next : best));
  const facing = bundle.reduce((sum, { normal }) => sum.add(normal), new THREE.Vector3()).normalize();
  return { points: bundle.map(({ position }) => position.clone()), facing };
}

/** Which of these has the most cable ends, and among those the one that comes first. */
function busiest(ids: readonly string[], ends: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const id of ends) counts.set(id, (counts.get(id) ?? 0) + 1);
  return ids.reduce<string | null>(
    (best, id) => ((counts.get(id) ?? 0) > (counts.get(best ?? '') ?? 0) ? id : best),
    null,
  );
}

/** The module with the most cables. */
export const busiestModule = (project: Project) =>
  busiest(
    project.instances.map(({ id }) => id),
    project.patch.connections.flatMap(({ from, to }) => [from.instanceId, to.instanceId]),
  );

/** The thing of the desk with the most cables, else its first one. */
export function busiestThing({ things, cables }: LentTable): string | null {
  const ids = things.map(({ id }) => id);
  return (
    busiest(
      ids,
      cables.flatMap(({ from, to }) => [from, to]),
    ) ??
    ids[0] ??
    null
  );
}

/** Points all over a face with these corners, close enough together that whatever a picture shows of it has some. */
export function faceGrid(
  bottomLeft: THREE.Vector3,
  topLeft: THREE.Vector3,
  bottomRight: THREE.Vector3,
  topRight: THREE.Vector3,
): THREE.Vector3[] {
  return [0, 1, 2, 3, 4].flatMap(across =>
    [0, 1, 2, 3, 4, 5, 6].map(up =>
      bottomLeft
        .clone()
        .lerp(bottomRight, across / 4)
        .lerp(topLeft.clone().lerp(topRight, across / 4), up / 6),
    ),
  );
}

/** The faceplates of these modules. */
export function facesOf(scene: LentScene, instanceIds: Iterable<string>): THREE.Vector3[] {
  return [...new Set(instanceIds)].flatMap(id => {
    const corners = moduleSubject(scene, id)?.points;
    return corners ? faceGrid(corners[2]!, corners[0]!, corners[3]!, corners[1]!) : [];
  });
}

/** The faceplates of every module in the case. */
export const rackFaces = (scene: LentScene, project: Project | null) =>
  facesOf(scene, project?.case.placements.map(({ instanceId }) => instanceId) ?? []);

/** How these cables hang, or all of them. */
export function cableLines(scene: LentScene, ids?: Iterable<string>): THREE.Vector3[] {
  const puppets = scene.cables();
  return [...(ids ?? puppets.keys())].flatMap(id => puppets.get(id)?.line ?? []);
}
