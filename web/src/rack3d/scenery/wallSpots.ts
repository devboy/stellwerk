/**
 * The free stretches of wall where the user's pictures hang, given in the order they are filled: first on the back wall
 * left of the rack, across from the poster there, then on the side walls and behind the listener.
 */
import { BACK_PIERS, POSTER, type WorkspaceLayout } from '../workspaceLayout.ts';

export type WallSpot = { x: number; y: number; z: number; turn: number };

/** How high the middle of a picture hangs. */
const EYE = 1500;
/** The middle of the free stretch from the back corner to the first pier, and from the last pier to the front corner. */
const FROM_BACK = 540,
  FROM_FRONT = 555;

/** The largest a picture hangs, that of a 61 x 91 cm poster, and how wide its frame then is. */
export const PICTURE = { width: 610, height: 915, framed: 702 };
/** Where on the back wall the first two want to be: left of the rack above the speaker, and above the case. */
const BACK = [
  { x: -1170, y: 1650 },
  { x: -300, y: 1920 },
];

type Layout = Pick<WorkspaceLayout, 'room' | 'floorY' | 'poster'>;

/**
 * The first two on the back wall, each at the place nearest to the wanted one where it hangs whole between or outside
 * the piers, clear of the poster of the first show and of each other. One that has no such place is left out.
 */
function behindTheDesk({ room, floorY, poster }: Layout): WallSpot[] {
  const half = PICTURE.framed / 2,
    inner = BACK_PIERS.offset - BACK_PIERS.width / 2 - half - POSTER.gap,
    outer = BACK_PIERS.offset + BACK_PIERS.width / 2 + half + POSTER.gap;
  const taken = [{ x: poster.wide, width: POSTER.width }];
  return BACK.flatMap(({ x: wanted, y }) => {
    const x = [wanted, -wanted, -inner, inner, -outer, outer].find(
      at =>
        (Math.abs(at) <= inner || Math.abs(at) >= outer) &&
        at - half >= room.minX &&
        at + half <= room.maxX &&
        taken.every(other => Math.abs(at - other.x) >= half + other.width / 2 + POSTER.gap),
    );
    if (x === undefined) return [];
    taken.push({ x, width: PICTURE.framed });
    return [{ x, y: floorY + y, z: room.minZ + POSTER.onPanels, turn: 0 }];
  });
}

/** In a narrow picture the poster of the first show hangs where these would, so they take the side walls. */
export function wallSpots(layout: Layout, narrow: boolean): WallSpot[] {
  const { room, floorY } = layout;
  const y = floorY + EYE,
    back = room.minZ + FROM_BACK,
    front = room.maxZ - FROM_FRONT;
  const left = (z: number) => ({ x: room.minX, y, z, turn: Math.PI / 2 }),
    right = (z: number) => ({ x: room.maxX, y, z, turn: -Math.PI / 2 });
  return [
    ...(narrow ? [] : behindTheDesk(layout)),
    left(back),
    right(back),
    left(front),
    right(front),
    { x: (room.minX + room.maxX) / 2, y, z: room.maxZ, turn: Math.PI },
  ];
}
