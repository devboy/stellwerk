import type * as THREE from 'three';
import type { Point3 } from '../hardware/rope.ts';

/** A uniform grid over boxes: asked for a point, it names the boxes that may hold it, in the order they were given. */
export type BoxGrid = { near(point: Point3): readonly number[] };

/** Things far apart would need no end of cells; past this many the cells are made larger instead. */
const MOST_CELLS = 1 << 15;
const NONE: readonly number[] = [];

export function createBoxGrid(boxes: readonly THREE.Box3[], edge: number): BoxGrid {
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (const { min, max } of boxes) {
    minX = Math.min(minX, min.x);
    minY = Math.min(minY, min.y);
    minZ = Math.min(minZ, min.z);
    maxX = Math.max(maxX, max.x);
    maxY = Math.max(maxY, max.y);
    maxZ = Math.max(maxZ, max.z);
  }
  if (!(minX <= maxX)) return { near: () => NONE };
  let size = edge;
  /** Which cell along one axis. Never falls as the value rises, so a point in a box is in one of the box's cells. */
  const cell = (value: number, from: number) => Math.floor((value - from) / size);
  const cells = () => (cell(maxX, minX) + 1) * (cell(maxY, minY) + 1) * (cell(maxZ, minZ) + 1);
  while (cells() > MOST_CELLS) size *= 1.5;
  const wide = cell(maxX, minX) + 1,
    high = cell(maxY, minY) + 1,
    deep = cell(maxZ, minZ) + 1;
  const held = new Array<number[] | undefined>(wide * high * deep);
  boxes.forEach(({ min, max }, index) => {
    for (let k = cell(min.z, minZ); k <= cell(max.z, minZ); k += 1)
      for (let j = cell(min.y, minY); j <= cell(max.y, minY); j += 1)
        for (let i = cell(min.x, minX); i <= cell(max.x, minX); i += 1)
          (held[(k * high + j) * wide + i] ??= []).push(index);
  });
  return {
    near({ x, y, z }) {
      const i = cell(x, minX),
        j = cell(y, minY),
        k = cell(z, minZ);
      if (i < 0 || j < 0 || k < 0 || i >= wide || j >= high || k >= deep) return NONE;
      return held[(k * high + j) * wide + i] ?? NONE;
    },
  };
}
