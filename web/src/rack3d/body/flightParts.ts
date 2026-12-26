import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Fittings } from './fittings.ts';
import { standard } from '../surfaceMaterial.ts';
import type { CaseKit } from './kit.ts';
import { EDGE_MM } from './travelShape.ts';

/**
 * The fittings of a flight case: aluminium edge angles, rivets, ball corners, latches, a handle and feet. Angles are
 * drawn to their lengths; every other part has one shape for every size and is drawn as often as it is used.
 */

/** Width of each leg of the edge angle on its face, and the rounding over the corner. */
const LEG = 10,
  ROUND = 2.4;
const RIVET = { spacing: 88, margin: 34, radius: 2.3 };
const BALL = { radius: 9, inset: 2 };
const PLATE = { size: 24, thickness: 1.6 };

export type FlightFinishes = Record<'aluminium' | 'chrome' | 'well' | 'rubber' | 'grip', THREE.Material>;

export function flightFinishes(kit: CaseKit): FlightFinishes {
  const finish = (name: string, parameters: THREE.MeshStandardMaterialParameters) =>
    kit.material(`flight-${name}`, () => standard(parameters));
  return {
    aluminium: finish('aluminium', { color: 0xd4d7d9, metalness: 0.82, roughness: 0.4 }),
    chrome: finish('chrome', { color: 0xdcdcd8, metalness: 1, roughness: 0.23 }),
    well: finish('well', { color: 0x6c6f72, metalness: 0.9, roughness: 0.46 }),
    rubber: finish('rubber', { color: 0x0e0f10, metalness: 0, roughness: 0.78 }),
    grip: finish('grip', { color: 0x111213, metalness: 0, roughness: 0.55 }),
  };
}

/** The angle's cross-section: how far into the face (a) and out of it (b) each point lies, and its normal there. */
const SECTION: readonly (readonly [number, number, number, number])[] = [
  [LEG, 0, 1, 0],
  [LEG, EDGE_MM, 1, 0],
  [LEG, EDGE_MM, 0, 1],
  ...[0, 1, 2, 3].map(step => {
    const turn = (Math.PI / 2) * (1 + step / 3);
    return [
      ROUND - EDGE_MM + Math.cos(turn) * ROUND,
      EDGE_MM - ROUND + Math.sin(turn) * ROUND,
      Math.cos(turn),
      Math.sin(turn),
    ] as const;
  }),
  [-EDGE_MM, -LEG, -1, 0],
  [-EDGE_MM, -LEG, 0, -1],
  [0, -LEG, 0, -1],
];

/**
 * A run of edge angle. It goes along the edges of one face, anticlockwise as that face sees it, so that "into the face"
 * is to its left; a closed run is mitred all round.
 */
export type EdgeRun = { path: readonly THREE.Vector3[]; normal: THREE.Vector3; closed?: boolean };

const segmentsOf = ({ path, normal, closed }: EdgeRun) =>
  path.slice(0, closed ? path.length : -1).map((from, index) => {
    const to = path[(index + 1) % path.length]!,
      along = to.clone().sub(from),
      length = along.length();
    along.divideScalar(length);
    return { from, to, along, length, inward: normal.clone().cross(along) };
  });

