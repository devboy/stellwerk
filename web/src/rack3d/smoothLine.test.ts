import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createSmoothLine } from './smoothLine.ts';

test('a line is the curve three.js would draw, also where points coincide', () => {
  const wave = Array.from(
    { length: 44 },
    (_, index) => new THREE.Vector3(index * 7, Math.sin(index / 3) * 40, Math.cos(index) * 9),
  );
  for (const points of [wave, wave.slice(0, 3), [...wave.slice(0, 5), wave[4]!.clone(), wave[5]!]]) {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal'),
      laid = createSmoothLine(113).through(points);
    for (let index = 0; index < 113; index += 1) {
      const wanted = curve.getPoint(index / 112),
        got = new THREE.Vector3().fromArray(laid, index * 3);
      assert.ok(wanted.distanceTo(got) < 1e-6, `point ${index}: ${wanted.distanceTo(got)} mm off`);
    }
  }
});
