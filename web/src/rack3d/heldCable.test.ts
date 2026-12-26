import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { Project } from '../generated/contracts.ts';
import type { CableBody } from './cableBody.ts';
import { endpointKey, seatCables } from './cableSeats.ts';
import { createHeldCable } from './heldCable.ts';

const body = () => {
  const nothing = () => {};
  return { object: new THREE.Group(), style: nothing, inLight: nothing, rim: nothing, glow: nothing, pose: nothing };
};

test('a new cable whose first jack is on the desk, not in the project, is in the hand and drawn from that jack', () => {
  const from = { instanceId: 'device-on-the-desk', portId: 'gate' },
    hand = { kind: 'new' as const, from, color: '#77b7a5' },
    jacks = new Map([
      [endpointKey(from), { position: new THREE.Vector3(500, 80, -40), normal: new THREE.Vector3(0, 0, 1) }],
    ]);
  const held = createHeldCable(body as unknown as () => CableBody);
  held.sync({
    project: { instances: [], modules: [], patch: { connections: [] } } as unknown as Project,
    hand,
    seats: seatCables([], jacks, hand),
    obstacles: [],
    line: () => null,
    animated: false,
    holderPlug: () => null,
  });
  held.step(0.1, false);
  const [start] = held.seen().line;
  assert.ok(start && start.distanceTo(jacks.get(endpointKey(from))!.position) < 40);
});
