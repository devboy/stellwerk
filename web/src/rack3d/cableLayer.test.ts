import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createCableLayer } from './cableLayer.ts';
import { endpointKey, seatCables } from './cableSeats.ts';

const jack = (instanceId: string) => ({ instanceId, portId: 'out' });
const cable = (id: string, from: string, to: string) => ({ id, from: jack(from), to: jack(to) });
const connections = [cable('a', 'one', 'two'), cable('b', 'three', 'four'), cable('c', 'two', 'three')];
const places = new Map(['one', 'two', 'three', 'four'].map((id, index) => [id, index * 200]));

function sync(
  layer: ReturnType<typeof createCableLayer>,
  at: ReadonlyMap<string, number>,
  /** What stands on a thing of its own, and where that thing has been moved to. */
  thing?: { ids: readonly string[]; matrix: THREE.Matrix4; carried: boolean },
  /** Cables at modules that are on their way. */
  swinging: ReadonlySet<string> = new Set(),
) {
  const own = new Set(thing?.ids),
    identity = new THREE.Matrix4();
  const frame = { key: 'rack', matrix: thing?.matrix ?? identity, shape: '1' };
  const jacks = new Map(
    [...at].map(([id, x]) => {
      const matrix = own.has(id) ? frame.matrix : identity;
      return [
        endpointKey(jack(id)),
        {
          position: new THREE.Vector3(x, 0, 0).applyMatrix4(matrix),
          normal: new THREE.Vector3(0, 0, 1).transformDirection(matrix),
        },
      ];
    }),
  );
  layer.sync({
    connections,
    frame: ({ from, to }) => (own.has(from.instanceId) && own.has(to.instanceId) ? frame : null),
    stretched: new Set(
      thing?.carried
        ? connections.filter(({ from, to }) => own.has(from.instanceId) || own.has(to.instanceId)).map(({ id }) => id)
        : [],
    ),
    seats: seatCables(connections, jacks),
    obstacles,
    floors: [],
    inHand: null,
    handed: null,
    loose: { ids: swinging, obstacles, swings: true },
  });
}
const obstacles: never[] = [];

test('a module that moves has only the cables at its jacks hung anew', () => {
  const layer = createCableLayer();
  sync(layer, places);
  layer.hang(Infinity);
  sync(layer, places);
  assert.equal(layer.waiting(), 0);
  sync(layer, new Map([...places, ['two', 260]]));
  assert.equal(layer.waiting(), 2);
  layer.dispose();
});

test('a thing that is moved takes its own cables along unchanged, and those that leave it follow with their ends', () => {
  const layer = createCableLayer(),
    ids = ['one', 'two'],
    at = (matrix: THREE.Matrix4, carried: boolean) => ({ ids, matrix, carried });
  const local = (id: string) => layer.line(id)!;
  sync(layer, places, at(new THREE.Matrix4(), false));
  layer.hang(Infinity);
  const before = new Map(connections.map(({ id }) => [id, local(id)]));
  const geometry = () =>
    layer.object
      .getObjectsByProperty('name', 'cable-span')
      .map(mesh => (mesh as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute)
      .map(({ array, version }) => ({ array: Array.from(array), version }));
  const drawn = geometry();

  const moved = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(300, 0, -120);
  for (const carried of [true, false]) {
    sync(layer, places, at(moved, carried));
    // Only the one that leaves the thing has anything to work out, and only once the thing is down.
    assert.equal(layer.waiting(), carried ? 0 : 1);
  }
  assert.deepEqual(geometry()[0], drawn[0], 'the cable within the thing is not drawn anew');
  layer.hang(Infinity);
  layer.line('a')!.forEach((point, index) => {
    assert.ok(point.distanceTo(before.get('a')![index]!.clone().applyMatrix4(moved)) < 1e-6);
  });
  const end = new THREE.Vector3(200, 0, 0).applyMatrix4(moved);
  assert.ok(layer.line('c')![0]!.distanceTo(end) < 60, 'the end on the thing follows it');
  layer.dispose();
});

test('a cable that someone moved and put back while it waited is drawn again, also if it swung meanwhile', () => {
  const layer = createCableLayer(),
    moved = new Map([...places, ['two', 260]]);
  sync(layer, places);
  layer.hang(Infinity);
  const puppet = layer.puppets().get('a')!;
  puppet.pose(puppet.line, [puppet.plugs.from, puppet.plugs.to]);
  // Its module went elsewhere, as one does that is put on the desk: it waits to be hung, then swings on its way.
  sync(layer, moved);
  puppet.rest();
  sync(layer, moved, undefined, new Set(['a']));
  sync(layer, moved);
  layer.hang(Infinity);
  assert.ok([...layer.pickable()].some(({ id }) => id === 'a'));
  layer.dispose();
});
