import * as THREE from 'three';
import type { CaseBody } from '../cabinet.ts';
import { millimetreUVs } from '../scenery/sceneryParts.ts';
import { createFittings, type Fittings } from './fittings.ts';
import {
  ballCorner,
  carryHandle,
  edge,
  flightFinishes,
  foot,
  latch,
  rivet,
  type FlightFinishes,
} from './flightParts.ts';
import { standard } from '../surfaceMaterial.ts';
import { CAVITY_CLEAR_MM, type CaseKit } from './kit.ts';
import { laminateGrain } from './laminate.ts';
import { BACK_MM, EDGE_MM, FOOT_HEIGHT_MM, FRONT_MM, travelShape, type Base, type Upright } from './travelShape.ts';

/** The travel case: black laminate on plywood, held by aluminium edges and steel corners. */

const BOARD_MM = 9;
const BALL_REACH_MM = 7,
  HANDLE_MM = 34;
/** Feet stand this far in from the corners, near enough to be seen under the edges. */
const FOOT_INSET = { x: 30, z: 23 };
/** The upright latches sit in the middle of the sides, but above the cable holder, as far as a low case allows. */
const LATCH = { aboveDesk: 300, belowTop: 84 };

type Finishes = FlightFinishes & { laminate: THREE.Material; side: THREE.Material; strip: THREE.Material };

function finishesOf(kit: CaseKit): Finishes {
  /** Black laminate; `glow` stands for the light the walls throw back at the ends of the case, which face no lamp. */
  const laminate = (name: string, glow: number) =>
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
  return {
    ...flightFinishes(kit),
    laminate: laminate('travel-laminate', 0),
    side: laminate('travel-side', 0.5),
    strip: kit.material('travel-strip', () => standard({ color: 0x08090a, metalness: 0.1, roughness: 0.3 })),
  };
}

type Span = readonly [number, number];
type Build = { object: THREE.Group; fittings: Fittings; finishes: Finishes };

