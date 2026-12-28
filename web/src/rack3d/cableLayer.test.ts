import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { RINGS } from './cableBody.ts';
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
  /** What a cable is called in the scene just now, and what it is whatever it is called. */
  called = (id: string) => id,
  project = (id: string) => id,
  desk = 'desk',
) {
  const named = connections.map(item => ({ ...item, id: called(item.id) }));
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
    connections: named,
    frame: ({ from, to }) => (own.has(from.instanceId) && own.has(to.instanceId) ? frame : null),
    desk,
    identity: id => project(id.replace(/^(other|new)\//, '')),
    stretched: new Set(
      thing?.carried
        ? named.filter(({ from, to }) => own.has(from.instanceId) || own.has(to.instanceId)).map(({ id }) => id)
        : [],
    ),
    seats: seatCables(named, jacks),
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

test('another rack at hand hangs nothing anew, though every cable is called differently then', () => {
  const layer = createCableLayer(),
    ids = ['one', 'two'],
    standing = { ids, matrix: new THREE.Matrix4(), carried: false };
  const hungSoFar = () => layer.stats().hung;
  sync(layer, places, standing);
  layer.hang(Infinity);
  const before = hungSoFar(),
    lines = connections.map(({ id }) => layer.line(id));
  // The cables of the rack that was at hand now carry its name, and the other way round.
  sync(layer, places, standing, undefined, id => `other/${id}`);
  layer.hang(Infinity);
  assert.equal(hungSoFar(), before);
  assert.deepEqual(
    connections.map(({ id }) => layer.line(`other/${id}`)),
    lines,
  );
  // A thing that is moved takes its own along; only the one that leaves it hangs anew.
  const moved = { ids, matrix: new THREE.Matrix4().makeTranslation(120, 0, 0), carried: false };
  sync(layer, places, moved, undefined, id => `other/${id}`);
  layer.hang(Infinity);
  assert.equal(hungSoFar(), before + 1);
  // Another project: none of them is one that was there.
  sync(
    layer,
    places,
    moved,
    undefined,
    id => `new/${id}`,
    id => `new/${id}`,
  );
  layer.hang(Infinity);
  assert.equal(hungSoFar(), before + 1 + connections.length);
  layer.dispose();
});

test('another desk that calls everything the same takes nothing over from the one before', () => {
  const layer = createCableLayer(),
    ids = ['one', 'two'],
    standing = { ids, matrix: new THREE.Matrix4(), carried: false };
  sync(layer, places, standing);
  layer.hang(Infinity);
  const drawn = [...layer.pickable()].map(({ id }) => id),
    before = layer.stats().hung;
  const other = { ids, matrix: new THREE.Matrix4().makeTranslation(300, 0, 0), carried: false };
  sync(layer, places, other, undefined, undefined, undefined, 'another');
  // None of the new ones is drawn until it has its own line, and none of the old ones any more.
  assert.deepEqual([...layer.pickable()], []);
  layer.hang(Infinity);
  assert.equal(layer.stats().hung, before + connections.length);
  assert.deepEqual(
    [...layer.pickable()].map(({ id }) => id),
    drawn,
  );
  assert.equal(layer.animate(performance.now() + 1, { sways: false, arrives: true }), false);
  layer.dispose();
});

/** A bundle of cables that press on one another, low enough over the desk to shade it, hung one at a time. */
function hangBundle(unseen: boolean) {
  const layer = createCableLayer(),
    normal = new THREE.Vector3(0, 0, 1);
  const bundle = Array.from({ length: 12 }, (_, index) => cable(`${index}`, `from${index}`, `to${index}`));
  const jacks = new Map(
    bundle.flatMap(({ from, to }, index) => [
      [endpointKey(from), { position: new THREE.Vector3(index * 6, 40, 0), normal }],
      [endpointKey(to), { position: new THREE.Vector3(200 + index * 6, 40, 0), normal }],
    ]),
  );
  layer.sync({
    connections: bundle,
    frame: () => null,
    desk: 'desk',
    identity: id => id,
    stretched: new Set(),
    seats: seatCables(bundle, jacks),
    obstacles,
    floors: [{ minX: -100, maxX: 400, minZ: -100, maxZ: 200, y: 0 }],
    inHand: null,
    handed: null,
    loose: { ids: new Set(), obstacles, swings: true },
  });
  while (layer.waiting()) layer.hang(0, { unseen });
  const meshes = (name: string) => layer.object.getObjectsByProperty('name', name) as THREE.Mesh[];
  const floor = meshes('contact-shadow').find(({ geometry }) => geometry.drawRange.count !== Infinity)!.geometry;
  const shading = {
    jackets: meshes('cable-span').map(({ geometry }) => Array.from(geometry.getAttribute('cableShade').array)),
    // Four vertices across, under every ring of every cable; there may be room for more cables behind them.
    floor: Array.from(floor.getAttribute('shade').array).slice(0, bundle.length * (RINGS + 1) * 4),
    timesShaded: (floor.getAttribute('position') as THREE.BufferAttribute).version,
  };
  layer.dispose();
  return shading;
}

test('cables nobody sees yet are shaded once, when the last one hangs, and as darkly as one by one', () => {
  const seen = hangBundle(false),
    unseen = hangBundle(true);
  assert.ok(seen.jackets.some(jacket => jacket.some(shade => shade > 200)));
  assert.ok(seen.floor.some(shade => shade > 0));
  assert.deepEqual(unseen.jackets, seen.jackets);
  assert.deepEqual(unseen.floor, seen.floor);
  assert.equal(unseen.timesShaded, 1);
  assert.ok(seen.timesShaded > 1);
});
