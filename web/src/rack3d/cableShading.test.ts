import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { RINGS } from './cableBody.ts';
import { createCableShading } from './cableShading.ts';
import { createContactShadows } from './contactShadows.ts';

function cable(height: number) {
  let strongest = 0;
  const centers = Array.from({ length: RINGS + 1 }, (_, ring) => new THREE.Vector3(ring * 4, height, 0));
  return {
    centers,
    revision: 1,
    opacity: 1,
    press: (pressed: Float32Array) => {
      strongest = Math.max(0, ...pressed.filter((_, index) => index % 4 === 3));
    },
    moveTo(next: number) {
      centers.forEach(center => center.setY(next));
      this.revision += 1;
    },
    get strongest() {
      return strongest;
    },
  };
}

test('a cable that leaves or is taken away stops shading the one it lay on, which has not moved itself', () => {
  const shading = createCableShading(createContactShadows());
  const still = cable(0),
    moving = cable(3),
    far = cable(500);
  shading.update([still, moving, far], []);
  assert.ok(still.strongest > 0);
  moving.moveTo(200);
  shading.update([still, moving, far], []);
  assert.equal(still.strongest, 0);
  moving.moveTo(3);
  shading.update([still, moving, far], []);
  assert.ok(still.strongest > 0);
  shading.update([still, far], []);
  assert.equal(still.strongest, 0);
});
