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
const module = (port: Port) => ({ port });
const device = (port: Port) => ({ port, host: 'device' as const });
const outputs = (port: Port) => ({ port, host: 'interface' as const });
const big = { socket: '6.35' } as const;

test('control signals go anywhere in a rack without a word', () => {
  for (const [from, to] of [
    ['CV', 'clock'],
    ['CV', 'gate'],
    ['gate', 'CV'],
    ['clock', 'trigger'],
    ['audio', 'gate'],
    ['CV', 'audio'],
    ['audio/CV', 'pitch CV'],
  ] as const)
    assert.equal(cableHint(module(jack('out', from)), module(jack('in', to))), null, `${from} to ${to}`);
  assert.equal(cableHint(module(jack('out', 'CV')), device(jack('in', 'trigger', big))), null);
  assert.equal(cableHint(device(jack('out', 'CV / gate', big)), module(jack('in', 'CV'))), null);
});

test('the rack into a line input is loud, and a control voltage there can do harm', () => {
  const line = device(jack('in', 'audio', big));
  assert.match(cableHint(module(jack('out', 'audio')), line)!, /turn it down/);
  assert.match(cableHint(module(jack('out', 'audio/CV')), line)!, /turn it down/);
  assert.match(cableHint(module(jack('out', 'CV')), line)!, /damage speakers/);
});

test('line level is quiet in the rack, between devices it is as it should be', () => {
  const out = device(jack('out', 'audio', big));
  assert.match(cableHint(out, module(jack('in', 'audio')))!, /quiet/);
  assert.equal(cableHint(out, device(jack('in', 'audio', big))), null);
  // A device's small jack may work at either level.
  assert.equal(cableHint(device(jack('out', 'audio')), module(jack('in', 'audio'))), null);
  assert.equal(cableHint(device(jack('out', 'audio / gate', big)), module(jack('in', 'clock'))), null);
});

test('nothing is said where a level is not known', () => {
  const line = device(jack('in', 'audio', big));
  assert.equal(cableHint(outputs(jack('out', 'audio')), line), null);
  assert.equal(cableHint(module(jack('out', 'audio', { label: 'MAIN L' })), line), null);
  assert.equal(cableHint(outputs(jack('out', 'audio', { level: 'line' })), line), null);
  assert.match(cableHint(outputs(jack('out', 'audio', { level: 'modular' })), line)!, /turn it down/);
  assert.match(cableHint(outputs(jack('out', 'audio', { level: 'line' })), module(jack('in', 'audio')))!, /quiet/);
});

test('mic and phono inputs take less than line or modular level', () => {
  const mic = device(jack('in', 'audio', { socket: 'combo', label: 'Mic in' })),
    phono = device(jack('in', 'audio', { socket: 'rca', label: 'Phono 1 L' }));
  assert.match(cableHint(device(jack('out', 'audio', big)), mic)!, /mic input/);
  assert.match(cableHint(module(jack('out', 'audio')), phono)!, /turntable/);
});

test('what does not speak the same is told so', () => {
  const hint = (from: Port, to: Port) => cableHint(module(from), module(to));
  assert.match(hint(jack('out', 'CV'), jack('out', 'CV'))!, /both jacks are outputs/);
  assert.match(hint(jack('in', 'CV'), jack('in', 'CV'))!, /both jacks are inputs/);
  assert.match(hint(jack('both', 'CV'), jack('out', 'CV'))!, /directions/);
  assert.match(hint(jack('out', 'MIDI'), jack('in', 'gate'))!, /other is not/);
  assert.match(hint(jack('out', 'MIDI', { midiType: 'A' }), jack('in', 'MIDI', { midiType: 'B' }))!, /cross/);
  assert.equal(hint(jack('out', 'MIDI', { midiType: 'A' }), jack('in', 'MIDI', { midiType: 'switchable' })), null);
  assert.equal(hint(jack('out', 'CV'), jack('in', 'clock / MIDI')), null);
  assert.equal(hint(jack('out', 'MIDI'), jack('in', '')), null);
  assert.match(hint(jack('out', 'I2C'), jack('in', 'CV'))!, /I2C/);
  assert.match(hint(jack('out', 'clock'), jack('in', 'DIN sync'))!, /breakout/);
  assert.match(hint(jack('out', 'gate'), jack('in', 'footswitch', big))!, /switch/);
  const hdmi = (signal: string) => jack('both', signal, { socket: 'hdmi' });
  assert.match(hint(hdmi('patch link'), hdmi('CV / gate / clock'))!, /different links/);
});
