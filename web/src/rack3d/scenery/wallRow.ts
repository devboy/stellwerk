/**
 * The one way pictures hang, their middles on one line, with air around them. The back wall holds one row beside the rack,
 * in the order each picture states. Every other picture is on a side wall, to be found by looking around, what belongs
 * together side by side. Each wall is read from left to right.
 */
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import { SIDE_WALL } from './sideWall.ts';
import { BACK_PIERS, ON_THE_PANELS as ON_THE_BACK } from '../workspaceLayout.ts';
import { frameSize } from './frameSizes.ts';

export type Wall = 'right' | 'left';
/** What has no room on its own wall goes on along the other. */
const WALLS: readonly Wall[] = ['right', 'left'];

/**
 * What of a frame says where it hangs: a side wall or the back wall, there its `place` in the row, and on a side wall the
 * `group` whose frames, following each other, hang together. `ours` marks the makers' own.
 */
export type Hung = { width: number; wall: Wall | 'back'; group?: string; place?: number; ours?: boolean };
export type WallSpot = { x: number; y: number; z: number; turn: number };
/** Where pictures hang follows from the size of the room and nothing that is in it. */
type Layout = Pick<WorkspaceLayout, 'room' | 'floorY'>;

/** The height of the line above the floor, beside the rack and, above the case in a narrow picture. */
const LINE = { wide: 1050, narrow: 1450 };
/** In a narrow picture the case stands before the line, so only the makers' own hang left of the middle above it. */
const NARROW_MIDDLE = -700;
/** The sheet of the first show when nothing else hangs in its row. */
export const ALONE = { width: 500, height: 707 };
/** Those of a row are this high, so that their widths follow their proportions. */
export const ROW_HEIGHT = 481;

/** Higher than this above the floor, a case takes the pictures up with it. */
/** In front of the panels. */
const ON_THE_PANELS = 64;
/** Free wall to a pier, a corner or the edge of a panel; between pictures; and between those of a group on a side wall. */
export const AIR = { edge: 300, apart: 200, together: 40 };

/** No further left than this on the back wall: beyond it a speaker would stand before a picture. */
const BACK_FROM = -940;

/** The height of the line on which all pictures hang. */
export const lineHeight = ({ floorY }: Pick<WorkspaceLayout, 'floorY'>, narrow = false) =>
  floorY + (narrow ? LINE.narrow : LINE.wide);

/**
 * The back wall's row ends at the right pier and runs leftwards from there, so that those missing, as in a committed
 * picture of the app, leave no gap. What would reach too far to the left gets no place. A narrow picture has the row
 * above the case, with the makers' own only.
 */
function backRow(layout: Layout, frames: readonly Hung[], narrow: boolean): [number, number][] {
  const middle = (layout.room.minX + layout.room.maxX) / 2,
    most = BACK_PIERS.offset - BACK_PIERS.width / 2 - AIR.edge,
    row = frames
      .flatMap(({ wall, ours }, index) => (wall === 'back' && (!narrow || ours) ? [index] : []))
      .sort((one, two) => (frames[one]!.place ?? 0) - (frames[two]!.place ?? 0)),
    width = row.reduce((sum, index) => sum + frames[index]!.width + AIR.apart, -AIR.apart),
    centres: [number, number][] = [];
  let right = middle + (narrow ? Math.min(most, NARROW_MIDDLE + width / 2) : most);
  for (const index of row.toReversed()) {
    const left = right - frames[index]!.width;
    if (left < middle + (narrow ? -most - AIR.edge : BACK_FROM)) break;
    centres.push([index, (left + right) / 2]);
    right = left - AIR.apart;
  }
  return centres;
}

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
export function wallRow(layout: Layout, frames: readonly Hung[], narrow = false): (WallSpot | undefined)[] {
  const { room } = layout,
    y = lineHeight(layout, narrow),
    free = stretches(layout),
    taken = new Map<Stretch, number>(),
    spots: (WallSpot | undefined)[] = frames.map(() => undefined);
  for (const [index, x] of backRow(layout, frames, narrow))
    spots[index] = { x, y, z: room.minZ + ON_THE_BACK, turn: 0 };
  for (const unit of units(frames)) {
    if (frames[unit[0]!]!.wall === 'back') continue;
    const width = unit.reduce((sum, index) => sum + frames[index]!.width + AIR.together, -AIR.together),
      { wall: own } = frames[unit[0]!]!;
    /** Puts the frames of the unit side by side, each where `at` says for the distance of its middle from the first. */
    const sideBySide = (at: (middle: number) => Omit<WallSpot, 'y'>) => {
      let along = 0;
      for (const index of unit) {
        spots[index] = { ...at(along + frames[index]!.width / 2), y };
        along += frames[index]!.width + AIR.together;
      }
    };
    const stretch = [...free.filter(({ wall }) => wall === own), ...free.filter(({ wall }) => wall !== own)].find(
      one => (taken.get(one) ?? one.from) + width <= one.to + 1e-6,
    );
    if (!stretch) continue;
    const from = taken.get(stretch) ?? stretch.from;
    taken.set(stretch, from + width + AIR.apart);
    // Left to right runs toward the front on the right wall and toward the back on the left wall.
    sideBySide(middle =>
      stretch.wall === 'right'
        ? { x: room.maxX - ON_THE_PANELS, z: room.minZ + from + middle, turn: -Math.PI / 2 }
        : { x: room.minX + ON_THE_PANELS, z: room.minZ + stretch.from + stretch.to - from - middle, turn: Math.PI / 2 },
    );
  }
  return spots;
}
