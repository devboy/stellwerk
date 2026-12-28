import assert from 'node:assert/strict';
import test from 'node:test';
import type { Port } from '../generated/contracts.ts';
import { cableHint } from './cableHint.ts';

const jack = (direction: Port['direction'], signal: string, more: Partial<Port> = {}): Port => ({
  id: 'j',
  label: 'J',
  xMm: 0,
  yMm: 0,
  direction,
  signal,
  ...more,
});

test('a connection that only mixes kinds or levels gets no word', () => {
  for (const [from, to] of [
    ['CV', 'clock'],
    ['gate', 'CV'],
    ['audio', 'gate'],
    ['CV', 'audio'],
    ['clock', 'DIN sync'],
    ['gate', 'footswitch'],
    ['I2C', 'CV'],
    ['CV', 'clock / MIDI'],
  ] as const)
    assert.equal(cableHint(jack('out', from), jack('in', to)), null, `${from} to ${to}`);
  assert.equal(cableHint(jack('out', 'audio'), jack('in', 'audio', { socket: '6.35', label: 'Mic in' })), null);
});

test('a wrong connection is told so', () => {
  assert.match(cableHint(jack('out', 'CV'), jack('out', 'CV'))!, /both jacks are outputs/);
  assert.match(cableHint(jack('in', 'CV'), jack('in', 'CV'))!, /both jacks are inputs/);
  assert.match(cableHint(jack('both', 'CV'), jack('out', 'CV'))!, /directions/);
  assert.match(cableHint(jack('out', 'MIDI'), jack('in', 'gate'))!, /other is not/);
  assert.match(cableHint(jack('out', 'MIDI', { midiType: 'A' }), jack('in', 'MIDI', { midiType: 'B' }))!, /cross/);
  assert.equal(cableHint(jack('out', 'MIDI', { midiType: 'A' }), jack('in', 'MIDI', { midiType: 'switchable' })), null);
  const hdmi = (signal: string) => jack('both', signal, { socket: 'hdmi' });
  assert.match(cableHint(hdmi('patch link'), hdmi('CV / gate / clock'))!, /different links/);
});
