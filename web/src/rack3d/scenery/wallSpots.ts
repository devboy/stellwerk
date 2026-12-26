/**
 * The free stretches of wall where the user's pictures hang, given in the order they are filled: first on the back wall
 * left of the rack, across from the poster there, then on the side walls and behind the listener.
 */
import type { WorkspaceLayout } from '../workspaceLayout.ts';

export type WallSpot = { x: number; y: number; z: number; turn: number };

/** How high the middle of a picture hangs. */
const EYE = 1500;
/** The middle of the free stretch from the back corner to the first pier, and from the last pier to the front corner. */
const FROM_BACK = 540,
  FROM_FRONT = 555;

/** On the panels of the back wall: left of the rack above the speaker, and above the case. */
const ON_THE_PANELS = 64;
const BACK = [
  { x: -1170, y: 1650 },
  { x: -300, y: 1920 },
];

/** In a narrow picture the poster of the first show hangs where these would, so they take the side walls. */
export function wallSpots({ room, floorY }: Pick<WorkspaceLayout, 'room' | 'floorY'>, narrow: boolean): WallSpot[] {
  const y = floorY + EYE,
    back = room.minZ + FROM_BACK,
    front = room.maxZ - FROM_FRONT;
  const left = (z: number) => ({ x: room.minX, y, z, turn: Math.PI / 2 }),
    right = (z: number) => ({ x: room.maxX, y, z, turn: -Math.PI / 2 });
  const behind = (narrow ? [] : BACK).map(spot => ({
    x: spot.x,
    y: floorY + spot.y,
    z: room.minZ + ON_THE_PANELS,
    turn: 0,
  }));
  return [
    ...behind,
    left(back),
    right(back),
    left(front),
    right(front),
    { x: (room.minX + room.maxX) / 2, y, z: room.maxZ, turn: Math.PI },
  ];
}
