import type { Project } from '../../generated/contracts.ts';
import type { FlatView } from '../../rack3d/view/specialViews.ts';
import { toWorld, type Bounds, type Point } from '../../rack2d/camera.ts';
import { hangingCurve, pluggedCables } from '../../rack2d/plugs.ts';
import { layoutRack } from '../../rack2d/rackLayout.ts';

/** The flat picture of the rack, in millimetres with Y down, and the part of it that is on the screen. */
export type FlatPlan = {
  modules: ReadonlyMap<string, Bounds>;
  /** Modules in the order in which they set off: row by row from the top, the desk last. */
  rows: readonly (readonly string[])[];
  cables: ReadonlyMap<string, readonly Point[]>;
  middle: Point;
  bottom: number;
  /** What the screen shows of it. */
  seen: { middle: Point; height: number };
};

const CABLE_POINTS = 44;

export function planFlat(project: Project, { camera, size }: FlatView): FlatPlan {
  const { modules, rows, deskItems, caseBounds } = layoutRack(project),
    { placements } = project.case;
  return {
    modules,
    bottom: caseBounds.y + caseBounds.height,
    rows: [
      ...rows.map(({ row }) => placements.filter(({ rowId }) => rowId === row.id).map(({ instanceId }) => instanceId)),
      deskItems.map(({ id }) => id),
    ],
    cables: new Map(
      pluggedCables(project, modules).map(({ cable, from, to }) => [cable.id, sample(hangingCurve(from, to))]),
    ),
    middle: { x: caseBounds.x + caseBounds.width / 2, y: caseBounds.y + caseBounds.height / 2 },
    seen: { middle: toWorld(camera, { x: size.width / 2, y: size.height / 2 }), height: size.height / camera.scale },
  };
}

function sample([a, b, c, d]: readonly [Point, Point, Point, Point]): Point[] {
  return Array.from({ length: CABLE_POINTS }, (_, index) => {
    const t = index / (CABLE_POINTS - 1),
      s = 1 - t,
      at = (axis: 'x' | 'y') =>
        s * s * s * a[axis] + 3 * s * s * t * b[axis] + 3 * s * t * t * c[axis] + t * t * t * d[axis];
    return { x: at('x'), y: at('y') };
  });
}