function edgeGeometry(run: EdgeRun): THREE.BufferGeometry {
  const segments = segmentsOf(run),
    positions: number[] = [],
    normals: number[] = [],
    indices: number[] = [];
  segments.forEach((segment, at) => {
    const ends = [
      { point: segment.from, other: segments[at - 1] ?? (run.closed ? segments.at(-1) : undefined) },
      { point: segment.to, other: segments[at + 1] ?? (run.closed ? segments[0] : undefined) },
    ];
    const first = positions.length / 3;
    for (const { point, other } of ends) {
      // Where two runs meet, each goes on to the line that halves the angle between them.
      const mitre = other
        ? segment.inward
            .clone()
            .add(other.inward)
            .divideScalar(1 + segment.inward.dot(other.inward))
        : segment.inward;
      for (const [a, b, na, nb] of SECTION) {
        positions.push(...point.clone().addScaledVector(mitre, a).addScaledVector(run.normal, b).toArray());
        normals.push(...segment.inward.clone().multiplyScalar(na).addScaledVector(run.normal, nb).toArray());
      }
    }
    for (let j = 0; j + 1 < SECTION.length; j += 1) {
      const s = first + j,
        e = first + SECTION.length + j;
      indices.push(s, s + 1, e + 1, s, e + 1, e);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

const UP = new THREE.Vector3(0, 1, 0),
  UNTURNED = new THREE.Quaternion();
/** Turned about its normal for the other side, never mirrored, which would turn its faces inside out. */
const ABOUT_FACE = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI);

/** A domed rivet head seated on a surface that faces this way. */
export function rivet(fittings: Fittings, finishes: FlightFinishes, at: THREE.Vector3, normal: THREE.Vector3) {
  fittings.put(
    'rivet',
    () => new THREE.SphereGeometry(RIVET.radius, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1),
    finishes.chrome,
    at,
    new THREE.Quaternion().setFromUnitVectors(UP, normal),
    false,
  );
}

/** A run of edge angle with its rivets on both legs. */
export function edge(parent: THREE.Object3D, fittings: Fittings, finishes: FlightFinishes, run: EdgeRun) {
  parent.add(new THREE.Mesh(edgeGeometry(run), finishes.aluminium));
  for (const { from, along, length, inward } of segmentsOf(run)) {
    const count = Math.max(
      length > RIVET.margin * 2 ? 1 : 0,
      Math.floor((length - RIVET.margin * 2) / RIVET.spacing) + 1,
    );
    for (let index = 0; index < count; index += 1) {
      const at = from
        .clone()
        .addScaledVector(
          along,
          count > 1 ? RIVET.margin + ((length - RIVET.margin * 2) * index) / (count - 1) : length / 2,
        );
      rivet(
        fittings,
        finishes,
        at
          .clone()
          .addScaledVector(inward, LEG * 0.56)
          .addScaledVector(run.normal, EDGE_MM),
        run.normal,
      );
      rivet(
        fittings,
        finishes,
        at
          .clone()
          .addScaledVector(run.normal, -LEG * 0.56)
          .addScaledVector(inward, -EDGE_MM),
        inward.clone().negate(),
      );
    }
  }
}

const AXES = ['x', 'y', 'z'] as const;

/** A steel ball corner where three faces meet: the ball and a riveted plate on each face. `out` has a sign per axis. */
export function ballCorner(fittings: Fittings, finishes: FlightFinishes, at: THREE.Vector3, out: THREE.Vector3) {
  fittings.put(
    'ball',
    () => new THREE.SphereGeometry(BALL.radius, 22, 16),
    finishes.chrome,
    at.clone().addScaledVector(out, -BALL.inset),
  );
  for (const axis of AXES) {
    const normal = new THREE.Vector3();
    normal[axis] = out[axis];
    const position = at.clone().addScaledVector(out, -PLATE.size / 2);
    position[axis] = at[axis] + out[axis] * (EDGE_MM + PLATE.thickness / 2);
    fittings.put(
      `plate-${axis}`,
      () =>
        new RoundedBoxGeometry(
          axis === 'x' ? PLATE.thickness : PLATE.size,
          axis === 'y' ? PLATE.thickness : PLATE.size,
          axis === 'z' ? PLATE.thickness : PLATE.size,
          2,
          0.7,
        ),
      finishes.chrome,
      position,
    );
    const head = at.clone().addScaledVector(out, -PLATE.size * 0.7);
    head[axis] = at[axis] + out[axis] * (EDGE_MM + PLATE.thickness);
    rivet(fittings, finishes, head, normal);
  }
}

function roundedRect(path: THREE.Shape | THREE.Path, width: number, height: number, radius: number) {
  const x = -width / 2,
    y = -height / 2;
  path.moveTo(x + radius, y);
  path.lineTo(-x - radius, y);
  path.absarc(-x - radius, y + radius, radius, -Math.PI / 2, 0, false);
  path.lineTo(-x, -y - radius);
  path.absarc(-x - radius, -y - radius, radius, 0, Math.PI / 2, false);
  path.lineTo(x + radius, -y);
  path.absarc(x + radius, -y - radius, radius, Math.PI / 2, Math.PI, false);
  path.lineTo(x, y + radius);
  path.absarc(x + radius, y + radius, radius, Math.PI, Math.PI * 1.5, false);
}

/** Extrudes a shape drawn in z (to the right) and y out of a face that looks along +x. */
const outOfSide = (shape: THREE.Shape, depth: number, bevel: number) =>
  new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 16,
  }).rotateY(Math.PI / 2);

function latchFrame() {
  const outline = new THREE.Shape(),
    well = new THREE.Path();
  roundedRect(outline, 86, 76, 9);
  roundedRect(well, 70, 60, 5);
  outline.holes.push(well);
  return outOfSide(outline, 1.6, 0.7);
}

/** The turn handle: two round wings from a narrow waist. */
function latchWing() {
  const wing = new THREE.Shape();
  wing.moveTo(-5, 7);
  wing.bezierCurveTo(-13, 9, -16, 20, -25, 18);
  wing.bezierCurveTo(-33, 16, -33, -16, -25, -18);
  wing.bezierCurveTo(-16, -20, -13, -9, -5, -7);
  wing.lineTo(5, -7);
  wing.bezierCurveTo(13, -9, 16, -20, 25, -18);
  wing.bezierCurveTo(33, -16, 33, 16, 25, 18);
  wing.bezierCurveTo(16, 20, 13, 9, 5, 7);
  wing.closePath();
  return outOfSide(wing, 3.4, 1.4);
}

/** A recessed butterfly latch on a side face, with its catch towards the front, where the lid goes on. */
export function latch(fittings: Fittings, finishes: FlightFinishes, at: THREE.Vector3, side: 1 | -1) {
  const turn = side > 0 ? UNTURNED : ABOUT_FACE;
  const place = (name: string, create: () => THREE.BufferGeometry, material: THREE.Material, out: number, z = 0) =>
    fittings.put(name, create, material, new THREE.Vector3(at.x + side * out, at.y, at.z + z), turn);
  place('latch-frame', latchFrame, finishes.chrome, EDGE_MM * 0.2);
  place('latch-well', () => new THREE.BoxGeometry(0.8, 62, 72), finishes.well, 0.5);
  place('latch-wing', latchWing, finishes.chrome, 2.2);
  place('latch-hub', () => new THREE.CylinderGeometry(6, 7.5, 5, 24).rotateZ(Math.PI / 2), finishes.well, 6.6);
  place('latch-pin', () => new THREE.CylinderGeometry(3, 3, 7, 16).rotateZ(Math.PI / 2), finishes.chrome, 7);
  place('latch-catch', () => new THREE.BoxGeometry(2.4, 18, 15), finishes.chrome, 1.4, 49);
  for (const y of [-33, 33])
    for (const z of [-37, 37])
      rivet(
        fittings,
        finishes,
        new THREE.Vector3(at.x + side * 2.6, at.y + y, at.z + z),
        new THREE.Vector3(side, 0, 0),
      );
}

/** A spring-loaded carry handle, lying on its plates on a face that looks up. */
export function carryHandle(fittings: Fittings, finishes: FlightFinishes, at: THREE.Vector3) {
  const put = (name: string, create: () => THREE.BufferGeometry, material: THREE.Material, x: number, y = 0, z = 0) =>
    fittings.put(name, create, material, new THREE.Vector3(at.x + x, at.y + y, at.z + z));
  put(
    'handle-grip',
    () =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(
          (
            [
              [-70, 6],
              [-60, 19],
              [-42, 25],
              [0, 26],
              [42, 25],
              [60, 19],
              [70, 6],
            ] as const
          ).map(([x, y]) => new THREE.Vector3(x, y, 0)),
        ),
        40,
        7.5,
        14,
      ).scale(1, 1, 1.5),
    finishes.grip,
    0,
  );
  for (const side of [-1, 1]) {
    put('handle-plate', () => new RoundedBoxGeometry(36, 2.6, 46, 2, 1.2), finishes.chrome, side * 72, 1.3);
    put(
      'handle-knuckle',
      () => new THREE.CylinderGeometry(6.5, 6.5, 30, 20).rotateX(Math.PI / 2),
      finishes.chrome,
      side * 70,
      6.5,
    );
    for (const z of [-17, 17]) rivet(fittings, finishes, new THREE.Vector3(at.x + side * 84, at.y + 2.6, at.z + z), UP);
  }
}

/** A round rubber foot under a face at `at`. */
export function foot(fittings: Fittings, finishes: FlightFinishes, at: THREE.Vector3, height: number) {
  fittings.put(
    'foot',
    () =>
      new THREE.LatheGeometry(
        (
          [
            [0.1, -height],
            [14, -height],
            [16.5, -height + 2.5],
            [17, -2],
            [19, -1.5],
            [19, 0],
            [0.1, 0],
          ] as const
        ).map(([x, y]) => new THREE.Vector2(x, y)),
        28,
      ),
    finishes.rubber,
    at,
  );
}
