import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shards } from './shards.mjs';

test('every file is in exactly one part, whatever the order it is given in', () => {
  const files = ['removedDevice.smoke.ts', 'zoom.smoke.ts', 'new.smoke.ts', 'flowBar.smoke.ts', 'edge.smoke.ts'];
  const split = shards(files, 4);
  assert.deepEqual(split.flat().sort(), [...files].sort());
  assert.deepEqual(shards([...files].reverse(), 4), split);
});
