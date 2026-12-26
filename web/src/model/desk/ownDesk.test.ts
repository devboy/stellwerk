import assert from 'node:assert/strict';
import test from 'node:test';
import { deskOfOne, emptyDesk, ownDeskId } from './ownDesk.ts';

const desk = (id: string, ...racks: string[]) => ({
  ...emptyDesk(id),
  things: racks.map(rack => ({ id: rack, rack, place: { x: 0, z: 0 } })),
});

test('a rack has the desk it stands on, or else the first of its own names that is free', () => {
  assert.equal(ownDeskId('a', []), 'on-a');
  assert.equal(ownDeskId('a', [desk('elsewhere', 'b', 'a')]), 'elsewhere');
  assert.equal(ownDeskId('a', [desk('on-a', 'b'), desk('on-a-2', 'c')]), 'on-a-3');
  assert.equal(ownDeskId('a', [emptyDesk('on-a')]), 'on-a', 'an emptied one is free');
  const long = 'a'.repeat(64);
  assert.equal(ownDeskId(long, [desk(ownDeskId(long, []), 'b')]).length, 64);
});

test('a rack alone is a desk whose one thing is called like it', () => {
  assert.deepEqual(deskOfOne('a').things, [{ id: 'a', rack: 'a', place: { x: 0, z: 0 } }]);
});
