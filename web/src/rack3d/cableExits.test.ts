import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import a1824 from '../../../data/library/doepfer/a-182-4/module.json' with { type: 'json' };
import type { Connection } from '../generated/contracts.ts';
import { exitSolids, overlap, type Solid } from './cableExits.ts';
import { endpointKey, seatCables, seatKey } from './cableSeats.ts';
import { STACK_HEIGHT, STACKABLE } from './plugShapes.ts';

const normal = new THREE.Vector3(0, 0, 1);
const end = (instanceId: string, portId: string) => ({ instanceId, portId });

/** Modules side by side with every jack taken `height` high, each cable's other end far away. */
function full(
  ids: readonly string[],
  ports: readonly { id: string; xMm: number; yMm: number }[],
  width: number,
  height: number,
) {
  const jacks = new Map<string, { position: THREE.Vector3; normal: THREE.Vector3 }>(),
    connections: Connection[] = [];
  ids.forEach((id, module) =>
    ports.forEach(({ id: port, xMm, yMm }) => {
      jacks.set(endpointKey(end(id, port)), {
        position: new THREE.Vector3(module * width + xMm, -yMm, 0),
        normal,
      });
    }),
  );
  for (let level = 0; level < height; level += 1)
    ids.forEach(id =>
      ports.forEach(({ id: port }) =>
        connections.push({
          id: `${id}.${port}.${level}`,
          from: end(id, port),
          to: end('far', `${id}.${port}.${level}`),
        }),
      ),
    );
  connections.forEach(({ to }, index) =>
    jacks.set(endpointKey(to), { position: new THREE.Vector3(index * 30, -600, 0), normal }),
  );
  const seats = seatCables(connections, jacks);
  const columns: Solid[] = [...jacks]
    .filter(([key]) => !key.startsWith('far'))
    .map(([, { position }]) => ({
      from: position,
      to: position.clone().addScaledVector(normal, (height + 1) * STACK_HEIGHT),
      radius: STACKABLE.radius,
    }));
  const covered = connections.flatMap(({ id }) => {
    const seat = seats.plugs.get(seatKey(id, 'from'))!;
    return seat.exit ? [{ id, seat: { seat: seat.position, normal }, exit: seat.exit }] : [];
  });
  return { connections, jacks, seats, columns, covered };
}

/** How far a flare or the start of a cable reaches into the columns of other jacks. */
function into(plug: { seat: { seat: THREE.Vector3; normal: THREE.Vector3 }; exit: THREE.Vector3 }, columns: Solid[]) {
  const others = columns.filter(({ from }) => Math.hypot(from.x - plug.seat.seat.x, from.y - plug.seat.seat.y) > 1);
  const { flare, root } = exitSolids(plug.seat, plug.exit);
  return {
    flare: overlap(flare.from, flare.to, flare.radius, others),
    root: overlap(root.from, root.to, root.radius, others),
  };
}

test('in five dense switches, three high, no plug or flare goes through another', () => {
  const { jacks, covered, columns } = full(['1', '2', '3', '4', '5'], a1824.ports, a1824.hp * 5.08, 3);
  assert.equal(covered.length, 5 * a1824.ports.length * 2);
  const places = [...jacks].filter(([key]) => !key.startsWith('far')).map(([, jack]) => jack.position);
  for (const [index, at] of places.entries())
    for (const other of places.slice(index + 1)) assert.ok(at.distanceTo(other) > 2 * STACKABLE.radius);
  for (const plug of covered) assert.ok(into(plug, columns).flare < 0.01, `flare of ${plug.id}`);
  const flares = covered.map(({ seat, exit }) => exitSolids(seat, exit).flare);
  for (const [index, flare] of flares.entries())
    assert.ok(overlap(flare.from, flare.to, flare.radius, flares.slice(index + 1)) < 0.01, `${covered[index]!.id}`);
});

test('where there is room, every cable leaves its stack free and in a direction of its own', () => {
  const ports = [1, 2, 3, 4].map(n => ({ id: `m${n}`, xMm: 5, yMm: 20 + n * 30 }));
  const { covered, columns } = full(['1'], ports, 10, 3);
  for (const plug of covered) assert.deepEqual(into(plug, columns), { flare: 0, root: 0 }, plug.id);
  for (const { id } of ports) {
    const [first, second] = covered.filter(plug => plug.id.startsWith(`1.${id}.`));
    assert.ok(first!.exit.angleTo(second!.exit) > 0.8);
  }
});

test('one more cable turns no plug that had room, and the same patch always looks the same', () => {
  const { connections, jacks, seats } = full(['1', '2'], a1824.ports.slice(0, 4), a1824.hp * 5.08, 2);
  assert.deepEqual(seatCables(connections, jacks).plugs, seats.plugs);
  jacks.set(endpointKey(end('far', 'new')), { position: new THREE.Vector3(500, -600, 0), normal });
  jacks.set(endpointKey(end('far', 'other')), { position: new THREE.Vector3(560, -600, 0), normal });
  const more = seatCables([...connections, { id: 'new', from: end('far', 'new'), to: end('far', 'other') }], jacks);
  for (const [key, seat] of seats.plugs) assert.deepEqual(more.plugs.get(key), seat);
});
