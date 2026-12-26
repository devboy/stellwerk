/**
 * The things of the studio on the desk that can be moved and taken off: where the user put them, for the layout of the
 * room, and what of them the pointer can reach.
 */
import * as THREE from 'three';
import { DESK_GRID, type StudioThing } from '../../generated/contracts.ts';
import { STUDIO_SIZE, type StudioDecor, type StudioSet } from '../../model/desk/decor.ts';
import type { Point } from '../../model/desk/outline.ts';
import { yawOf } from '../../model/desk/place.ts';
import { studioId } from '../../views/desk.ts';
import type { CableStand } from '../cableStand.ts';
import type { WorkspaceLayout } from '../workspaceLayout.ts';

/** Where the layout keeps each. */
const AT = { plant: 'deskPlant', lamp: 'deskLamp', cactus: 'deskCactus', headphones: 'headphones' } as const;
const KINDS = Object.keys(AT) as StudioDecor[];

export type StudioBody = { thing: string; box: THREE.Box3 };

const inWorld = ({ x, z }: { x: number; z: number }, origin: Point): Point => ({
  x: origin.x + x * DESK_GRID.stepMm,
  z: origin.z + z * DESK_GRID.stepMm,
});

export function studioSet(studio: readonly StudioThing[] | undefined, origin: Point): StudioSet {
  const set: StudioSet = {};
  for (const { kind, place, off } of studio ?? [])
    if (kind in AT && (off || place)) set[kind as StudioDecor] = off ? 'off' : inWorld(place!, origin);
  return set;
}

/** The layout as before, with the small things where they are wanted now. */
export const withStudio = (before: WorkspaceLayout, now: WorkspaceLayout): WorkspaceLayout => ({
  ...before,
  ...Object.fromEntries(KINDS.map(kind => [AT[kind], now[AT[kind]]])),
});

/** Takes the cable holder from the side of its case to where it was put, if it was. */
export function placeHolder(
  holder: THREE.Object3D,
  stand: CableStand,
  studio: readonly StudioThing[] | undefined,
  origin: Point,
) {
  const place = studio?.find(({ kind }) => kind === 'holder')?.place;
  if (!place) return;
  holder.rotation.set(0, yawOf(place.turn), 0);
  holder.updateMatrixWorld(true);
  const at = stand.bounds().applyMatrix4(holder.matrixWorld).getCenter(new THREE.Vector3()),
    wanted = inWorld(place, origin);
  holder.position.x += wanted.x - at.x;
  holder.position.z += wanted.z - at.z;
  holder.updateMatrixWorld(true);
}

export function studioBodies(layout: WorkspaceLayout, holder: THREE.Box3): StudioBody[] {
  return [
    { thing: studioId('holder'), box: holder },
    ...KINDS.flatMap(kind => {
      const at = layout[AT[kind]];
      if (!at) return [];
      const { width, depth, height } = STUDIO_SIZE[kind];
      return [
        {
          thing: studioId(kind),
          box: new THREE.Box3(
            new THREE.Vector3(at.x - width / 2, at.y, at.z - depth / 2),
            new THREE.Vector3(at.x + width / 2, at.y + height, at.z + depth / 2),
          ),
        },
      ];
    }),
  ];
}
