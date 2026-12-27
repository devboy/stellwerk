import assert from 'node:assert/strict';
import test from 'node:test';
import { SPEAKERS } from '../../generated/contracts.ts';
import { studioId } from '../../model/desk/decor.ts';
import { studioBodies } from './deskStudio.ts';
import type { WorkspaceLayout } from '../workspaceLayout.ts';

/** What a click already has a use for: the holder gives a cable, the speakers take one. */
const WITH_ACTION = [studioId('holder'), SPEAKERS];

test('a thing with an action: the click does the action, so it is not among what a click chooses', () => {
  const at = { x: 0, y: 0, z: 0 };
  const chosen = studioBodies(
    {
      deskPlant: at,
      deskLamp: at,
      deskCactus: at,
      headphones: at,
    } as unknown as WorkspaceLayout,
    () => null,
  ).map(({ thing }) => thing);
  assert.deepEqual(chosen, ['studio:plant', 'studio:lamp', 'studio:cactus', 'studio:headphones']);
  assert.ok(!chosen.some(thing => WITH_ACTION.includes(thing)));
});
