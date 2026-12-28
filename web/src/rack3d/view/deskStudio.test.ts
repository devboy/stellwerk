import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { SPEAKERS } from '../../generated/contracts.ts';
import { studioId } from '../../model/desk/decor.ts';
import { studioBodies } from './deskStudio.ts';
import { deskUnder as pickOrder } from '../pickOrder.ts';
import type { WorkspaceLayout } from '../workspaceLayout.ts';

test('the speakers are ends for cables, so a click never chooses them', () => {
  const at = { x: 0, y: 0, z: 0 };
  const chosen = studioBodies(
    { deskPlant: at, deskLamp: at, deskCactus: at, headphones: at } as unknown as WorkspaceLayout,
    () => null,
    new THREE.Box3(),
  ).map(({ thing }) => thing);
  assert.deepEqual(chosen, ['studio:plant', 'studio:lamp', 'studio:cactus', 'studio:headphones', 'studio:holder']);
  assert.ok(!chosen.includes(SPEAKERS));
});
