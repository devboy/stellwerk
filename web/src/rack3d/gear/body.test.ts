import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import type { GearBody } from '../../generated/contracts.ts';
import type { CaseSide } from '../../hardware/gearFace.ts';
import { PANEL_SURFACE_Z } from '../hardwareParts.ts';
import { bodyGeometry, putSide, shadeGeometry, standOf, wallFrame, wallOutline } from './body.ts';

const sloped: GearBody = {
  widthMm: 380,
  depthMm: 220,
  heightMm: 62,
  frontHeightMm: 23,
  edgeMm: 1.5,
  feetMm: 6,
  color: '#111111',
};
const size = 226,
  stand = standOf(sloped, size);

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

const inside = { ...sloped, recess: { sides: ['front', 'left'], marginMm: 6, depthMm: 2, cornerMm: 3 } } as GearBody & {
  recess: NonNullable<GearBody['recess']>;
};

/** How deep below the wall each point of a geometry lies that is over or in it, and where on it. */
function below(geometry: THREE.BufferGeometry, wall: 'front' | 'left' | 'right') {
  const into = wallFrame(wall, inside, stand).invert(),
    position = geometry.getAttribute('position');
  return Array.from({ length: position.count }, (_, index) =>
    new THREE.Vector3().fromBufferAttribute(position, index).applyMatrix4(into),
  );
}

test('a field is sunk into the walls that have one, with a rim as wide as said along the slope too', () => {
  const body = bodyGeometry(inside, stand);
  for (const wall of ['front', 'left'] as const) {
    const outline = wallOutline(wall, inside, stand),
      floor = below(body, wall).filter(({ z }) => Math.abs(z + 2) < 1e-6);
    assert.ok(floor.length > 3, wall);
    const nearest = Math.min(
      ...floor.flatMap(({ x, y }) =>
        outline.map((from, index) => {
          const to = outline[(index + 1) % outline.length]!;
          return ((to.x - from.x) * (y - from.y) - (to.y - from.y) * (x - from.x)) / to.distanceTo(from);
        }),
      ),
    );
    assert.ok(Math.abs(nearest - 6) < 1e-4, `${wall}: ${nearest}`);
  }
  assert.ok(!below(body, 'right').some(({ z }) => Math.abs(z + 2) < 1e-6));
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
  const shaded = shadeGeometry(inside, stand),
    color = shaded.getAttribute('color'),
    depths = below(shaded, 'front').filter(({ z }) => Math.abs(z) < 3);
  assert.ok(depths.length && depths.every(({ z }) => z > -2 && z < -1.5));
  const dark = Array.from({ length: color.count }, (_, index) => color.getW(index));
  assert.ok(Math.min(...dark) === 0 && Math.max(...dark) > 0.4);
});
