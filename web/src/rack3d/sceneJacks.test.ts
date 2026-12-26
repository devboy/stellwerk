import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import type { Gear, Thing } from '../generated/contracts.ts';
import { gearPorts } from '../hardware/gearFace.ts';
import { invitesEnd, SPEAKER_JACKS, type DeskParts } from '../model/desk/cables.ts';
import { endpointKey } from './cableSeats.ts';
import type { PickPanel } from './picker.ts';
import { sceneJacks } from './sceneJacks.ts';

const gear: Gear = JSON.parse(
  readFileSync(new URL('../../../data/gear/arturia/beatstep-pro/gear.json', import.meta.url), 'utf8'),
);
const ports = gearPorts(gear);
const panel = (instanceId: string, ids: readonly string[]): PickPanel => ({
  instanceId,
  object: new THREE.Group(),
  width: 1,
  height: 1,
  sites: ids.map(id => ({ kind: 'port', id, x: 0, y: 0, base: 0, seat: 0 }) as PickPanel['sites'][number]),
  outlines: { ports: new Map(), controls: new Map() },
  movable: false,
});

test('the jacks of devices and speakers are listed where cable ends are, those of a risen back on that back', () => {
  const [first, second] = ports,
    resting = panel('seq', [first!.id, second!.id]),
    risen = panel('seq', [first!.id]),
    speakers = panel(
      'speakers',
      SPEAKER_JACKS.map(({ id }) => id),
    );
  const seat = { position: new THREE.Vector3(1, 2, 3), normal: new THREE.Vector3(0, 0, 1) };
  const jacks = sceneJacks(
    [resting, speakers, risen],
    new Map([[endpointKey({ instanceId: 'seq', portId: first!.id }), seat]]),
  );
  const at = (instanceId: string, portId: string) => jacks.get(endpointKey({ instanceId, portId }));
  assert.equal(at('seq', first!.id)!.panel, risen);
  assert.equal(at('seq', first!.id)!.seat, seat);
  assert.equal(at('seq', second!.id)!.panel, resting);
  assert.equal(at('speakers', 'left')!.panel, speakers);
  assert.equal(jacks.size, 4);
});

test('a cable in hand lights only the jacks of a device that its end can go into', () => {
  const octatrack: Gear = JSON.parse(
      readFileSync(new URL('../../../data/gear/elektron/octatrack-mkii/gear.json', import.meta.url), 'utf8'),
    ),
    things: Thing[] = [{ id: 'octa', gear: 'elektron/octatrack-mkii', place: { x: 0, z: 0 } }],
    parts: DeskParts = { things, project: () => undefined, gear: () => octatrack };
  const lit = (plugged: string) =>
    gearPorts(octatrack)
      .filter(({ id }) =>
        invitesEnd(parts, [], { plugged: { thing: 'octa', port: plugged }, moving: null }, { thing: 'octa', port: id }),
      )
      .map(({ id }) => id);
  // From the MIDI output: every input, and neither another output nor the USB socket.
  assert.deepEqual(lit('midiOut').sort(), ['inputA', 'inputB', 'inputC', 'inputD', 'midiIn']);
  // Nothing but USB takes the USB plug.
  assert.deepEqual(lit('usb'), []);
});
