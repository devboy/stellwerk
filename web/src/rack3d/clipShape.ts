/**
 * A small crocodile clip with its insulating sleeve, standing along +Y like every plug. The origin is what a plug calls
 * its seat; the jaws close on the pin a little above and below it, and the sleeve, in the lead's colour, goes on up to
 * where the lead comes out.
 */
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/** From the seat to where the lead leaves the sleeve. */
export const CLIP_LENGTH_MM = 17;

/** One jaw seen from the side, on the +X side of the pin, with its teeth towards it; from the tip up into the sleeve. */
const JAW: readonly (readonly [x: number, y: number])[] = [
  [0.7, -0.6],
  [1.55, -0.6],
  [2.45, 2],
  [2.6, 7.2],
  [0.8, 7.2],
  [0.45, 4.8],
  [1.2, 3.4],
  [0.7, 3],
  [1.2, 2.3],
  [0.7, 1.7],
  [1.2, 1.1],
  [0.7, 0.5],
  [1.15, 0],
];
const JAW_DEPTH = 2.4;

const creased = (geometry: THREE.BufferGeometry) => {
  const result = toCreasedNormals(geometry, THREE.MathUtils.degToRad(38));
  geometry.dispose();
  return result;
};

function jaw(side: 1 | -1) {
  const shape = new THREE.Shape(JAW.map(([x, y]) => new THREE.Vector2(x * side, y)));
  const extruded = new THREE.ExtrudeGeometry(shape, { depth: JAW_DEPTH, bevelEnabled: false });
  return creased(extruded.translate(0, 0, -JAW_DEPTH / 2));
}

export function clipPlug(): { body: THREE.BufferGeometry; metal: THREE.BufferGeometry } {
  const sleeve = new THREE.LatheGeometry(
    [
      [0.01, 5.6],
      [2.7, 5.6],
      [2.95, 7],
      [2.95, 11.6],
      [2.1, 13.6],
      [1.6, 14.4],
      [1.6, 15.2],
      [1.3, 15.4],
      [1.15, CLIP_LENGTH_MM],
    ].map(([radius, height]) => new THREE.Vector2(radius, height)),
    18,
  );
  // The pin of the spring that the jaws turn on, seen from both sides.
  const pivot = new THREE.CylinderGeometry(0.85, 0.85, JAW_DEPTH + 1.2, 14).rotateX(Math.PI / 2).translate(1, 4.6, 0);
  const metal = [jaw(1), jaw(-1), creased(pivot)];
  const merged = mergeGeometries(metal);
  metal.forEach(part => part.dispose());
  // It is flatter than it is wide, as a clip is.
  return { body: creased(sleeve).scale(1, 1, 0.82), metal: merged };
}
