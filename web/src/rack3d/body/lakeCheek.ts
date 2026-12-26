import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ProfilePoint } from '../cabinetProfile.ts';
import { millimetreUVs } from '../scenery/sceneryParts.ts';

/** Thick end pieces with rounded edges. */

export const CHEEK_MM = 14;
/** How round their edges are. */
export const BEVEL_MM = 1.8;

/** Puts the rounded edges in a second group, for a finish of their own. */
function edgesApart(geometry: THREE.BufferGeometry) {
  const normal = geometry.getAttribute('normal'),
    faces: number[] = [],
    edges: number[] = [];
  for (let at = 0; at < normal.count; at += 3) {
    const across = Math.abs(normal.getX(at) + normal.getX(at + 1) + normal.getX(at + 2)) / 3;
    (across > 0.15 && across < 0.98 ? edges : faces).push(at, at + 1, at + 2);
  }
  geometry.setIndex([...faces, ...edges]);
  geometry.clearGroups();
  geometry.addGroup(0, faces.length, 0);
  geometry.addGroup(faces.length, edges.length, 1);
  return geometry;
}

/**
 * A cheek of this outline around `x`, its edges rounded inwards so that it stays as large. It takes two finishes: its
 * faces and its rounded edges.
 */
export function cheekGeometry(outline: readonly ProfilePoint[], x: number, thickness = CHEEK_MM): THREE.BufferGeometry {
  // Points closer together than the rounding is wide would fold it over itself.
  const points = outline.filter((point, index) => {
    const next = outline[(index + 1) % outline.length]!;
    return Math.hypot(point.y - next.y, point.z - next.z) > BEVEL_MM;
  });
  // Drawn as seen from the right, where z runs to the left, and turned to lie across the case.
  const solid = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(({ y, z }) => new THREE.Vector2(-z, y))), {
    depth: thickness - BEVEL_MM * 2,
    bevelThickness: BEVEL_MM,
    bevelSize: BEVEL_MM,
    bevelOffset: -BEVEL_MM,
    bevelSegments: 3,
  })
    .rotateY(Math.PI / 2)
    .translate(x - thickness / 2 + BEVEL_MM, 0, 0);
  const creased = toCreasedNormals(solid, THREE.MathUtils.degToRad(35));
  solid.dispose();
  return edgesApart(millimetreUVs(creased));
}

/** A board that follows this line in Y/Z from the top down, `thickness` to its front, and `width` across the case. */
export function boardGeometry(path: readonly ProfilePoint[], thickness: number, width: number): THREE.BufferGeometry {
  const inner = path.map(({ y, z }) => ({ y: y + thickness * Math.SQRT1_2, z: z + thickness * Math.SQRT1_2 }));
  const shape = new THREE.Shape([...path, ...inner.reverse()].map(({ y, z }) => new THREE.Vector2(-z, y)));
  return millimetreUVs(
    new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false })
      .rotateY(Math.PI / 2)
      .translate(-width / 2, 0, 0),
  );
}
