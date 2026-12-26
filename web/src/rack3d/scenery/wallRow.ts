/**
 * The one way pictures hang on the side walls, to be found by looking around: their middles on the line of the poster
 * beside the rack, with air around them, and what belongs together side by side on one wall. Each wall is read from left
 * to right.
 */
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import { SIDE_WALL } from './sideWall.ts';

export type Wall = 'right' | 'left';
/** What has no room on its own wall goes on along the other. */
const WALLS: readonly Wall[] = ['right', 'left'];

/** What of a frame says where it hangs. Those of one `group` that follow each other hang together. */
export type Hung = { width: number; wall: Wall; group?: string };
export type WallSpot = { x: number; y: number; z: number; turn: number };
type Layout = Pick<WorkspaceLayout, 'room' | 'floorY' | 'caseTop'>;

/** Higher than this above the floor, a case takes the pictures up with it. */
const USUAL_CASE_TOP = 1300;
/** In front of the panels. */
const ON_THE_PANELS = 64;
/** Free wall to a pier, a corner or the edge of a panel; between pictures; and between those of a group. */
export const AIR = { edge: 300, apart: 200, together: 40 };

/** The height of the line on which all pictures hang, this far above the floor for a usual case. */
export const lineHeight = ({ floorY, caseTop }: Pick<WorkspaceLayout, 'floorY' | 'caseTop'>, above = 1050) =>
  floorY + above + Math.max(0, caseTop - floorY - USUAL_CASE_TOP);

/** Free wall between two edges, by distance from the back wall. */
type Stretch = { wall: Wall; from: number; to: number };

/** The panels between the piers, and the corner behind the listener. */
function stretches({ room }: Layout): Stretch[] {
  const pieces = [
    ...SIDE_WALL.panels,
    { from: SIDE_WALL.piers.at(-1)! + SIDE_WALL.pier / 2, to: room.maxZ - room.minZ },
  ];
  return WALLS.flatMap(wall => pieces.map(({ from, to }) => ({ wall, from: from + AIR.edge, to: to - AIR.edge })));
}

/** The frames that follow each other in one group, as their places in the order. */
function units(frames: readonly Hung[]): number[][] {
  const all: number[][] = [];
  frames.forEach(({ group }, index) => {
    if (group && frames[index - 1]?.group === group) all.at(-1)!.push(index);
    else all.push([index]);
  });
  return all;
}

/** Where each of these frames hangs, in their order; one for which no wall is left has no place. */
export function wallRow(layout: Layout, frames: readonly Hung[], above?: number): (WallSpot | undefined)[] {
  const { room } = layout,
    y = lineHeight(layout, above),
    free = stretches(layout),
    taken = new Map<Stretch, number>(),
    spots: (WallSpot | undefined)[] = frames.map(() => undefined);
  for (const unit of units(frames)) {
    const width = unit.reduce((sum, index) => sum + frames[index]!.width + AIR.together, -AIR.together),
      own = frames[unit[0]!]!.wall;
    const stretch = [...free.filter(({ wall }) => wall === own), ...free.filter(({ wall }) => wall !== own)].find(
      one => (taken.get(one) ?? one.from) + width <= one.to + 1e-6,
    );
    if (!stretch) continue;
    let along = taken.get(stretch) ?? stretch.from;
    taken.set(stretch, along + width + AIR.apart);
    for (const index of unit) {
      const middle = along + frames[index]!.width / 2;
      along += frames[index]!.width + AIR.together;
      // Left to right runs toward the front on the right wall and toward the back on the left wall.
      spots[index] =
        stretch.wall === 'right'
          ? { x: room.maxX - ON_THE_PANELS, y, z: room.minZ + middle, turn: -Math.PI / 2 }
          : { x: room.minX + ON_THE_PANELS, y, z: room.minZ + stretch.from + stretch.to - middle, turn: Math.PI / 2 };
    }
  }
  return spots;
}
