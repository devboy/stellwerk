import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import type { GearBody, Keyboard } from '../../generated/contracts.ts';
import type { CaseSide } from '../../hardware/gearFace.ts';
import { PANEL_SURFACE_Z } from '../hardwareParts.ts';
import { extrusionBlocker } from '../rayBlockers.ts';
import {
  bodyGeometry,
  profileOf,
  putSide,
  shadeGeometry,
  shellBlocks,
  sideCovers,
  sideFrame,
  solidBlocks,
  standOf,
  wholeSide,
  type GearStand,
} from './body.ts';

const sloped: GearBody = {
  widthMm: 380,
  depthMm: 220,
  heightMm: 62,
  frontHeightMm: 23,
  edgeMm: 1.5,
  feetMm: 6,
  color: '#111111',
};
const size = 226;
const standing = (body: GearBody, depthMm = size, keyboard?: Keyboard) =>
  standOf({ body, size: { widthMm: 0, heightMm: 0, depthMm }, top: { finish: '', ports: [], controls: [], keyboard } });
const stand = standing(sloped);

test('the body fills its figures, and what is deeper than it sticks out at the back', () => {
  const { min, max } = new THREE.Box3().setFromBufferAttribute(
    bodyGeometry(sloped, stand).getAttribute('position') as THREE.BufferAttribute,
  );
  const near = (value: number, wanted: number) =>
    assert.ok(Math.abs(value - wanted) < 0.6, `${value} is not ${wanted}`);
  near(min.x, -190);
  near(max.x, 190);
  near(min.y, 6);
  near(max.y, 68);
  near(min.z, -size / 2 + 6);
  near(max.z, size / 2);
});

test('the top lies in the slope of the body, which nowhere comes through it', () => {
  const top = new THREE.Group();
  putSide(top, 'top', sloped, stand);
  top.updateMatrixWorld();
  const intoPanel = top.matrixWorld.clone().invert(),
    position = bodyGeometry(sloped, stand).getAttribute('position');
  let highest = -Infinity;
  for (let index = 0; index < position.count; index += 1)
    highest = Math.max(highest, new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(intoPanel).z);
  assert.ok(Math.abs(highest - PANEL_SURFACE_Z) < 1e-3, String(highest));
});

test('each side faces outwards with its first corner where someone looking at it has the left one', () => {
  const at = (side: CaseSide, x: number, y: number, z: number) => {
    const object = new THREE.Group();
    putSide(object, side, sloped, stand);
    object.updateMatrixWorld();
    return new THREE.Vector3(x, y, z).applyMatrix4(object.matrixWorld);
  };
  assert.ok(at('back', 0, 0, 0).x > 0 && at('back', 380, 0, 0).x < 0);
  assert.ok(at('front', 0, 0, 0).x < 0 && at('top', 0, 0, 0).x < 0);
  assert.ok(at('back', 0, 0, 10).z < at('back', 0, 0, 0).z);
  assert.ok(at('front', 0, 0, 10).z > at('front', 0, 0, 0).z);
  assert.ok(at('front', 0, 0, 0).y > at('front', 0, -23, 0).y);
  // Someone at the left wall has the front on the right.
  assert.ok(at('left', 0, 0, 0).z < at('left', 220, 0, 0).z && at('left', 0, 0, 10).x < at('left', 0, 0, 0).x);
  assert.ok(at('right', 0, 0, 0).z > at('right', 220, 0, 0).z && at('right', 0, 0, 10).x > at('right', 0, 0, 0).x);
  for (const side of ['left', 'right'] as const) {
    const under = [at(side, 0, -62, PANEL_SURFACE_Z), at(side, 220, -62, PANEL_SURFACE_Z)];
    assert.ok(under.every(({ x, y }) => Math.abs(Math.abs(x) - 190) < 1e-6 && Math.abs(y - 6) < 1e-6));
  }
});

const around = { top: 6, right: 6, bottom: 6, left: 6 },
  field = { depthMm: 2, cornerMm: 3 };
const inside: GearBody = {
  ...sloped,
  recesses: [
    { ...field, side: 'front', marginsMm: around },
    { ...field, side: 'left', marginsMm: { ...around, top: 9 } },
  ],
};

