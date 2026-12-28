import assert from 'node:assert/strict';
import { test } from 'node:test';
import { realClock } from './clock.ts';

const holding = () => process.getActiveResourcesInfo().filter(kind => kind === 'Timeout').length;

test('a timer of the real clock does not keep the process', () => {
  const before = holding();
  const cancel = realClock.after(60_000, () => {});
  assert.equal(holding(), before);
  cancel();
});
