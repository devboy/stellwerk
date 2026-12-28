import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { Project } from '../generated/contracts.ts';
import type { CableBody } from './cableBody.ts';
import { endpointKey, seatCables } from './cableSeats.ts';
import { createHeldCable } from './heldCable.ts';

const body = () => {
  const nothing = () => {};
  return {
    object: new THREE.Group(),
    style: nothing,
    inLight: nothing,
    rim: nothing,
    glow: nothing,
    pose: nothing,
    dispose: nothing,
  };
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
    connections: [],
    plugged: null,
    hand,
    seats: seatCables([], jacks, hand),
    obstacles: [],
    line: () => null,
    animated: false,
    holderPlug: () => null,
    lead: undefined,
  });
  held.step(0.1, false);
  const [start] = held.seen().line;
  assert.ok(start && start.distanceTo(jacks.get(endpointKey(from))!.position) < 40);
});

test('a cable to or between things of the desk is taken over from the hand like one of the rack', () => {
  const jack = (instanceId: string) => ({ instanceId, portId: 'jack' }),
    [rack, device, other] = [jack('module'), jack('device'), jack('other-rack/module')];
  const anchors = new Map(
    [rack, device, other].map((end, index) => [
      endpointKey(end),
      { position: new THREE.Vector3(index * 300, 80, -40), normal: new THREE.Vector3(0, 0, 1) },
    ]),
  );
  const project = { instances: [], modules: [], patch: { connections: [] } } as unknown as Project;
  // Which end was plugged first, and whether the rack's own hand knows of it.
  for (const [first, second, known] of [
    [rack, device, true],
    [device, rack, false],
    [device, other, false],
    [rack, other, true],
  ] as const) {
    const held = createHeldCable(body as unknown as () => CableBody),
      hand = known
        ? { kind: 'new' as const, from: first, color: '#77b7a5' }
        : { kind: 'loose' as const, color: '#77b7a5' };
    const input = {
      project,
      connections: [],
      plugged: known ? null : first,
      hand,
      seats: seatCables([], anchors, hand),
      obstacles: [],
      line: () => null,
      animated: false,
      holderPlug: () => null,
      lead: undefined,
    };
    assert.equal(held.sync(input), null);
    held.step(0.1, false);
    const saved = [{ id: 'saved', from: first, to: second }],
      handed = held.sync({ ...input, connections: saved, hand: null, plugged: null });
    assert.equal(handed?.cableId, 'saved');
    assert.equal(held.object.children.length, 0);
    // Its shape goes over from the first jack to the second, where the first one is in its jack already.
    if (known)
      assert.ok(
        new THREE.Vector3()
          .copy(handed!.points[0] as THREE.Vector3)
          .distanceTo(anchors.get(endpointKey(first))!.position) < 40,
      );
  }
});

test('the saved cable takes over at once, also when the hand is described anew in the same moment', () => {
  const from = { instanceId: 'device', portId: 'out' },
    to = { instanceId: 'device', portId: 'in' },
    anchors = new Map(
      [from, to].map((end, index) => [
        endpointKey(end),
        { position: new THREE.Vector3(index * 100, 80, -40), normal: new THREE.Vector3(0, 0, 1) },
      ]),
    ),
    hand = () => ({ kind: 'new' as const, from: { ...from }, color: '#77b7a5' }),
    held = createHeldCable(body as unknown as () => CableBody);
  const input = {
    project: { instances: [], modules: [], patch: { connections: [] } } as unknown as Project,
    connections: [],
    plugged: null,
    hand: hand(),
    seats: seatCables([], anchors, hand()),
    obstacles: [],
    line: () => null,
    animated: false,
    holderPlug: () => null,
    lead: undefined,
  };
  held.sync(input);
  const again = hand(),
    saved = [{ id: 'saved', from, to }];
  assert.equal(held.sync({ ...input, connections: saved, hand: again })?.cableId, 'saved');
  // And the hand that still holds it for a moment takes no second one.
  assert.equal(held.shows(hand()), false);
  held.sync({ ...input, connections: saved, hand: hand() });
  assert.equal(held.object.children.length, 0);
});

test('carried away from its jack and back, again and again, the cable changes its shape without a jump', () => {
  const from = { instanceId: 'module', portId: 'out' },
    normal = new THREE.Vector3(0, 0, 1),
    anchors = new Map([[endpointKey(from), { position: new THREE.Vector3(), normal }]]),
    hand = { kind: 'new' as const, from, color: '#77b7a5' },
    held = createHeldCable(body as unknown as () => CableBody);
  const project = { instances: [], modules: [], patch: { connections: [] } } as unknown as Project;
  held.sync({
    // A jack that only the desk knows of, so that the project needn't.
    project,
    connections: [],
    plugged: null,
    hand,
    seats: seatCables([], anchors, hand),
    obstacles: [],
    line: () => null,
    animated: true,
    holderPlug: () => null,
    lead: undefined,
  });
  let before: readonly THREE.Vector3[] = [],
    most = 0;
  // Twenty times between 20 and 150 mm, across where the arch gives way to a hanging rope.
  for (let frame = 0; frame < 20 * 90; frame += 1) {
    const away = 85 - 65 * Math.cos((frame / 90) * 2 * Math.PI);
    held.aim({ position: new THREE.Vector3(away, 0, 0), normal, lift: 9 }, false);
    held.step(1 / 60, true);
    const { line } = held.seen();
    if (frame > 90) most = Math.max(most, ...line.map((point, index) => point.distanceTo(before[index]!)));
    before = line;
  }
  // The hand itself moves up to 4.5 mm a frame.
  assert.ok(most < 14, `jumps by ${most.toFixed(1)} mm`);
});
