import * as THREE from 'three';
import { millimetreUVs } from '../scenery/sceneryParts.ts';
import { standard } from '../surfaceMaterial.ts';
import type { Fittings } from './fittings.ts';
import { edge, type FlightFinishes } from './flightParts.ts';
import type { CaseKit } from './kit.ts';
import { laminateGrain } from './laminate.ts';

/** What cases of black boards held by edge angle are built of. */

/** Black laminate; `glow` stands for the light the walls throw back at the ends of the case, which face no lamp. */
export const caseLaminate = (kit: CaseKit, name: string, glow: number) =>
  kit.material(name, () =>
    standard({
      color: 0x151617,
      emissive: 0x151617,
      emissiveIntensity: glow,
      metalness: 0,
      roughness: 0.47,
      normalMap: laminateGrain(),
      normalScale: new THREE.Vector2(0.55, 0.55),
    }),
  );

const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export type Span = readonly [number, number];
export type Build<
  Finishes extends FlightFinishes & { laminate: THREE.Material } = FlightFinishes & { laminate: THREE.Material },
> = {
  object: THREE.Group;
  fittings: Fittings;
  finishes: Finishes;
};

export function add(
  { object }: Build,
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  name: string,
) {
  const part = new THREE.Mesh(geometry, material);
  part.name = name;
  part.userData = { kind: 'cabinet-structure' };
  object.add(part);
  return part;
}

/** A board between two bounds on every axis. */
export function board(
  build: Build,
  x: Span,
  y: Span,
  z: Span,
  name: string,
  material: THREE.Material | THREE.Material[] = build.finishes.laminate,
) {
  const geometry = new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]).translate(
    (x[0] + x[1]) / 2,
    (y[0] + y[1]) / 2,
    (z[0] + z[1]) / 2,
  );
  return add(build, millimetreUVs(geometry), material, name);
}

/** The frame of the front or the back face of a case part, `x` wide on each side. */
export function faceFrame(
  { object, fittings, finishes }: Build,
  x: number,
  [bottom, top]: Span,
  z: number,
  normal: THREE.Vector3,
) {
  const side = normal.z;
  edge(object, fittings, finishes, {
    normal,
    closed: true,
    path: [point(-x * side, bottom, z), point(x * side, bottom, z), point(x * side, top, z), point(-x * side, top, z)],
  });
}
