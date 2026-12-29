// Which jacks of the default desk a cable in hand rings, counted on the shipped rack, modules and device.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { Definition, Endpoint, Gear, Port, Project } from '../generated/contracts.ts';
import { gearPorts } from '../hardware/gearFace.ts';
import { takeNewCable } from './cableInHand.ts';
import { DEFAULT_PLUG, plugOf } from './cableWords.ts';
import { cableRings, type RingedDesk } from './jackRing.ts';
import { NOTHING_PATCHED } from './patched.ts';

const data = <Value>(path: string): Value =>
  JSON.parse(readFileSync(new URL(`../../../data/${path}`, import.meta.url), 'utf8'));
const rack = data<Project>('examples/night-shift/rack.json'),
  definitions = [...new Set(rack.instances.map(({ definitionId }) => definitionId))].map(id =>
    data<Definition>(`library/${id}/module.json`),
  ),
  project: Project = { ...rack, definitions },
  tr = data<Gear>('gear/roland/tr-1000/gear.json'),
  desk: RingedDesk = {
    atHand: 'rack',
    things: [
      { id: 'rack', name: 'Rack', kind: 'rack', project },
      { id: 'tr', name: 'TR-1000', kind: 'gear', gear: tr },
    ],
    cables: [],
  },
  jacks = [
    ...rack.instances.flatMap(({ id, definitionId }) =>
      definitions
        .find(definition => definition.id === definitionId)!
        .ports.map(port => ({ end: { instanceId: id, portId: port.id }, port })),
    ),
    ...gearPorts(tr).map(port => ({ end: { instanceId: 'tr', portId: port.id }, port })),
  ],
  used = ({ instanceId, portId }: Endpoint) =>
    rack.patch.connections.some(({ from, to }) =>
      [from, to].some(end => end.instanceId === instanceId && end.portId === portId),
    );
/** Sockets of digital data, which no patch cable of the rack goes into. */
const digital = (port: Port) => ['USB', 'HDMI', 'optical'].includes(plugOf(port));

test('a cable from an ordinary module output rings every jack its plug goes into, on the rack and the device', () => {
  const out = jacks.find(({ port }) => port.direction === 'out' && plugOf(port) === DEFAULT_PLUG)!,
    ringOf = cableRings(project, desk, takeNewCable(out.end, { color: '#fff' })),
    ringed = jacks.filter(({ end }) => ringOf(end)),
    fitting = jacks.filter(({ end, port }) => end !== out.end && !digital(port));
  assert.equal(ringed.length, fitting.length);
  assert.ok(jacks.some(({ port }) => digital(port)));
  // The free inputs are the ones that complete it, outputs would merely work, and a taken jack says so.
  for (const { end, port } of ringed) {
    const ring = ringOf(end)!;
    assert.equal(ring.form, port.direction === 'unknown' ? 'in' : port.direction);
    assert.equal(ring.strength, port.direction === 'out' ? 'faint' : 'strong');
    assert.equal(ring.stacked, used(end));
  }
  assert.ok(ringed.filter(({ end }) => !used(end) && ringOf(end)!.strength === 'strong').length > 100);
});

test('without a rack, a cable from a device rings every jack its plug goes into, also on the other one', () => {
  const out = gearPorts(tr).find(port => port.direction === 'out' && plugOf(port) === '6.35')!,
    two: RingedDesk = {
      atHand: null,
      things: ['one', 'other'].map(id => ({ id, name: id, kind: 'gear' as const, gear: tr })),
      cables: [],
      cableInHand: { plugged: { thing: 'one', port: out.id }, cable: null },
    },
    ringOf = cableRings(NOTHING_PATCHED, two, null);
  assert.deepEqual(
    gearPorts(tr).filter(port => ringOf({ instanceId: 'other', portId: port.id })),
    gearPorts(tr).filter(port => !digital(port)),
  );
});
