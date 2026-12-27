import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createJackLights, type LitJack } from './jackLights.ts';

const jacks = (count: number): LitJack[] =>
  Array.from({ length: count }, (_, index) => ({
    seat: { position: new THREE.Vector3(index * 10, 0, 0), normal: new THREE.Vector3(0, 0, 1) },
    scale: 1,
    ring: { form: 'in', strength: 'strong', stacked: false, elsewhere: false },
  }));

test('every jack that is lit is drawn, however few were lit before', () => {
  const lights = createJackLights(),
    geometry = (lights.object as THREE.Mesh).geometry as THREE.InstancedBufferGeometry & { _maxInstanceCount?: number };
  // As the renderer does: it keeps the count of the attributes it first draws with, until the geometry is disposed.
  geometry.addEventListener('dispose', () => delete geometry._maxInstanceCount);
  const drawn = (count: number) => {
    lights.show(jacks(count));
    geometry._maxInstanceCount ??= geometry.getAttribute('center').count;
    return Math.min(geometry.instanceCount, geometry._maxInstanceCount);
  };
  assert.deepEqual([1, 40, 3, 200].map(drawn), [1, 40, 3, 200]);
});