/** The points of a geometry as someone looking at this side has them: z is how far one lies out of it. */
function seenFrom(side: CaseSide, geometry: THREE.BufferGeometry, body: GearBody) {
  const into = sideFrame(side, body, standing(body)).invert(),
    position = geometry.getAttribute('position');
  return Array.from({ length: position.count }, (_, index) =>
    new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(into),
  );
}

test('a field is sunk into the sides that have one, as far from each edge as said, along the slope too', () => {
  const body = bodyGeometry(inside, stand);
  for (const [side, top] of [
    ['front', 6],
    ['left', 9],
  ] as const) {
    const outline = wholeSide(side, inside, stand),
      floor = seenFrom(side, body, inside).filter(({ z }) => Math.abs(z + 2) < 1e-6);
    assert.ok(floor.length > 3, side);
    const nearest = outline.map((from, index) => {
      const to = outline[(index + 1) % outline.length]!;
      return Math.min(
        ...floor.map(
          ({ x, y }) => ((to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x)) / to.distanceTo(from),
        ),
      );
    });
    nearest.forEach((margin, edge) =>
      assert.ok(Math.abs(margin - (edge === 2 ? top : 6)) < 1e-4, `${side}: ${margin}`),
    );
  }
  assert.ok(!seenFrom('right', body, inside).some(({ z }) => Math.abs(z + 2) < 1e-6));
});

test('a panel between cheeks runs from edge to edge below them, and leaves nothing above it at the front and the back', () => {
  const cheeks: GearBody = {
    ...sloped,
    recesses: [{ side: 'top', marginsMm: { left: 20, right: 20 }, depthMm: 7 }],
  };
  const deep = depthAt(cheeks, stand);
  const length = Math.hypot(220, 39);
  for (const y of [6, length / 2, length - 6]) {
    for (const x of [21, 190, 359]) assert.ok(Math.abs(deep(x, y) - 7) < 1e-3, `${x} ${y}: ${deep(x, y)}`);
    for (const x of [10, 370]) assert.ok(Math.abs(deep(x, y)) < 1e-3, `${x} ${y}: ${deep(x, y)}`);
  }
  const across = shellBlocks(cheeks, stand).map(block => profileOf(block));
  assert.deepEqual(
    across.map(({ minX, maxX }) => [minX, maxX]),
    [
      [-190, 190],
      [170, 190],
      [-190, -170],
    ],
  );
  const high = across.map(({ points }) => Math.max(...points.map(({ y }) => y)));
  assert.ok(high[0]! < high[1]! - 6 && across.every(({ points }) => Math.min(...points.map(({ y }) => y)) === 0));
});

/** How far below the top one meets a case, straight down at a place on it. */
function depthAt(body: GearBody, at: GearStand) {
  const out = sideFrame('top', body, at),
    down = new THREE.Vector3(0, 0, -1).transformDirection(out),
    mesh = new THREE.Mesh(bodyGeometry(body, at));
  return (x: number, y: number) =>
    new THREE.Raycaster(new THREE.Vector3(x, -y, 50).applyMatrix4(out), down).intersectObject(mesh)[0]!.distance - 50;
}

test('several fields lie on one side, a deep one that runs out over its edges beside shallow ones', () => {
  const synth: GearBody = {
    ...sloped,
    recesses: [
      { side: 'top', marginsMm: { top: 120 }, depthMm: 15 },
      { side: 'top', marginsMm: { bottom: 200 }, depthMm: 6 },
      { side: 'top', marginsMm: { top: 60, right: 300, bottom: 130, left: 20 }, depthMm: 3 },
    ],
  };
  const deep = depthAt(synth, stand);
  for (const [x, y, wanted] of [
    [190, 10, 6],
    [10, 10, 6],
    [190, 60, 0],
    [50, 75, 3],
    [10, 75, 0],
    [190, 110, 0],
    [190, 180, 15],
    [5, 180, 15],
  ] as const)
    assert.ok(Math.abs(deep(x, y) - wanted) < 0.01, `${x} ${y}: ${deep(x, y)}`);
  // The deep one takes the upper piece of the front away, over its whole width, and none of the back but the strip.
  const slope = Math.cos(Math.atan2(39, 220)),
    front = sideCovers('front', synth, stand),
    back = sideCovers('back', synth, stand);
  assert.ok(!front(190, -15 / slope + 1) && front(190, -15 / slope - 1));
  assert.ok(!back(190, -5) && back(190, -7));
});

