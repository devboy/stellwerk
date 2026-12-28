import assert from 'node:assert/strict';
import test from 'node:test';
import * as names from './names.ts';

test('the browser keeps its data and windows under the names users already have', () => {
  assert.deepEqual(
    { ...names },
    {
      SITE_DATABASE: 'stellwerk',
      HISTORY_DATABASE: 'stellwerk-history',
      SITE_CHANNEL: 'stellwerk',
      SITE_LOCK: 'stellwerk',
      OPEN_RACK_KEY: 'stellwerk.openRack',
      OPEN_DESK_KEY: 'stellwerk.openDesk',
    },
  );
});
