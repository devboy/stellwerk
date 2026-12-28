import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { heldArch, routeCable } from './cableRoute.ts';
test('the arch of a cable in the hand is one smooth bend that moves evenly, and ends as the cable will stand', () => {
  const out = new THREE.Vector3(0, 0, 1),
    plug = (x: number, y: number, z: number) => ({ position: new THREE.Vector3(x, y, z), normal: out }),
    source = plug(0, 0, 14);
  let before: THREE.Vector3[] | null = null;
  // The hand goes across the other plug, floating before it, and comes down into a jack beside it.
  for (let step = 0; step <= 200; step += 1) {
    const x = -30 + step * 0.25,
      shape = heldArch(source, plug(x, 0, 14 + 20 * Math.min(1, (200 - step) / 60)))!;
    assert.equal(shape.part, 1);
    if (before) {
      const jumped = Math.max(...shape.arch.map((point, index) => point.distanceTo(before![index]!)));
      assert.ok(jumped < 2.5, `step ${step} jumps by ${jumped.toFixed(1)} mm`);
    }
    before = shape.arch;
  }
  const standing = routeCable(source, plug(20, 0, 14), 0, []);
  for (const [index, point] of heldArch(source, plug(20, 0, 14))!.arch.entries())
    assert.ok(point.distanceTo(standing[index]!) < 6, `point ${index}`);
  assert.equal(heldArch(source, plug(150, 0, 14)), null);
});
