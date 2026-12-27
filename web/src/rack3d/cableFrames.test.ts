import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createCableFrames } from './cableFrames.ts';
import { createCableLayer } from './cableLayer.ts';
import { endpointKey, seatCables } from './cableSeats.ts';
import { tabletop } from './obstacles.ts';

const jack = (instanceId: string) => ({ instanceId, portId: 'out' });
/** A long cable, which lies on the desk under it: where the desk is decides how it hangs. */
const rack = (name: string) => [{ id: `${name}.long`, from: jack(`${name}.left`), to: jack(`${name}.right`) }];
const jacks = (name: string) =>
  new Map(
    [`${name}.left`, `${name}.right`].map((id, index) => [
      endpointKey(jack(id)),
      { position: new THREE.Vector3(index * 500, 60, 0), normal: new THREE.Vector3(0, 0, 1) },
    ]),
  );
const desk = (topY: number) => [tabletop({ minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 }, topY)];

function studio() {
  const layer = createCableLayer(),
    frames = createCableFrames(),
    unit = { object: new THREE.Group(), key: 'case', panels: new Map() };
  const show = (name: string, topY: number, arranged: string) => {
    const obstacles = desk(topY),
      frame = frames.of(unit, true, arranged);
    layer.sync({
      connections: rack(name),
      frame: () => frame,
      desk: 'desk',
      identity: id => id,
      stretched: new Set(),
      seats: seatCables(rack(name), jacks(name)),
      obstacles,
      floors: [],
      inHand: null,
      handed: null,
      loose: { ids: new Set(), obstacles, swings: false },
    });
    layer.hang(Infinity);
  };
  const drawn = () => layer.line('a.long')!.map(({ x, y, z }) => [x, y, z].map(Math.round).join());
  return { layer, show, drawn };
}

test('a rack shown again hangs as when it was shown first, also while the desk was still another rack’s', () => {
  const fresh = studio();
  fresh.show('a', -200, 'a');
  const again = studio();
  again.show('b', 40, 'b');
  // On the switch the cables are there before the desk is arranged for them.
  again.show('a', 40, 'b');
  again.show('a', -200, 'a');
  assert.deepEqual(again.drawn(), fresh.drawn());
  fresh.layer.dispose();
  again.layer.dispose();
});

test('a thing that was only moved keeps its shape', () => {
  const frames = createCableFrames(),
    unit = { object: new THREE.Group(), key: 'case', panels: new Map() };
  const before = frames.of(unit, true, 'arranged').shape;
  unit.object.position.set(300, 0, -40);
  unit.object.updateMatrixWorld(true);
  assert.equal(frames.of(unit, true, 'arranged').shape, before);
  assert.notEqual(frames.of(unit, true, 'arranged anew').shape, before);
});
