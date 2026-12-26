import * as THREE from 'three';
import { mesh } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';

export type PrintSize = { width: number; height: number };

const RAIL = { width: 18, depth: 34 };

export type FrameFinishes = ReturnType<typeof createFrameFinishes>;

/** Thin black metal around a narrow off-white mount. */
export const createFrameFinishes = () => ({
  mount: standard({ color: 0x8f8b83, roughness: 0.95 }),
  metal: standard({ color: 0x101112, metalness: 0.6, roughness: 0.42 }),
});

/** Toned down, so that white paper on a dark wall does not draw the eye off the rack. */
export const printPaper = (map: THREE.Texture) => standard({ map, color: 0x9d988f, roughness: 0.85 });

/** A framed print: the wall is at z = 0, the middle of the print at the origin, and it faces +Z. */
export function framed(
  paper: THREE.Material,
  size: PrintSize,
  { mount, metal }: FrameFinishes,
  border = 28,
): THREE.Group {
  const object = new THREE.Group();
  const width = size.width + border * 2,
    height = size.height + border * 2;
  const sheet = (w: number, h: number, material: THREE.Material, z: number) =>
    object.add(mesh(new THREE.PlaneGeometry(w, h), material, { position: [0, 0, z], castShadow: false }));
  sheet(width, height, mount, 8);
  sheet(size.width, size.height, paper, 9);
  const rail = (w: number, h: number, x: number, y: number) =>
    object.add(mesh(new THREE.BoxGeometry(w, h, RAIL.depth), metal, { position: [x, y, RAIL.depth / 2] }));
  for (const side of [-1, 1]) {
    rail(width + RAIL.width * 2, RAIL.width, 0, (side * (height + RAIL.width)) / 2);
    rail(RAIL.width, height, (side * (width + RAIL.width)) / 2, 0);
  }
  return object;
}
