import assert from 'node:assert/strict';
import test from 'node:test';
import type { Gear, Port, Thing } from '../../generated/contracts.ts';
import { cableWords, unpluggable } from '../cableWords.ts';
import { cableHome, endName, portAt, savedAsIs, type DeskParts } from './cables.ts';

const port = (id: string, socket?: Port['socket']): Port => ({
  id,
  label: 'In A',
  xMm: 0,
  yMm: 0,
  direction: 'in',
  socket,
});
const things: Thing[] = [
  { id: 'rack', rack: 'rack', place: { x: 0, z: 0 } },
  { id: 'octa', gear: 'elektron/octatrack-mkii', place: { x: 500, z: 0 } },
];
const gear = {
  model: 'Octatrack MKII',
  top: { ports: [] },
  back: { ports: [port('inputA', '6.35')] },
} as unknown as Gear;
const parts: DeskParts = { things, project: () => undefined, gear: () => gear };

test('a cable within one rack is the rack’s, any other the desk’s', () => {
  const inRack = { thing: 'rack', instance: 'pam', port: 'out1' },
    device = { thing: 'octa', port: 'inputA' };
  assert.deepEqual(cableHome(things, inRack, { ...inRack, port: 'out2' }), { rack: 'rack' });
  assert.equal(cableHome(things, inRack, device), 'desk');
  assert.equal(cableHome(things, device, { thing: 'octa', port: 'midiIn' }), 'desk');
  assert.equal(cableHome(things, device, { thing: 'speakers', port: 'left' }), 'desk');
});

test('a jack is named with its device, and one that is gone by what it was called', () => {
  assert.equal(endName(parts, { thing: 'octa', port: 'inputA' }), 'Octatrack MKII, In A');
  assert.equal(endName(parts, { thing: 'speakers', port: 'left' }), 'Speakers, Left');
  assert.equal(portAt(parts, { thing: 'octa', port: 'gone' }), null);
  assert.equal(endName(parts, { thing: 'octa', port: 'gone', was: 'FX Box, Out 1' }), 'FX Box, Out 1');
  assert.equal(portAt(parts, { thing: 'rack', instance: 'pam', port: 'out1' }), undefined, 'the rack is not read');
});

test('different plugs are named and USB only goes into USB', () => {
  assert.equal(cableWords(port('a'), port('b', '6.35')), '3.5 to 6.35 mm');
  assert.equal(cableWords(port('a'), port('b', 'din-ring')), '3.5 to MIDI DIN');
  assert.equal(cableWords(port('a', 'din'), port('b', 'din-ring')), null);
  assert.equal(unpluggable(port('a'), port('b', 'usb-b')), 'USB only goes into USB');
  assert.equal(unpluggable(port('a', 'usb-c'), port('b', 'usb-b')), null);
});

test('a pulled cable is known again by its id and jacks, whichever copy of it the hand holds', () => {
  const saved = {
    id: 'one',
    from: { thing: 'rack', instance: 'pam', port: 'out1' },
    to: { thing: 'octa', port: 'inputA' },
  };
  // Views hand out copies, with words beside the saved fields.
  const held = { ...saved, from: { ...saved.from, was: 'Pamela out 1' }, words: null };
  assert.equal(savedAsIs([saved], held), true);
  assert.equal(savedAsIs([{ ...saved, to: { thing: 'octa', port: 'inputB' } }], held), false);
  assert.equal(savedAsIs([], held), false);
});
