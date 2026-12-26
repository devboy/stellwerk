import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { GearBody } from '../../generated/contracts.ts';
import type { GearSide } from '../../hardware/gearFace.ts';
import { PANEL_SURFACE_Z } from '../hardwareParts.ts';

/** How far the feet stand in from the edges, and how wide they are. */
const FOOT_INSET_MM = 22,
  FOOT_MM = 14;

/** What a device stands in the world by: x right, y up from the desk, z to the front, about the middle of its outline. */
export type GearStand = {
  /** From the desk to the top edge of the back. */
  topY: number;
  backZ: number;
  /** How far the top slopes down to the front, in radians. */
  slope: number;
};

/** What the size is deeper than the body sticks out behind it. */
export function standOf(
  { depthMm, heightMm, frontHeightMm = heightMm, feetMm = 0 }: GearBody,
  sizeDepthMm: number,
): GearStand {
  return {
    topY: feetMm + heightMm,
    backZ: sizeDepthMm / 2 - depthMm,
    slope: Math.atan2(heightMm - frontHeightMm, depthMm),
  };
}

/** The case without its feet, every edge rounded. */
export function bodyGeometry(body: GearBody, { topY, backZ, slope }: GearStand): THREE.BufferGeometry {
  const { widthMm, depthMm, heightMm, edgeMm: edge = 0 } = body;
  // Seen from its right side, the front to the left: extruded, that runs along the width.
  const bottom = topY - heightMm,
    front = -(backZ + depthMm),
    back = -backZ,
    /** How high the outline is this far from the back, so that the rounding ends exactly in the slope of the top. */
    topAt = (from: number) => topY - Math.tan(slope) * from - edge / Math.cos(slope);
  const outline = new THREE.Shape([
    new THREE.Vector2(front + edge, bottom + edge),
    new THREE.Vector2(back - edge, bottom + edge),
    new THREE.Vector2(back - edge, topAt(edge)),
    new THREE.Vector2(front + edge, topAt(depthMm - edge)),
  ]);
  const extruded = new THREE.ExtrudeGeometry(outline, {
    depth: widthMm - edge * 2,
    bevelEnabled: edge > 0,
    bevelSize: edge,
    bevelThickness: edge,
    bevelSegments: 4,
  });
  extruded.applyMatrix4(
    new THREE.Matrix4()
      .makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0))
      .setPosition(edge - widthMm / 2, 0, 0),
  );
  const rounded = toCreasedNormals(extruded, THREE.MathUtils.degToRad(40));
  extruded.dispose();
  return rounded;
}

/** Where the four feet stand; they reach a little into the case. */
export function feetGeometry({ widthMm, depthMm, feetMm = 0 }: GearBody, { backZ }: GearStand) {
  const at = [-1, 1].flatMap(side =>
    [backZ + FOOT_INSET_MM, backZ + depthMm - FOOT_INSET_MM].map(z =>
      new THREE.Matrix4().makeTranslation(side * (widthMm / 2 - FOOT_INSET_MM), feetMm / 2, z),
    ),
  );
  return { geometry: new THREE.CylinderGeometry(FOOT_MM / 2, FOOT_MM / 2 - 1, feetMm + 0.5, 24), at };
}

/** Puts a side, built like the panel of a module, onto the case: its surface lies in the case's. */
export function putSide(object: THREE.Object3D, side: Exclude<GearSide, 'raised'>, body: GearBody, stand: GearStand) {
  const { topY, backZ, slope } = stand,
    half = body.widthMm / 2;
  if (side === 'top') {
    object.position.set(-half, topY, backZ);
    object.rotation.set(slope - Math.PI / 2, 0, 0);
  } else if (side === 'front') {
    object.position.set(-half, topY - body.heightMm + (body.frontHeightMm ?? body.heightMm), backZ + body.depthMm);
    object.rotation.set(0, 0, 0);
  } else {
    object.position.set(half, topY, backZ);
    object.rotation.set(0, Math.PI, 0);
  }
  object.translateZ(-PANEL_SURFACE_Z);
}
