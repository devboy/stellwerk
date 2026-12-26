import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ProfilePoint } from '../cabinetProfile.ts';
import { millimetreUVs } from '../scenery/sceneryParts.ts';

/** The thick end pieces of the Case From Lake. */

export const CHEEK_MM = 14;
/** How round their edges are. */
export const BEVEL_MM = 1.8;

/** A cheek of this outline around `x`, its edges rounded inwards so that it stays as large. */
export function cheekGeometry(outline: readonly ProfilePoint[], x: number): THREE.BufferGeometry {
  // Points closer together than the rounding is wide would fold it over itself.
  const points = outline.filter((point, index) => {
    const next = outline[(index + 1) % outline.length]!;
    return Math.hypot(point.y - next.y, point.z - next.z) > BEVEL_MM;
  });
  // Drawn as seen from the right, where z runs to the left, and turned to lie across the case.
  const solid = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(({ y, z }) => new THREE.Vector2(-z, y))), {
    depth: CHEEK_MM - BEVEL_MM * 2,
    bevelThickness: BEVEL_MM,
    bevelSize: BEVEL_MM,
    bevelOffset: -BEVEL_MM,
    bevelSegments: 3,
  })
    .rotateY(Math.PI / 2)
    .translate(x - CHEEK_MM / 2 + BEVEL_MM, 0, 0);
  const creased = toCreasedNormals(solid, THREE.MathUtils.degToRad(35));
  solid.dispose();
  return millimetreUVs(creased);
}
