import * as THREE from 'three';
import { mesh } from './sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';
import { BORDER, frameSize, RAIL, type PrintSize } from './frameSizes.ts';

export type FrameFinishes = ReturnType<typeof createFrameFinishes>;

/** Thin black metal around a narrow off-white mount. */
export const createFrameFinishes = () => ({
  mount: standard({ color: 0x8f8b83, roughness: 0.95 }),
  metal: standard({ color: 0x101112, metalness: 0.6, roughness: 0.42 }),
  bulb: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.35, 0.95) }),
});

/**
 * Toned down, so that white paper on a dark wall does not draw the eye off the rack. Under a picture light it is bright
 * by itself: that is read from across the room, costs no lamp, and darkens with the room like everything else.
 */
export const printPaper = (map: THREE.Texture, lit = false) =>
  standard({
    map,
    color: 0x9d988f,
    roughness: 0.85,
    ...(lit && { emissiveMap: map, emissive: 0xffe4c4, emissiveIntensity: 0.5 }),
  });

/**
 * A box fixed to a wall, without its rear face: walls are not seen from behind, and neither may what hangs on them, or it
 * would float before the room once the camera is past the wall.
 */
function onWall(width: number, height: number, depth: number): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  geometry.setIndex([...geometry.getIndex()!.array].slice(0, 30));
  geometry.clearGroups();
  return geometry;
}

/** A slim bar on an arm above the frame, its glowing strip facing down at the print. */
function pictureLight(height: number, { metal, bulb }: FrameFinishes): THREE.Object3D[] {
  const top = height / 2;
  return [
    mesh(onWall(14, 10, 90), metal, { position: [0, top + 55, 45], castShadow: false }),
    mesh(onWall(240, 20, 30), metal, { position: [0, top + 52, 100], castShadow: false }),
    mesh(new THREE.PlaneGeometry(220, 20).rotateX(Math.PI / 2), bulb, {
      position: [0, top + 41, 100],
      castShadow: false,
      receiveShadow: false,
    }),
  ];
}

/** A framed print: the wall is at z = 0, the middle of the print at the origin, and it faces +Z. */
export function framed(paper: THREE.Material, size: PrintSize, finishes: FrameFinishes, lit = false): THREE.Group {
  const { mount, metal } = finishes;
  const object = new THREE.Group();
  const width = size.width + BORDER * 2,
    height = size.height + BORDER * 2,
    outer = frameSize(size);
  const sheet = (w: number, h: number, material: THREE.Material, z: number) =>
    object.add(mesh(new THREE.PlaneGeometry(w, h), material, { position: [0, 0, z], castShadow: false }));
  sheet(width, height, mount, 8);
  sheet(size.width, size.height, paper, 9);
  const rail = (w: number, h: number, x: number, y: number) =>
    object.add(mesh(onWall(w, h, RAIL.depth), metal, { position: [x, y, RAIL.depth / 2] }));
  for (const side of [-1, 1]) {
    rail(outer.width, RAIL.width, 0, (side * (height + RAIL.width)) / 2);
    rail(RAIL.width, height, (side * (width + RAIL.width)) / 2, 0);
  }
  if (lit) object.add(...pictureLight(outer.height, finishes));
  return object;
}
