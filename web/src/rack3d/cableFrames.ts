/**
 * Which frame a cable lives in. One whose ends are both on the same thing of the desk is part of that thing: it hangs in
 * the thing's own frame and goes wherever the thing goes, unchanged. All others hang between things, in the desk's.
 */
import * as THREE from 'three';
import type { CableAnchor } from './cableRoute.ts';
import type { Obstacle } from './obstacles.ts';

export type CableFrame = {
  /** The same for as long as the thing is there, wherever it stands. */
  key: string;
  /** Where the thing is now. */
  matrix: THREE.Matrix4;
  /** What its cables rest on: the thing as seen from itself, and what surrounds it. They hang anew once this is another. */
  shape: string;
};

/** A thing as far as frames are concerned. */
export type FramedThing = {
  object: THREE.Object3D;
  key: string;
  panels: ReadonlyMap<string, { object: THREE.Object3D }>;
};

/** How far a panel may seem to have moved within its thing only because the whole was turned: less than this. */
const SAME_MM = 0.05;

export type CableFrames = {
  /**
   * The frame of this thing among what `arranged` names, which says nothing about where things stand: moving one changes
   * neither. While `settled` says no, things are on their way and its shape is the last one known.
   */
  of(thing: FramedThing, settled: boolean, arranged: string): CableFrame;
};

export function createCableFrames(): CableFrames {
  const known = new WeakMap<THREE.Object3D, { key: string; panels: number[]; version: number }>();
  const around = new WeakMap<THREE.Object3D, string>();
  const panelsWithin = ({ object, panels }: FramedThing) => {
    const inverse = object.matrixWorld.clone().invert(),
      local = new THREE.Matrix4();
    return [...panels.values()].flatMap(panel => [
      ...local.multiplyMatrices(inverse, panel.object.matrixWorld).elements,
    ]);
  };
  return {
    of(thing, settled, arranged) {
      const { object, key } = thing;
      if (settled || !around.has(object)) around.set(object, arranged);
      let seen = known.get(object);
      if (!seen || settled) {
        const panels = panelsWithin(thing);
        const same =
          seen?.key === key &&
          seen.panels.length === panels.length &&
          panels.every((value, index) => Math.abs(value - seen!.panels[index]!) < SAME_MM);
        if (!same) known.set(object, (seen = { key, panels, version: (seen?.version ?? 0) + 1 }));
      }
      return { key: object.uuid, matrix: object.matrixWorld, shape: `${seen!.version} ${around.get(object)}` };
    },
  };
}

/**
 * Names what of the desk's arrangement a thing's own cables hang over: how high the desk is under the things, and what
 * they are. Where they stand, which rack is at hand and what of the studio stepped aside are none of it, so that no
 * cable is worked out anew for those.
 */
export const arrangementOf = (topY: number, things: readonly string[]) => JSON.stringify([topY, things]);

/** The frame of a cable between ends on these things; null where it is the desk's. */
export const sharedFrame = (from: CableFrame | null, to: CableFrame | null) =>
  from && from.key === to?.key ? from : null;

export const anchorIn = (inverse: THREE.Matrix4, { position, normal, exit, ...rest }: CableAnchor): CableAnchor => ({
  ...rest,
  position: position.clone().applyMatrix4(inverse),
  normal: normal.clone().transformDirection(inverse),
  ...(exit && { exit: exit.clone().transformDirection(inverse) }),
});

/** Obstacles that stand in the world, for points that are in a frame. */
export function obstaclesIn(matrix: THREE.Matrix4, inverse: THREE.Matrix4, obstacles: readonly Obstacle[]): Obstacle[] {
  const world = new THREE.Vector3();
  return obstacles.map(obstacle => ({
    pushOut(point, radius) {
      world.set(point.x, point.y, point.z).applyMatrix4(matrix);
      const { x, y, z } = world;
      obstacle.pushOut(world, radius);
      if (world.x === x && world.y === y && world.z === z) return;
      world.applyMatrix4(inverse);
      point.x = world.x;
      point.y = world.y;
      point.z = world.z;
    },
  }));
}
