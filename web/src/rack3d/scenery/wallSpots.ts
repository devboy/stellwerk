/**
 * The free stretches of wall where pictures can hang, besides the back wall behind the desk: between the corners and the
 * brick piers of the side walls, and the wall behind the listener. Given in the order they are filled.
 */
import type { WorkspaceLayout } from '../workspaceLayout.ts';

export type WallSpot = { x: number; y: number; z: number; turn: number };

/** How high the middle of a picture hangs. */
const EYE = 1500;
/** The middle of the free stretch from the back corner to the first pier, and from the last pier to the front corner. */
const FROM_BACK = 540,
  FROM_FRONT = 555;

export function wallSpots({ room, floorY }: Pick<WorkspaceLayout, 'room' | 'floorY'>): WallSpot[] {
  const y = floorY + EYE,
    back = room.minZ + FROM_BACK,
    front = room.maxZ - FROM_FRONT;
  const left = (z: number) => ({ x: room.minX, y, z, turn: Math.PI / 2 }),
    right = (z: number) => ({ x: room.maxX, y, z, turn: -Math.PI / 2 });
  return [
    left(back),
    right(back),
    left(front),
    right(front),
    { x: (room.minX + room.maxX) / 2, y, z: room.maxZ, turn: Math.PI },
  ];
}
