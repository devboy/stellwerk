// Which jacks of the default desk a cable in hand lights, counted on the shipped rack, modules and device.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Definition, Gear, Port, Project } from '../generated/contracts.ts';
import { gearPorts } from '../hardware/gearFace.ts';
import { invites, takeNewCable } from '../model/cableInHand.ts';
import { DEFAULT_PLUG, plugOf } from '../model/cableWords.ts';
import { invitesEnd, type DeskParts } from '../model/desk/cables.ts';

const data = <Value>(path: string): Value =>
  JSON.parse(readFileSync(new URL(`../../../data/${path}`, import.meta.url), 'utf8'));
const rack = data<Project>('examples/night-shift/rack.json'),
  definitions = [...new Set(rack.instances.map(({ definitionId }) => definitionId))].map(id =>
    data<Definition>(`library/${id}/module.json`),
  ),
  project: Project = { ...rack, definitions },
  tr = data<Gear>('gear/roland/tr-1000/gear.json'),
  jacks = rack.instances.flatMap(({ id, definitionId }) =>
    definitions
      .find(definition => definition.id === definitionId)!
      .ports.map(port => ({ instanceId: id, portId: port.id, port })),
  ),
  used = (instanceId: string, portId: string) =>
    rack.patch.connections.some(({ from, to }) =>
      [from, to].some(end => end.instanceId === instanceId && end.portId === portId),
    );
/** Sockets of digital data, which no patch cable of the rack goes into. */
const digital = (port: Port) => ['USB', 'HDMI', 'optical'].includes(plugOf(port));
const fits = (port: Port) => port.direction !== 'out' && !digital(port);

test('a cable from an ordinary module output lights every free input of the rack and of the device', () => {
  const out = jacks.find(({ port }) => port.direction === 'out' && plugOf(port) === DEFAULT_PLUG)!,
    hand = takeNewCable({ instanceId: out.instanceId, portId: out.portId }, { color: '#fff' }),
    free = jacks.filter(({ instanceId, portId, port }) => !used(instanceId, portId) && fits(port)),
    lit = jacks.filter(({ instanceId, portId }) => invites(project, hand, { instanceId, portId }));
  assert.ok(free.length > 100);
  assert.equal(lit.length, free.length);

  const parts: DeskParts = {
      things: [{ id: 'tr', gear: tr.id, place: { x: 0, z: 0 } }],
      project: () => project,
      gear: () => tr,
    },
    plugged = { thing: 'rack', instance: out.instanceId, port: out.portId },
    atRack: DeskParts = { ...parts, things: [...parts.things, { id: 'rack', rack: 'r', place: { x: 0, z: 0 } }] };
  const device = gearPorts(tr).filter(({ id }) =>
    invitesEnd(atRack, [], { plugged, moving: null }, { thing: 'tr', port: id }),
  );
  assert.deepEqual(
    device.map(({ id }) => id),
    gearPorts(tr)
      .filter(fits)
      .map(({ id }) => id),
  );
  assert.ok(device.length > 0 && gearPorts(tr).some(digital));
});
