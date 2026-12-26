/**
 * Every picture but the poster beside the rack hangs on a side wall, to be found by looking around, its middle at the
 * same height as that poster. Each wall is read from left to right.
 */
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import { SIDE_WALL } from './sideWall.ts';

export type Wall = 'right' | 'left';
/** What has no room on its own wall goes on along the ones after it. */
const WALLS: readonly Wall[] = ['right', 'left'];

/** What of a frame says where it hangs. */
export type Hung = { width: number; wall: Wall };
export type WallSpot = { x: number; y: number; z: number; turn: number };
type Layout = Pick<WorkspaceLayout, 'room' | 'floorY' | 'caseTop'>;

/** Higher than this above the floor, a case takes the pictures up with it. */
const USUAL_CASE_TOP = 1300;
/** In front of the panels. */
const ON_THE_PANELS = 64;
const GAP = 60;

/** The height of the line on which all pictures hang beside the rack, this far above the floor for a usual case. */
export const lineHeight = ({ floorY, caseTop }: Pick<WorkspaceLayout, 'floorY' | 'caseTop'>, above = 1050) =>
  floorY + above + Math.max(0, caseTop - floorY - USUAL_CASE_TOP);

/** A free piece of wall: `at` gives the place of a point this far along it. */
type Stretch = { from: number; to: number; at(along: number): Omit<WallSpot, 'y'> };

/** The fabric panels, and the corner behind the listener. */
function stretches({ room }: Layout): Record<Wall, Stretch[]> {
  const pieces = [
    ...SIDE_WALL.panels.map(middle => [middle - SIDE_WALL.panel / 2, middle + SIDE_WALL.panel / 2] as const),
    [SIDE_WALL.piers.at(-1)! + SIDE_WALL.pier / 2 + GAP / 2, room.maxZ - room.minZ - GAP / 2] as const,
  ];
  return {
    right: pieces.map(([from, to]) => ({
      from,
      to,
      at: along => ({ x: room.maxX - ON_THE_PANELS, z: room.minZ + along, turn: -Math.PI / 2 }),
    })),
    // Left to right runs toward the back on the left wall.
    left: pieces.map(([from, to]) => ({
      from,
      to,
      at: along => ({ x: room.minX + ON_THE_PANELS, z: room.minZ + from + to - along, turn: Math.PI / 2 }),
    })),
  };
}

/** Where each of these frames hangs, in their order; one for which no wall is left has no place. */
export function wallRow(layout: Layout, frames: readonly Hung[]): (WallSpot | undefined)[] {
  const y = lineHeight(layout),
    free = stretches(layout),
    taken = new Map<Stretch, number>();
  return frames.map(({ width, wall }) => {
    for (const stretch of WALLS.slice(WALLS.indexOf(wall)).flatMap(name => free[name])) {
      const from = taken.get(stretch) ?? stretch.from;
      if (from + width > stretch.to + 1e-6) continue;
      taken.set(stretch, from + width + GAP);
      return { ...stretch.at(from + width / 2), y };
    }
    return undefined;
  });
}
