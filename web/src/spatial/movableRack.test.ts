import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { MovablePart } from '../rack3d/view/movable.ts';
import { createMovableRack } from './movableRack.ts';

const part = (placed: string[], id: string): MovablePart => ({
  object: new THREE.Group(),
  size: { width: 10, height: 10 },
  panel: new THREE.Matrix4(),
  place: () => void placed.push(id),
  restore() {},
});

test('what has left is let go of and what has come is taken up, also while others are away', () => {
  const placed: string[] = [],
    stays = part(placed, 'stays'),
    there = new Map([
      ['stays', stays],
      ['leaves', part(placed, 'leaves')],
    ]),
    rack = createMovableRack(
      () => there,
      () => new THREE.Matrix4(),
    );
  rack.settle();
  // Away, it is not noted anew: where it belongs is where it was.
  rack.place('stays', new THREE.Matrix4());
  placed.length = 0;
  stays.object.position.x = 500;
  stays.object.updateMatrixWorld(true);
  there.delete('leaves');
  there.set('comes', part(placed, 'comes'));
  rack.settle();
  for (const id of ['stays', 'leaves', 'comes']) rack.place(id, new THREE.Matrix4());
  assert.deepEqual(placed, ['stays', 'comes']);
  assert.equal(rack.homeMatrix('stays')!.elements[12], 0);
  assert.equal(rack.homeMatrix('leaves'), null);
});
