import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import type { GearBody } from '../../generated/contracts.ts';
import { PANEL_SURFACE_Z } from '../hardwareParts.ts';
import { bodyGeometry, putSide, standOf } from './body.ts';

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
  const at = (side: 'top' | 'front' | 'back', x: number, y: number, z: number) => {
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
});
