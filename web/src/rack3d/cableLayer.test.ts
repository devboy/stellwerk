import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createCableLayer } from './cableLayer.ts';
import { endpointKey, seatCables } from './cableSeats.ts';

const jack = (instanceId: string) => ({ instanceId, portId: 'out' });
const cable = (id: string, from: string, to: string) => ({ id, from: jack(from), to: jack(to) });
const connections = [cable('a', 'one', 'two'), cable('b', 'three', 'four'), cable('c', 'two', 'three')];
const places = new Map(['one', 'two', 'three', 'four'].map((id, index) => [id, index * 200]));

function sync(layer: ReturnType<typeof createCableLayer>, at: ReadonlyMap<string, number>) {
  const jacks = new Map(
    [...at].map(([id, x]) => [
      endpointKey(jack(id)),
      { position: new THREE.Vector3(x, 0, 0), normal: new THREE.Vector3(0, 0, 1) },
    ]),
  );
  layer.sync({
    connections,
    seats: seatCables(connections, jacks),
    obstacles,
    floors: [],
    inHand: null,
    handed: null,
    loose: { ids: new Set(), obstacles, swings: false },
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
