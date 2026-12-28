/**
 * The things of the studio on the desk that can be moved and taken off: where the user put them, for the layout of the
 * room, and what of them the pointer can reach.
 */
import * as THREE from 'three';
import { DESK_GRID, type StudioThing } from '../../generated/contracts.ts';
import { STUDIO_SIZE, type StudioDecor } from '../../model/desk/decor.ts';
import type { Point } from '../../model/desk/outline.ts';
import { yawOf } from '../../model/desk/place.ts';
import { studioId } from '../../model/desk/decor.ts';
import type { WorkspaceLayout } from '../workspaceLayout.ts';

/** Where the layout keeps each. */
const AT = { plant: 'deskPlant', lamp: 'deskLamp', cactus: 'deskCactus', headphones: 'headphones' } as const;
const KINDS = Object.keys(AT) as StudioDecor[];
/** The holder's steel is mostly edge-on and thin, so so far around it means it too. Its cables still go first. */
const HOLDER_REACH_MM = 16;

/**
 * `box` is the room it takes, which its menu and grip stand at. `body` is what the pointer has to meet: what of it is
 * seen, or a box where that is too thin to aim at.
 */
export type StudioBody = { thing: string; box: THREE.Box3; body: THREE.Object3D | THREE.Box3 | null };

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
 * any of this; the rest of `holder`, the room of its steel, chooses it.
 */
export function studioBodies(
  layout: WorkspaceLayout,
  /** Null while the room is off, with whose things only the holder stays, which hangs on the rack. */
  shapeOf: ((kind: StudioDecor) => THREE.Object3D | null) | null,
  holder: THREE.Box3,
): StudioBody[] {
  const small = (shapeOf ? KINDS : []).flatMap(kind => {
    const at = layout[AT[kind]];
    if (!at) return [];
    const { width, depth, height } = STUDIO_SIZE[kind];
    return [
      {
        thing: studioId(kind),
        body: shapeOf!(kind),
        box: new THREE.Box3(
          new THREE.Vector3(at.x - width / 2, at.y, at.z - depth / 2),
          new THREE.Vector3(at.x + width / 2, at.y + height, at.z + depth / 2),
        ),
      },
    ];
  });
  return [...small, { thing: studioId('holder'), box: holder, body: holder.clone().expandByScalar(HOLDER_REACH_MM) }];
}
