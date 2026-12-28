import assert from 'node:assert/strict';
import test from 'node:test';
import { lastRack } from './lastRack.ts';

const storage = (openRack: string | null) => ({ getItem: () => openRack });
const opened = (session: string | null, local: string | null) => {
  Object.assign(globalThis, { window: { sessionStorage: storage(session), localStorage: storage(local) } });
  return lastRack();
};

test('the rack of this window comes before the one used last in the browser', () => {
  assert.deepEqual(opened('{"rack":"here"}', '{"rack":"elsewhere"}'), { rack: 'here' });
  assert.deepEqual(opened(null, '{"rack":"elsewhere"}'), { rack: 'elsewhere' });
  assert.equal(opened('null', '{"rack":"elsewhere"}'), null);
});

test('what cannot be read counts as none, so that the app still opens', () => {
  assert.equal(opened('{"rack":', null), null);
});