function add(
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
function board(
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

/** The screws that hold a black strip in front of a board. */
function stripScrews(build: Build, halfWidth: number, at: (x: number) => THREE.Vector3, normal: THREE.Vector3) {
  const count = Math.max(2, Math.round(halfWidth / 130) + 1);
  for (let index = 0; index < count; index += 1) {
    rivet(build.fittings, build.finishes, at((halfWidth - 14) * ((index / (count - 1)) * 2 - 1)), normal);
  }
}

const point = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const AHEAD = point(0, 0, 1),
  BEHIND = point(0, 0, -1),
  ABOVE = point(0, 1, 0),
  BELOW = point(0, -1, 0);

/** The frame of the front or the back face of a case part, `x` wide on each side. */
function faceFrame(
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

/** The upright part: open at the front, where its lid would go. */
function upright(build: Build, shape: Upright, standing: boolean) {
  const { halfWidth: hx, rowsWidth, top, bottom, rowsTop, panelsBottom } = shape,
    { object, fittings, finishes } = build;
  const inside = rowsWidth / 2 + CAVITY_CLEAR_MM,
    depth: Span = [BACK_MM, FRONT_MM];
  const { side: end, laminate } = finishes;
  // A box lists its faces right, left, top, bottom, front, back.
  const ends = [end, end, laminate, laminate, laminate, laminate];
  for (const side of [-1, 1] as const)
    board(build, side < 0 ? [-hx, -inside] : [inside, hx], [bottom, top], depth, 'travel-side', ends);
  board(build, [-inside, inside], [rowsTop, top], depth, 'travel-top');
  board(build, [-inside, inside], [bottom, panelsBottom], depth, 'travel-bottom');
  board(build, [-inside, inside], [panelsBottom, rowsTop], [BACK_MM, BACK_MM + BOARD_MM], 'travel-back');

  // A thin black strip above the top row and below the lowest one.
  for (const [from, to] of [
    [rowsTop + 1.5, top - 11],
    [bottom + 11, panelsBottom - 1.5],
  ] as const) {
    board(build, [-inside, inside], [from, to], [FRONT_MM, FRONT_MM + 0.4], 'travel-strip', finishes.strip);
    stripScrews(build, inside, x => point(x, (from + to) / 2, FRONT_MM + 0.4), AHEAD);
  }

  faceFrame(build, hx, [bottom, top], FRONT_MM, AHEAD);
  faceFrame(build, hx, [bottom, top], BACK_MM, BEHIND);
  for (const side of [-1, 1] as const) {
    const along = (y: number, z: number, to: number) => [point(side * hx, y, z), point(side * hx, y, to)];
    edge(object, fittings, finishes, {
      normal: ABOVE,
      path: side > 0 ? along(top, FRONT_MM, BACK_MM) : along(top, BACK_MM, FRONT_MM),
    });
    edge(object, fittings, finishes, {
      normal: BELOW,
      path: side > 0 ? along(bottom, BACK_MM, FRONT_MM) : along(bottom, FRONT_MM, BACK_MM),
    });
    for (const y of [bottom, top])
      for (const z of depth)
        ballCorner(
          fittings,
          finishes,
          point(side * hx, y, z),
          point(side, y === top ? 1 : -1, z === FRONT_MM ? 1 : -1),
        );
    latch(
      fittings,
      finishes,
      point(side * hx, Math.max((bottom + top) / 2, Math.min(top - LATCH.belowTop, LATCH.aboveDesk)), FRONT_MM - 66),
      side,
    );
    if (standing)
      for (const z of [BACK_MM + FOOT_INSET.z, FRONT_MM - FOOT_INSET.z])
        foot(fittings, finishes, point(side * (hx - FOOT_INSET.x), bottom, z), FOOT_HEIGHT_MM);
  }
  carryHandle(fittings, finishes, point(0, top + EDGE_MM, (BACK_MM + FRONT_MM) / 2));
}

/** The base: two stepped sides that follow the angle, and the boards between them. */
function base(
  build: Build,
  { halfWidth: hx, deck, front, flatY, panelsFront, profile }: Base,
  rowsWidth: number,
  angledTop: number,
) {
  const { object, fittings, finishes } = build,
    inside = rowsWidth / 2 + CAVITY_CLEAR_MM,
    bottom = FOOT_HEIGHT_MM,
    lip = Math.max(...profile.filter(({ z }) => z === front).map(({ y }) => y));
  for (const side of [-1, 1] as const) {
    // Drawn as seen from the right, where z runs to the left, and turned to lie across the case.
    const wall = new THREE.ExtrudeGeometry(new THREE.Shape(profile.map(({ y, z }) => new THREE.Vector2(-z, y))), {
      depth: hx - inside,
      bevelEnabled: false,
    })
      .rotateY(Math.PI / 2)
      .translate(side < 0 ? -hx : inside, 0, 0);
    add(build, millimetreUVs(wall), [finishes.side, finishes.laminate], 'travel-base-side');
  }
  board(build, [-inside, inside], [bottom, lip], [front - BOARD_MM, front], 'travel-base-front');
  board(
    build,
    [-inside, inside],
    [flatY - 20, flatY + 1.5],
    [panelsFront, front - BOARD_MM],
    'travel-strip',
    finishes.strip,
  );
  stripScrews(build, inside, x => point(x, flatY + 1.5, (panelsFront + front - BOARD_MM) / 2), ABOVE);
  board(
    build,
    [-inside, inside],
    [bottom, bottom + BOARD_MM],
    [BACK_MM + BOARD_MM, front - BOARD_MM],
    'travel-base-bottom',
  );
  board(build, [-inside, inside], [bottom, deck], [BACK_MM, BACK_MM + BOARD_MM], 'travel-base-back');
  // Short of the angled row, whose room reaches back under it.
  board(build, [-inside, inside], [deck - BOARD_MM, deck], [BACK_MM + BOARD_MM, angledTop - 8], 'travel-base-deck');

  // The sides frame their own front and back; across them run only the lower and upper edges.
  for (const [y, z, normal, towards] of [
    [bottom, front, AHEAD, 1],
    [lip, front, AHEAD, -1],
    [bottom, BACK_MM, BEHIND, -1],
    [deck, BACK_MM, BEHIND, 1],
  ] as const) {
    edge(object, fittings, finishes, { normal, path: [point(-hx * towards, y, z), point(hx * towards, y, z)] });
  }
  for (const side of [-1, 1] as const) {
    const path = profile.map(({ y, z }) => point(side * hx, y, z));
    // Anticlockwise in y/z is anticlockwise seen from the right, and the other way round from the left.
    edge(object, fittings, finishes, {
      normal: point(side, 0, 0),
      closed: true,
      path: side > 0 ? path : path.reverse(),
    });
    for (const [y, z] of [
      [bottom, front],
      [bottom, BACK_MM],
      [lip, front],
      [deck, BACK_MM],
    ] as const) {
      ballCorner(fittings, finishes, point(side * hx, y, z), point(side, y === bottom ? -1 : 1, z === front ? 1 : -1));
    }
    latch(fittings, finishes, point(side * hx, (bottom + lip) / 2, BACK_MM + 92), side);
    for (const z of [BACK_MM + FOOT_INSET.z, front - FOOT_INSET.z])
      foot(fittings, finishes, point(side * (hx - FOOT_INSET.x), bottom, z), FOOT_HEIGHT_MM);
  }
}

export const travelBody: CaseBody = {
  depth: bank => bank.wallDepthMm,
  build({ case: of, object, kit }) {
    const shape = travelShape(of),
      shell = new THREE.Group(),
      build = { object: shell, fittings: createFittings(kit), finishes: finishesOf(kit) };
    shell.position.x = shape.x;
    object.add(shell);
    upright(build, shape.upright, !shape.base);
    if (shape.base)
      base(build, shape.base, shape.upright.rowsWidth, of.banks.find(({ tiltDeg }) => tiltDeg === 45)!.zMm);
    for (const parts of build.fittings.meshes()) shell.add(parts);
    return shape.outlines;
  },
  bounds(of) {
    const { outlines } = travelShape(of),
      bounds = new THREE.Box3();
    for (const { points, minX, maxX } of outlines)
      for (const { y, z } of points) bounds.expandByPoint(point(minX, y, z)).expandByPoint(point(maxX, y, z));
    // The ball corners stand a little proud all round, and the handle stands on top.
    bounds.expandByScalar(BALL_REACH_MM).max.y += HANDLE_MM - BALL_REACH_MM;
    bounds.min.y += BALL_REACH_MM;
    return bounds;
  },
};
