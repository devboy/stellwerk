/**
 * The one way pictures hang, their middles on one line, with air around them, and what belongs together side by side.
 * The back wall holds the group of the makers' own nights and, to its left, what is listed for it. Every other picture is on a
 * side wall, to be found by looking around. Each wall is read from left to right.
 */
import type { WorkspaceLayout } from '../workspaceLayout.ts';
import { SIDE_WALL } from './sideWall.ts';
import { BACK_PIERS, ON_THE_PANELS as ON_THE_BACK } from '../workspaceLayout.ts';
import { frameSize } from './frameSizes.ts';

export type Wall = 'right' | 'left';
/** What has no room on its own wall goes on along the other. */
const WALLS: readonly Wall[] = ['right', 'left'];

/** What of a frame says where it hangs. Those of one `group` that follow each other hang together. */
/** A side wall that has pictures on stretches, or the back wall. */
export type Hung = { width: number; wall: Wall | 'back'; group?: string };
export type WallSpot = { x: number; y: number; z: number; turn: number };
/** Where pictures hang follows from the size of the room and nothing that is in it. */
type Layout = Pick<WorkspaceLayout, 'room' | 'floorY'>;

/** The group that hangs beside the rack. */
export const FRONT_GROUP = 'own-gigs';
/** The height of the line above the floor, beside the rack and, above the case in a narrow picture. */
const LINE = { wide: 1050, narrow: 1450 };
/** In a narrow picture the case stands before the line, so the group hangs left of the middle above it. */
const NARROW_MIDDLE = -700;
/** The sheet beside the rack when it hangs there alone; the frame begins where this one's would. */
export const ALONE = { width: 500, height: 707 };
/** Those of a group there are this high, so that their widths follow their proportions. */
export const PAIR_HEIGHT = 481;

/** Higher than this above the floor, a case takes the pictures up with it. */
/** In front of the panels. */
const ON_THE_PANELS = 64;
/** Free wall to a pier, a corner or the edge of a panel; between pictures; and between those of a group. */
export const AIR = { edge: 300, apart: 200, together: 40 };

/** No further left than this on the back wall: beyond it a speaker would stand before a picture. */
const BACK_FROM = -1000;

/** The height of the line on which all pictures hang. */
export const lineHeight = ({ floorY }: Pick<WorkspaceLayout, 'floorY'>, narrow = false) =>
  floorY + (narrow ? LINE.narrow : LINE.wide);

/** Where the front group of this width begins from the middle of the wall: against the right pier, or, above the case in a narrow picture. */
function frontFrom(narrow: boolean, width: number): number {
  const most = BACK_PIERS.offset - BACK_PIERS.width / 2 - AIR.edge;
  return narrow ? NARROW_MIDDLE - width / 2 : most - width;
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
    spots: (WallSpot | undefined)[] = frames.map(() => undefined),
    middle = (room.minX + room.maxX) / 2;
  /** Hangs one beside the other on the back wall, the last ending at `end`; what would reach too far gets no place. */
  const leftOfThePair = (row: readonly number[], end: number) => {
    let right = end;
    for (const index of row.toReversed()) {
      const left = right - frames[index]!.width;
      if (left < middle + BACK_FROM) return;
      spots[index] = { x: (left + right) / 2, y, z: room.minZ + ON_THE_BACK, turn: 0 };
      right = left - AIR.apart;
    }
  };
  for (const unit of units(frames)) {
    if (frames[unit[0]!]!.wall === 'back' && frames[unit[0]!]!.group !== FRONT_GROUP) continue;
    const width = unit.reduce((sum, index) => sum + frames[index]!.width + AIR.together, -AIR.together),
      { wall: own, group } = frames[unit[0]!]!;
    /** Puts the frames of the unit side by side, each where `at` says for the distance of its middle from the first. */
    const sideBySide = (at: (middle: number) => Omit<WallSpot, 'y'>) => {
      let along = 0;
      for (const index of unit) {
        spots[index] = { ...at(along + frames[index]!.width / 2), y };
        along += frames[index]!.width + AIR.together;
      }
    };
    if (group === FRONT_GROUP) {
      const from = middle + frontFrom(narrow, width);
      sideBySide(along => ({ x: from + along, z: room.minZ + ON_THE_BACK, turn: 0 }));
      leftOfThePair(
        frames.flatMap(({ wall, group }, index) => (wall === 'back' && group !== FRONT_GROUP ? [index] : [])),
        from - AIR.apart,
      );
      continue;
    }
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