test('hollows on one side each keep their place', () => {
  const box: GearBody = {
    ...sloped,
    recesses: [
      { ...field, side: 'top', marginsMm: { top: 10, right: 200, bottom: 10, left: 10 } },
      { ...field, side: 'top', depthMm: 4, marginsMm: { top: 10, right: 10, bottom: 10, left: 200 } },
    ],
  };
  const deep = depthAt(box, stand);
  for (const [x, wanted] of [
    [90, 2],
    [190, 0],
    [290, 4],
  ] as const)
    assert.ok(Math.abs(deep(x, 110) - wanted) < 0.01, `${x}: ${deep(x, 110)}`);
});

test('one can point at what stands low in a field, for the case hides only what lies below its floor', () => {
  const level: GearBody = {
    widthMm: 200,
    depthMm: 100,
    heightMm: 30,
    color: '#111111',
    recesses: [{ ...field, side: 'top', marginsMm: { top: 40, right: 10, bottom: 10, left: 10 } }],
  };
  const blockers = solidBlocks(level, standing(level, 100)).map(block => {
    const { points, minX, maxX } = profileOf(block);
    return extrusionBlocker(points, minX, maxX);
  });
  const down = (x: number, z: number) =>
    Math.min(
      ...blockers.map(blocker => blocker(new THREE.Ray(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0)))),
    );
  assert.ok(Math.abs(down(0, 20) - 22) < 1e-9);
  assert.ok([down(0, -20), down(0, 45), down(95, 20), down(-95, 20)].every(far => Math.abs(far - 20) < 1e-9));
});

test('a top may rise to the front, and side walls are measured from there', () => {
  const rising: GearBody = { ...sloped, heightMm: 30, frontHeightMm: 50 },
    high = new THREE.Box3().setFromPoints(seenFrom('left', bodyGeometry(rising, standing(rising)), rising)).max;
  assert.ok(Math.abs(high.y) < 0.6);
  const top = seenFrom('top', bodyGeometry(rising, standing(rising)), rising);
  assert.ok(Math.abs(Math.max(...top.map(({ z }) => z))) < 1e-3);
});

test('the case is closed: every edge of its triangles is shared by two', () => {
  for (const body of [sloped, { ...sloped, edgeMm: 0 }]) {
    const position = bodyGeometry(body, stand).getAttribute('position'),
      edges = new Map<string, number>();
    const at = (index: number) =>
      [position.getX(index), position.getY(index), position.getZ(index)].map(value => Math.round(value * 100)).join();
    for (let index = 0; index < position.count; index += 3)
      for (const [from, to] of [
        [0, 1],
        [1, 2],
        [2, 0],
      ] as const) {
        const [a, b] = [at(index + from), at(index + to)];
        if (a !== b) edges.set([a, b].sort().join('|'), (edges.get([a, b].sort().join('|')) ?? 0) + 1);
      }
    assert.deepEqual(
      [...edges].filter(([, count]) => count !== 2),
      [],
    );
  }
});

test('the shade of a field lies between its floor and its rim and fades away from the wall', () => {
  const shaded = shadeGeometry(inside, stand)!,
    color = shaded.getAttribute('color'),
    depths = seenFrom('front', shaded, inside).filter(({ z }) => Math.abs(z) < 3);
  assert.ok(depths.length && depths.every(({ z }) => z > -2 && z < -1.5));
  const dark = Array.from({ length: color.count }, (_, index) => color.getW(index));
  assert.ok(Math.min(...dark) === 0 && Math.max(...dark) > 0.4);
});

test('keys that hang over the front stand within the size of the device, and the case behind them', () => {
  const keyboard: Keyboard = { first: 'C', keys: 25, x: 10, y: 100, widthMm: 350, whiteMm: 140, blackMm: 90 },
    hang = 240 - Math.hypot(220, 39);
  const { backZ } = standing(sloped, 250, keyboard);
  assert.ok(Math.abs(backZ + 220 - (125 - hang)) < 1e-9);
});
