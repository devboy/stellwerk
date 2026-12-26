import assert from 'node:assert/strict';
import test from 'node:test';
import { browserKeeping } from './keeping.ts';

const GB = 1024 ** 3;
const storage = (usage: number, quota: number, persisted: boolean) =>
  ({
    estimate: async () => ({ usage, quota }),
    persisted: async () => persisted,
    persist: async () => persisted,
  }) as unknown as StorageManager;

test('space counts as nearly used up with little left, relatively or absolutely', async () => {
  const condition = (usage: number, quota: number) =>
    browserKeeping(storage(usage, quota, true))
      .condition()
      .then(({ nearlyFull }) => nearlyFull);
  assert.equal(await condition(GB, 10 * GB), false);
  assert.equal(await condition(9.5 * GB, 10 * GB), true);
  assert.equal(await condition(0.3 * GB, 0.35 * GB), true);
});

test('a browser that says nothing has promised nothing', async () => {
  assert.deepEqual(await browserKeeping(undefined).condition(), { kept: false, nearlyFull: false });
});
