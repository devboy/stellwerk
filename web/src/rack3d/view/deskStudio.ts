/**
 * The things of the studio on the desk that can be moved and taken off: where the user put them, for the layout of the
 * room, and what of them the pointer can reach.
 */
import * as THREE from 'three';
import { DESK_GRID, type StudioThing } from '../../generated/contracts.ts';
import { STUDIO_SIZE, type StudioDecor } from '../../model/desk/decor.ts';
import type { Point } from '../../model/desk/outline.ts';
import { yawOf } from '../../model/desk/place.ts';
import { studioId } from '../../views/desk.ts';
import type { WorkspaceLayout } from '../workspaceLayout.ts';

/** Where the layout keeps each. */
const AT = { plant: 'deskPlant', lamp: 'deskLamp', cactus: 'deskCactus', headphones: 'headphones' } as const;
const KINDS = Object.keys(AT) as StudioDecor[];

/** `box` is the room it takes, which its grip stands at; `shape` is what of it is seen, which the pointer has to meet. */
export type StudioBody = {
  /** It is screwed to a rack, so it has no grip to be carried by. */
  fixed?: boolean;
  thing: string;
  box: THREE.Box3;
  shape: THREE.Object3D | null;
};

/** The name its scenery goes by. */
export const studioShape = (kind: StudioDecor) => `studio-thing:${kind}`;

const inWorld = ({ x, z }: { x: number; z: number }, origin: Point): Point => ({
  x: origin.x + x * DESK_GRID.stepMm,
  z: origin.z + z * DESK_GRID.stepMm,
});

/** The layout as before, with the small things where they are wanted now. */
export const withStudio = (before: WorkspaceLayout, now: WorkspaceLayout): WorkspaceLayout => ({
  ...before,
  ...Object.fromEntries(KINDS.map(kind => [AT[kind], now[AT[kind]]])),
});

/**
 * What the pointer chooses by a click. A click on a cable in the holder takes that cable, which the pointer asks before
 * any of this; its steel, `holder`, chooses it.
 */
export function studioBodies(
  layout: WorkspaceLayout,
  shapeOf: (kind: StudioDecor) => THREE.Object3D | null,
  holder: THREE.Box3,
  holderHangs = false,
): StudioBody[] {
  const small = KINDS.flatMap(kind => {
    const at = layout[AT[kind]];
    if (!at) return [];
    const { width, depth, height } = STUDIO_SIZE[kind];
    return [
      {
        thing: studioId(kind),
        shape: shapeOf(kind),
        box: new THREE.Box3(
          new THREE.Vector3(at.x - width / 2, at.y, at.z - depth / 2),
          new THREE.Vector3(at.x + width / 2, at.y + height, at.z + depth / 2),
        ),
      },
    ];
  });
  return [...small, { thing: studioId('holder'), shape: null, box: holder, fixed: holderHangs }];
}
