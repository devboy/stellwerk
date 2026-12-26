import assert from 'node:assert/strict';
import test from 'node:test';
import { risenBacks, type RisingDesk } from './risenBacks.ts';

const gear = (...ports: string[]) =>
  ({ kind: 'gear', gear: { back: { ports: ports.map(id => ({ id })) } } }) as unknown as RisingDesk['things'][number];
const cable = (id: string, thing: string, port: string, loose = false) => ({
  id,
  from: { thing: 'rack', instance: 'pam', port: 'out1' },
  to: { thing, port },
  loose: { from: false, to: loose },
});
const flat: RisingDesk = {
  things: [
    { id: 'rack', kind: 'rack' },
    { ...gear('midi'), id: 'seq' },
    { ...gear('out'), id: 'synth' },
  ],
  cables: [cable('1', 'seq', 'midi'), cable('2', 'synth', 'top'), cable('3', 'seq', 'midi', true)],
  selectedCable: null,
  cableInHand: null,
  pointedBack: null,
  chosen: null,
};

test('with an empty hand, pointing at a device or choosing one of its jacks leaves all backs flat', () => {
  assert.deepEqual(risenBacks({ ...flat, pointedBack: 'seq', chosen: { thing: 'seq', on: 'jack' } }, []), []);
});

test('a cable in the hand raises the back of the device it is taken to', () => {
  const holding = { ...flat, cableInHand: {} };
  assert.deepEqual(risenBacks(holding, []), []);
  assert.deepEqual(risenBacks({ ...holding, pointedBack: 'seq' }, []), ['seq']);
  assert.deepEqual(risenBacks({ ...holding, chosen: { thing: 'synth', on: 'jack' } }, []), ['synth']);
  assert.deepEqual(risenBacks({ ...holding, chosen: { thing: 'synth', on: 'control' } }, []), []);
});

test('the chosen cable raises the back it is plugged into, not for a jack on top or a plug that lies loose', () => {
  assert.deepEqual(risenBacks({ ...flat, selectedCable: '1' }, []), ['seq']);
  assert.deepEqual(risenBacks({ ...flat, selectedCable: '2' }, []), []);
  assert.deepEqual(risenBacks({ ...flat, selectedCable: '3' }, []), []);
});

test('a step of the patch guide raises every back it has an end on', () => {
  const end = (instanceId: string, portId: string) => ({ instanceId, portId });
  assert.deepEqual(risenBacks(flat, [end('seq', 'midi'), end('synth', 'out')]), ['seq', 'synth']);
  assert.deepEqual(risenBacks(flat, [end('pam', 'out1'), end('synth', 'top')]), []);
});
