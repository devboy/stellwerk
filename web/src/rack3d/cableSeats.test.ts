import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { Connection } from '../generated/contracts.ts';
import type { CableAnchor } from './cableRoute.ts';
import { endpointKey, NEW_CABLE, seatCables, seatKey } from './cableSeats.ts';
import { STACK_HEIGHT } from './plugShapes.ts';

const jack = (portId: string) => ({ instanceId: 'm', portId });
const cable = (id: string, from: string, to: string): Connection => ({ id, from: jack(from), to: jack(to) });
const upright = new THREE.Vector3(0, 0, 1),
  flat = new THREE.Vector3(0, 1, 0);
const jacks = new Map<string, CableAnchor>(
  ['a', 'b', 'c', 'd', 'e'].map((id, index) => [
    endpointKey(jack(id)),
    { position: new THREE.Vector3(index * 20, 0, 0), normal: id === 'e' ? flat : upright },
  ]),
);

test('plugs stack in the order of the connections, and only covered ones let their cable out sideways', () => {
  const { plugs, next, counts } = seatCables([cable('1', 'a', 'b'), cable('2', 'a', 'c'), cable('3', 'd', 'a')], jacks);
  const seats = [seatKey('1', 'from'), seatKey('2', 'from'), seatKey('3', 'to')].map(key => plugs.get(key)!);
  assert.deepEqual(
    seats.map(({ position }) => position.z),
    [0, STACK_HEIGHT, 2 * STACK_HEIGHT],
  );
  assert.deepEqual(
    seats.map(({ exit }) => !!exit),
    [true, true, false],
  );
  assert.equal(plugs.get(seatKey('1', 'to'))!.exit, undefined);
  assert.equal(next.get(endpointKey(jack('a')))!.position.z, 3 * STACK_HEIGHT);
  assert.equal(counts.get(endpointKey(jack('a'))), 3);
});

test('cables leave a stack in different directions along the panel', () => {
  for (const id of ['a', 'e']) {
    const { plugs } = seatCables(
        [cable('1', id, 'b'), cable('2', id, 'c'), cable('3', id, 'd'), cable('4', id, 'b')],
        jacks,
      ),
      normal = jacks.get(endpointKey(jack(id)))!.normal;
    const exits = ['1', '2', '3'].map(cableId => plugs.get(seatKey(cableId, 'from'))!.exit!);
    for (const exit of exits) assert.ok(Math.abs(exit.dot(normal)) < 1e-9 && Math.abs(exit.length() - 1) < 1e-9);
    for (const [first, second] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as const)
      assert.ok(exits[first]!.angleTo(exits[second]!) > 0.8);
  }
});

test('a plug that is pulled out goes back to its own place, and the others wait for it', () => {
  const connections = [cable('1', 'a', 'b'), cable('2', 'a', 'c'), cable('3', 'a', 'd')],
    a = endpointKey(jack('a'));
  const { plugs, next, counts, tops } = seatCables(connections, jacks, { kind: 'replug', cableId: '2', side: 'from' });
  assert.equal(plugs.has(seatKey('2', 'from')), false);
  assert.ok(plugs.has(seatKey('2', 'to')));
  assert.equal(plugs.get(seatKey('3', 'from'))!.position.z, 2 * STACK_HEIGHT);
  assert.equal(next.get(a)!.position.z, STACK_HEIGHT);
  assert.equal(counts.get(a), 2);
  assert.equal(tops.get(a), seatKey('3', 'from'));
});

test('a new cable sits on top while its other end is still in hand', () => {
  const { plugs, next } = seatCables([cable('1', 'a', 'b')], jacks, { kind: 'new', from: jack('a'), color: '#fff' });
  assert.ok(plugs.get(seatKey('1', 'from'))!.exit);
  assert.equal(plugs.get(NEW_CABLE)!.position.z, STACK_HEIGHT);
  assert.equal(next.get(endpointKey(jack('a')))!.position.z, 2 * STACK_HEIGHT);
});

test('the clips on one pin lean apart, and another one turns none of those that are there', () => {
  const pins = new Map(jacks).set(endpointKey(jack('a')), {
    position: new THREE.Vector3(),
    normal: upright,
    socket: 'pin',
  });
  const on = (count: number) => {
    const cables = ['b', 'c', 'd', 'b'].slice(0, count).map((to, index) => cable(String(index), 'a', to)),
      { plugs, next } = seatCables(cables, pins);
    return { seats: cables.map(({ id }) => plugs.get(seatKey(id, 'from'))!), next: next.get(endpointKey(jack('a')))! };
  };
  const { seats } = on(4);
  for (const [index, seat] of seats.entries())
    for (const other of seats.slice(index + 1)) assert.ok(seat.normal.angleTo(other.normal) > 0.5);
  const three = on(3);
  assert.deepEqual(three.seats, seats.slice(0, 3));
  assert.ok(three.next.normal.angleTo(seats[3]!.normal) < 1.6, 'the next one waits on a free side');
});
